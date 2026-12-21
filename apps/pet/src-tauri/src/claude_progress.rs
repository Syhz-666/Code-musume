use crate::banter_service::lines;
use code_musume_contracts::{Agent, BanterKind, VisibleProgress};
use serde::Deserialize;
use serde_json::value::RawValue;
use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Row<'a> {
    #[serde(rename = "type")]
    kind: &'a str,
    session_id: &'a str,
    is_sidechain: bool,
    uuid: Option<&'a str>,
    prompt_id: Option<&'a str>,
    #[serde(borrow)]
    message: Option<Message<'a>>,
}

#[derive(Deserialize)]
struct Message<'a> {
    role: Option<&'a str>,
    stop_reason: Option<&'a str>,
    #[serde(borrow)]
    content: Option<&'a RawValue>,
}

fn has_user_text(content: &RawValue) -> bool {
    #[derive(Deserialize)]
    struct Kind<'a> {
        #[serde(rename = "type")]
        kind: &'a str,
    }
    content.get().starts_with('"')
        || serde_json::from_str::<Vec<Kind<'_>>>(content.get())
            .is_ok_and(|blocks| blocks.iter().any(|b| b.kind == "text"))
}

pub struct Transcript {
    path: PathBuf,
    offset: u64,
    line: lines::Line,
    turn: String,
    current_turn: bool,
    pub skipped_long: u32,
}

impl Transcript {
    pub fn open(path: &str, session: &str, turn: &str) -> Option<Self> {
        let path = Path::new(path);
        if uuid::Uuid::parse_str(session).is_err()
            || !path.is_absolute()
            || path.file_name()?.to_str()? != format!("{session}.jsonl")
        {
            return None;
        }
        let root = std::env::var_os("CLAUDE_CONFIG_DIR")
            .map(PathBuf::from)
            .or_else(|| {
                std::env::var_os("USERPROFILE").map(|p| PathBuf::from(p).join(".claude"))
            })?;
        let root = root.join("projects").canonicalize().ok()?;
        let path = path.canonicalize().ok()?;
        #[cfg(windows)]
        if !matches!(
            path.components().next(),
            Some(std::path::Component::Prefix(prefix)) if matches!(prefix.kind(), std::path::Prefix::VerbatimDisk(_) | std::path::Prefix::Disk(_))
        ) {
            return None;
        }
        // Resolve junctions before checking the expected main-transcript location.
        if path.strip_prefix(&root).ok()?.components().count() != 2 || !path.is_file() {
            return None;
        }
        let mut file = File::open(&path).ok()?;
        let offset = file.seek(SeekFrom::End(0)).ok()?;
        let skip_line = if offset > 0 {
            file.seek(SeekFrom::End(-1)).ok()?;
            let mut byte = [0];
            file.read_exact(&mut byte).ok()?;
            byte[0] != b'\n'
        } else {
            false
        };
        Some(Self {
            path,
            offset,
            line: lines::Line::baseline(skip_line),
            turn: turn.into(),
            current_turn: true,
            skipped_long: 0,
        })
    }

    pub fn turn(&self) -> &str {
        &self.turn
    }

    pub fn read(&mut self, session: &str) -> std::io::Result<Vec<VisibleProgress>> {
        if self.path.canonicalize()? != self.path {
            return Err(std::io::ErrorKind::PermissionDenied.into());
        }
        let mut file = File::open(&self.path)?;
        let len = file.metadata()?.len();
        if len < self.offset {
            // Never replay a replacement transcript.
            self.offset = len;
            self.current_turn = false;
            self.line = Default::default();
            return Ok(Vec::new());
        }
        file.seek(SeekFrom::Start(self.offset))?;
        let bytes = lines::batch(&mut file, len - self.offset)?;
        let mut output = Vec::new();
        for fragment in bytes.split_inclusive(|b| *b == b'\n') {
            self.offset += fragment.len() as u64;
            let line = match self.line.push(fragment, self.offset, &mut file) {
                Ok(Some(line)) => line,
                Ok(None) => continue,
                Err(err) if err.kind() == std::io::ErrorKind::FileTooLarge => {
                    self.skipped_long = self.skipped_long.saturating_add(1);
                    continue;
                }
                Err(err) => return Err(err),
            };
            let Ok(row) = serde_json::from_slice::<Row<'_>>(&line) else {
                continue;
            };
            if row.kind == "user" && !row.is_sidechain && row.session_id == session {
                let new_turn = match row.prompt_id {
                    Some(turn) => turn != self.turn,
                    None => row
                        .message
                        .as_ref()
                        .and_then(|m| m.content)
                        .is_some_and(has_user_text),
                };
                if new_turn {
                    self.current_turn = false;
                }
            }
            if self.current_turn {
                if let Some(p) = extract(&row, session, &self.turn) {
                    output.push(p);
                }
            }
        }
        Ok(output)
    }
}

fn extract(row: &Row<'_>, session: &str, turn: &str) -> Option<VisibleProgress> {
    let message = row.message.as_ref()?;
    if row.kind != "assistant"
        || row.is_sidechain
        || row.session_id != session
        || row.prompt_id.is_some_and(|id| id != turn)
        || message.role != Some("assistant")
    {
        return None;
    }
    let kind = match message.stop_reason? {
        "tool_use" => BanterKind::Progress,
        "end_turn" => BanterKind::Completion,
        _ => return None,
    };
    let id = row.uuid?;
    uuid::Uuid::parse_str(id).ok()?;
    let text = lines::visible_text(message.content?, "text")?;
    Some(VisibleProgress {
        agent: Agent::ClaudeCode,
        session: session.into(),
        turn: turn.into(),
        id: id.into(),
        text,
        kind,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};
    use std::{fs, io::Write};

    #[test]
    fn waits_for_complete_lines_and_ignores_non_visible_blocks() {
        let session = uuid::Uuid::new_v4().to_string();
        let path = std::env::temp_dir()
            .canonicalize()
            .unwrap()
            .join(format!("{session}.jsonl"));
        let mut file = File::create(&path).unwrap();
        let mut tail = Transcript {
            path: path.clone(),
            offset: 0,
            line: Default::default(),
            turn: "turn".into(),
            current_turn: true,
            skipped_long: 0,
        };
        let row = json!({
            "type":"assistant","sessionId":session,"uuid":uuid::Uuid::new_v4().to_string(),
            "isSidechain":false,"message":{"role":"assistant","stop_reason":"tool_use","content":[
                {"type":"thinking","thinking":"internal"},
                {"type":"tool_use","input":{"command":"raw"}},
                {"type":"text","text":"Checking the setting"}
            ]}
        });
        let bytes = serde_json::to_vec(&row).unwrap();
        file.write_all(&bytes[..bytes.len() / 2]).unwrap();
        assert!(tail.read(&session).unwrap().is_empty());
        file.write_all(&bytes[bytes.len() / 2..]).unwrap();
        writeln!(file).unwrap();
        let messages = tail.read(&session).unwrap();
        assert_eq!(messages[0].text, "Checking the setting");
        assert_eq!(messages[0].kind, BanterKind::Progress);
        let mut mixed = row.clone();
        mixed["message"]["stop_reason"] = json!("end_turn");
        mixed["message"]["content"] = json!([
            {"type":"text","text":"设置检查通过。"},
            {"type":"image","source":{"type":"base64","data":"a".repeat(2*1024*1024)}},
            {"type":"tool_result","text":"private"},
            {"type":"text","text":"安装还没验证。"}
        ]);
        writeln!(file, "{mixed}").unwrap();
        mixed["message"]["content"] = json!([{"type":"image","text":"private"}]);
        writeln!(file, "{mixed}").unwrap();
        let messages = tail.read(&session).unwrap();
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0].kind, BanterKind::Completion);
        assert_eq!(messages[0].text, "设置检查通过。\n安装还没验证。");
        let fixture: Value = serde_json::from_str(include_str!(
            "../../../../fixtures/hooks/claude-final-2.1.295.json"
        ))
        .unwrap();
        let mut final_row = fixture["row"].clone();
        final_row["sessionId"] = json!(session);
        writeln!(file, "{final_row}").unwrap();
        let messages = tail.read(&session).unwrap();
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0].kind, BanterKind::Completion);
        assert_eq!(messages[0].text, "登录通过，保存还待验证。");
        writeln!(
            file,
            "{}",
            json!({"type":"user","sessionId":session,"isSidechain":false,"promptId":"next"})
        )
        .unwrap();
        writeln!(file, "{final_row}").unwrap();
        assert!(tail.read(&session).unwrap().is_empty());
        assert!(tail.read(&session).unwrap().is_empty());
        file.set_len(0).unwrap();
        assert!(tail.read(&session).unwrap().is_empty());
        let mut sidechain = row;
        sidechain["isSidechain"] = json!(true);
        let bytes = sidechain.to_string();
        assert!(extract(&serde_json::from_str(&bytes).unwrap(), &session, "turn").is_none());
        drop(file);
        fs::remove_file(path).unwrap();
    }
}
