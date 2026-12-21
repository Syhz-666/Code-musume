use crate::banter_service::lines;
use code_musume_contracts::{Agent, BanterKind, VisibleProgress};
use code_musume_core::engine::CodexQuestions;
use serde::Deserialize;
use serde_json::value::RawValue;
use std::{
    fs::File,
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    time::SystemTime,
};

mod questions;

const MAX_LINE: usize = 128 * 1024;
const MAX_BACKLOG: u64 = 8 * 1024 * 1024;
const ANCHOR: usize = 64;

#[derive(Deserialize)]
struct Row<'a> {
    #[serde(rename = "type")]
    kind: &'a str,
    #[serde(borrow)]
    payload: &'a RawValue,
}

#[derive(Deserialize)]
struct Boundary<'a> {
    #[serde(rename = "type")]
    kind: Option<&'a str>,
    turn_id: Option<&'a str>,
}

#[derive(Deserialize)]
struct Message<'a> {
    #[serde(rename = "type")]
    kind: &'a str,
    role: Option<&'a str>,
    phase: Option<&'a str>,
    #[serde(borrow)]
    content: Option<&'a RawValue>,
}

#[derive(Deserialize)]
struct Session<'a> {
    id: &'a str,
}

#[derive(Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostics {
    pub opened: u64,
    pub progress_messages: u64,
    pub final_messages: u64,
    pub last_issue: Option<&'static str>,
}

pub struct Transcript {
    path: PathBuf,
    session: String,
    turn: String,
    turn_matched: bool,
    questions: questions::Questions,
    text_from: Option<u64>,
    last_modified: Option<SystemTime>,
    offset: u64,
    anchor: Vec<u8>,
    line: lines::Line,
}

impl Transcript {
    pub fn open(
        path: &str,
        session: &str,
        turn: &str,
        capture_text: bool,
    ) -> Result<Self, &'static str> {
        let home = std::env::var_os("CODEX_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::home_dir().map(|p| p.join(".codex")))
            .ok_or("codex-home-unavailable")?;
        let mut reader = Self::open_in(&home.join("sessions"), Path::new(path), session, turn)?;
        reader.text_from = capture_text.then_some(reader.offset);
        Ok(reader)
    }

    pub fn questions(&self) -> CodexQuestions {
        self.questions.counts()
    }

    /// A model/config change must not replay earlier text or forget outstanding questions.
    pub fn reset_text_capture(&mut self, enabled: bool) {
        self.text_from = if enabled {
            std::fs::metadata(&self.path).ok().map(|m| m.len())
        } else {
            None
        };
    }

    fn open_in(root: &Path, path: &Path, session: &str, turn: &str) -> Result<Self, &'static str> {
        if uuid::Uuid::parse_str(session).is_err()
            || uuid::Uuid::parse_str(turn).is_err()
            || !local_absolute(path)
            || !rollout_name(path, session)
        {
            return Err("invalid-transcript-path");
        }
        let root = root.canonicalize().map_err(|_| "sessions-unavailable")?;
        let path = path.canonicalize().map_err(|_| "transcript-unavailable")?;
        let relative = path.strip_prefix(root).map_err(|_| "outside-sessions")?;
        let parts: Vec<_> = relative.iter().collect();
        if !local_absolute(&path)
            || !rollout_name(&path, session)
            || parts.len() != 4
            || !parts[..3].iter().zip([4, 2, 2]).all(|(part, len)| {
                part.to_str()
                    .is_some_and(|s| s.len() == len && s.bytes().all(|b| b.is_ascii_digit()))
            })
            || !path.is_file()
        {
            return Err("invalid-transcript-path");
        }
        let mut file = File::open(&path).map_err(|_| "transcript-unavailable")?;
        let mut transcript = Self {
            path,
            session: session.into(),
            turn: turn.into(),
            turn_matched: false,
            questions: Default::default(),
            text_from: Some(0),
            last_modified: None,
            offset: 0,
            anchor: Vec::new(),
            line: Default::default(),
        };
        transcript.baseline(&mut file)?;
        Ok(transcript)
    }

    fn baseline(&mut self, file: &mut File) -> Result<(), &'static str> {
        let metadata = file.metadata().map_err(|_| "transcript-read")?;
        let len = metadata.len();
        self.last_modified = metadata.modified().ok();
        self.questions = Default::default();
        self.text_from = self.text_from.map(|_| len);
        self.verify_header(file)?;
        // Inspect only framing and turn boundaries before EOF. Existing text is never replayed.
        let mut end = len;
        self.turn_matched = false;
        // Search backwards for the newest complete boundary. Keep at most two blocks
        // in memory so a large tool result does not hide the turn or allocate its size.
        let mut suffix = Vec::new();
        loop {
            let start = end.saturating_sub(MAX_LINE as u64);
            file.seek(SeekFrom::Start(start))
                .map_err(|_| "transcript-read")?;
            let mut bytes = vec![0; (end - start) as usize];
            file.read_exact(&mut bytes).map_err(|_| "transcript-read")?;
            if end == len {
                self.anchor = bytes[bytes.len().saturating_sub(ANCHOR)..].to_vec();
                self.line = lines::Line::baseline(bytes.last().is_some_and(|b| *b != b'\n'));
            }
            bytes.append(&mut suffix);
            let first = bytes.iter().position(|b| *b == b'\n');
            let complete_start = if start == 0 {
                0
            } else {
                first.map_or(bytes.len(), |i| i + 1)
            };
            if let Some(matches) = bytes[complete_start..]
                .split_inclusive(|b| *b == b'\n')
                .rev()
                .find_map(|line| {
                    if !line.ends_with(b"\n") || line.len() > MAX_LINE {
                        return None;
                    }
                    let row = serde_json::from_slice(line).ok()?;
                    turn_boundary(&row, &self.turn)
                })
            {
                self.turn_matched = matches;
                break;
            }
            if start == 0 || len - start >= MAX_BACKLOG {
                break;
            }
            // Only the first partial row can straddle the next block boundary.
            suffix = first
                .filter(|i| *i < MAX_LINE)
                .map_or_else(Vec::new, |i| bytes[..=i].to_vec());
            end = start;
        }
        self.offset = len;
        Ok(())
    }

    fn verify_header(&self, file: &mut File) -> Result<(), &'static str> {
        file.seek(SeekFrom::Start(0))
            .map_err(|_| "transcript-read")?;
        let mut header = Vec::new();
        BufReader::new((&mut *file).take(MAX_LINE as u64))
            .read_until(b'\n', &mut header)
            .map_err(|_| "transcript-read")?;
        let meta = || {
            if !header.ends_with(b"\n") {
                return None;
            }
            let row: Row<'_> = serde_json::from_slice(&header).ok()?;
            (row.kind == "session_meta")
                .then(|| serde_json::from_str::<Session<'_>>(row.payload.get()).ok())
                .flatten()
        };
        if !meta().is_some_and(|m| m.id == self.session) {
            return Err("transcript-session-unverified");
        }

        Ok(())
    }

    pub fn read(&mut self) -> Result<(Vec<VisibleProgress>, Option<&'static str>), &'static str> {
        // Unchanged file: no file open, header parsing, or reads on the polling tick.
        let stat = std::fs::metadata(&self.path).map_err(|_| "transcript-unavailable")?;
        if stat.len() == self.offset
            && self.last_modified.is_some()
            && stat.modified().ok() == self.last_modified
        {
            return Ok((Vec::new(), None));
        }
        if self.path.canonicalize().as_ref().ok() != Some(&self.path) {
            return Err("transcript-path-changed");
        }
        let mut file = File::open(&self.path).map_err(|_| "transcript-unavailable")?;
        let metadata = file.metadata().map_err(|_| "transcript-read")?;
        if !metadata.is_file() {
            return Err("invalid-transcript-path");
        }
        self.verify_header(&mut file)?;
        self.last_modified = metadata.modified().ok();
        let len = metadata.len();
        if len < self.offset || !self.anchor_matches(&mut file).unwrap_or(false) {
            self.baseline(&mut file)?;
            return Ok((Vec::new(), Some("transcript-rewritten")));
        }
        let bytes = lines::batch(&mut file, len - self.offset).map_err(|_| "transcript-read")?;
        self.anchor
            .extend_from_slice(&bytes[bytes.len().saturating_sub(ANCHOR)..]);
        if self.anchor.len() > ANCHOR {
            self.anchor.drain(..self.anchor.len() - ANCHOR);
        }

        let mut output = Vec::new();
        let mut issue = None;
        for fragment in bytes.split_inclusive(|b| *b == b'\n') {
            self.offset += fragment.len() as u64;
            let line = match self.line.push(fragment, self.offset, &mut file) {
                Ok(Some(line)) => line,
                Ok(None) => continue,
                Err(err) if err.kind() == io::ErrorKind::FileTooLarge => {
                    issue = Some("transcript-line-too-large");
                    continue;
                }
                Err(_) => return Err("transcript-read"),
            };
            let Ok(row) = serde_json::from_slice::<Row<'_>>(&line) else {
                continue;
            };
            if let Some(matches) = turn_boundary(&row, &self.turn) {
                self.turn_matched = matches;
                if !matches {
                    self.questions = Default::default();
                }
            } else if self.turn_matched && row.kind == "response_item" {
                self.questions.observe(row.payload);
                let line_start = self.offset - line.len() as u64;
                if self.text_from.is_some_and(|from| line_start >= from) {
                    if let Some(message) = self.visible(row.payload) {
                        output.push(message);
                    }
                }
            }
        }
        Ok((output, issue))
    }

    fn anchor_matches(&self, file: &mut File) -> io::Result<bool> {
        file.seek(SeekFrom::Start(self.offset - self.anchor.len() as u64))?;
        let mut bytes = [0; ANCHOR];
        file.read_exact(&mut bytes[..self.anchor.len()])?;
        Ok(bytes[..self.anchor.len()] == self.anchor)
    }

    fn visible(&self, payload: &RawValue) -> Option<VisibleProgress> {
        let message: Message<'_> = serde_json::from_str(payload.get()).ok()?;
        if message.kind != "message" || message.role != Some("assistant") {
            return None;
        }
        let kind = match message.phase? {
            "commentary" => BanterKind::Progress,
            "final_answer" => BanterKind::Completion,
            _ => return None,
        };
        let text = lines::visible_text(message.content?, "output_text")?;
        Some(VisibleProgress {
            agent: Agent::Codex,
            session: self.session.clone(),
            turn: self.turn.clone(),
            // The host derives a cross-source ID from the visible text and turn.
            id: String::new(),
            text,
            kind,
        })
    }
}

fn turn_boundary(row: &Row<'_>, turn: &str) -> Option<bool> {
    match row.kind {
        "turn_context" | "event_msg" => {
            let marker = serde_json::from_str::<Boundary<'_>>(row.payload.get()).ok()?;
            match (row.kind, marker.kind) {
                ("turn_context", _) | (_, Some("task_started")) => {
                    Some(marker.turn_id == Some(turn))
                }
                (_, Some("task_complete" | "turn_aborted")) => Some(false),
                _ => None,
            }
        }
        // Compaction can introduce carried history. Require a fresh turn marker after it.
        "session_meta" | "compacted" => Some(false),
        _ => None,
    }
}

fn rollout_name(path: &Path, session: &str) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .and_then(|name| name.strip_prefix("rollout-")?.strip_suffix(".jsonl"))
        .is_some_and(|stem| {
            // Some rollouts append a second UUID. Only the first identifies the session.
            let primary = match stem.split_once('_') {
                Some((primary, suffix))
                    if suffix.len() == 36 && uuid::Uuid::parse_str(suffix).is_ok() =>
                {
                    primary
                }
                Some(_) => return false,
                None => stem,
            };
            primary.ends_with(&format!("-{session}"))
        })
}

fn local_absolute(path: &Path) -> bool {
    if !path.is_absolute() {
        return false;
    }
    #[cfg(windows)]
    return matches!(
        path.components().next(),
        Some(std::path::Component::Prefix(prefix))
            if matches!(prefix.kind(), std::path::Prefix::Disk(_) | std::path::Prefix::VerbatimDisk(_))
    );
    #[cfg(not(windows))]
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::{fs, io::Write};

    const SESSION: &str = "6ef54896-baf1-4c6d-8acd-3eaacc70db3e";
    const TURN: &str = "916cea22-f89d-4a74-a47c-3cb3a3d85393";
    const ROWS: &str = include_str!("../../../../fixtures/codex-sync/rollout-0.171.jsonl");

    struct Fixture {
        home: PathBuf,
        path: PathBuf,
    }

    impl Fixture {
        fn new(initial: &str) -> Self {
            let home =
                std::env::temp_dir().join(format!("musume-rollout-{}", uuid::Uuid::new_v4()));
            let day = home.join("sessions/2026/11/25");
            fs::create_dir_all(&day).unwrap();
            let path = day.join(format!("rollout-2026-11-25T14-00-00-{SESSION}.jsonl"));
            fs::write(&path, initial).unwrap();
            Self { home, path }
        }

        fn open(&self, turn: &str) -> Result<Transcript, &'static str> {
            Transcript::open_in(&self.home.join("sessions"), &self.path, SESSION, turn)
        }

        fn append(&self, text: &str) {
            fs::OpenOptions::new()
                .append(true)
                .open(&self.path)
                .unwrap()
                .write_all(text.as_bytes())
                .unwrap();
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.home);
        }
    }

    fn item(payload: serde_json::Value) -> String {
        format!("{}\n", json!({"type":"response_item","payload":payload}))
    }

    fn ask(id: &str, name: &str) -> String {
        item(
            json!({"type":"function_call","name":name,"call_id":id,"status":"completed",
            "arguments":json!({"questions":[{"title":"private A"},{"title":"private B"}]}).to_string()}),
        )
    }

    fn result(id: &str, accepted: bool) -> String {
        item(json!({"type":"function_call_output","call_id":id,
            "output":json!({"accepted":accepted}).to_string()}))
    }

    fn reply(id: &str, index: u32, role: &str) -> String {
        let key = json!(["request_user_input_async", id, index]).to_string();
        let data = json!([{"questionItemId":key,"question":"private A","answer":"private answer"}]);
        item(
            json!({"type":"message","role":role,"content":[{"type":"input_text",
            "text":format!("<send_user_message_question_reply>\n{data}\n</send_user_message_question_reply>\n")}]}),
        )
    }

    #[test]
    fn async_ack_is_not_an_answer_and_replies_match_call_and_index() {
        let fixture = Fixture::new(&format!(
            "{}\n",
            ROWS.lines().take(3).collect::<Vec<_>>().join("\n")
        ));
        let mut reader = fixture.open(TURN).unwrap();
        reader.reset_text_capture(false);
        let call = ask("a", "request_user_input_async");
        let ack = result("a", true);
        fixture.append(&format!("{call}{}", ack.trim_end()));
        assert!(reader.read().unwrap().0.is_empty());
        assert_eq!(reader.questions(), CodexQuestions::default());
        fixture.append(&format!("\n{call}{ack}{}\n", ROWS.lines().nth(3).unwrap()));
        assert!(reader.read().unwrap().0.is_empty());
        assert_eq!(reader.questions().asynchronous, 1);
        for row in [
            ask("b", "request_user_input_async"),
            result("b", false),
            result("other", true),
            reply("other", 0, "user"),
            reply("a", 1, "assistant"),
            reply("a", 64, "user"),
            reply("a", 0, "user"),
            reply("a", 0, "user"),
        ] {
            fixture.append(&row);
            reader.read().unwrap();
            assert_eq!(reader.questions().asynchronous, 1);
        }
        fixture.append(&format!("{}\n", ROWS.lines().nth(3).unwrap()));
        reader.reset_text_capture(true);
        assert!(reader.read().unwrap().0.is_empty());
        assert_eq!(reader.questions().asynchronous, 1);
        fixture.append(&format!("{}{call}{ack}", reply("a", 1, "user")));
        assert!(reader.read().unwrap().0.is_empty());
        assert_eq!(reader.questions(), CodexQuestions::default());
    }

    #[test]
    fn blocking_and_async_questions_are_independent_and_bound_to_the_live_turn() {
        let rows: Vec<_> = ROWS.lines().collect();
        let prefix = format!("{}\n", rows[..3].join("\n"));
        let fixture = Fixture::new(&format!("{prefix}{}", ask("old", "request_user_input")));
        let mut reader = fixture.open(TURN).unwrap();
        assert_eq!(reader.questions(), CodexQuestions::default());
        fixture.append(&ask("sync", "request_user_input"));
        fixture.append(&ask("async", "request_user_input_async"));
        fixture.append(&result("async", true));
        reader.read().unwrap();
        assert_eq!(
            reader.questions(),
            CodexQuestions {
                blocking: 1,
                asynchronous: 1
            }
        );
        fixture.append(&item(
            json!({"type":"function_call_output","call_id":"sync","output":"{\"answers\":{}}"}),
        ));
        reader.read().unwrap();
        assert_eq!(
            reader.questions(),
            CodexQuestions {
                blocking: 0,
                asynchronous: 1
            }
        );
        fixture.append(&format!(
            "{}\n{}",
            rows[7].replace("task_complete", "turn_aborted"),
            ask("late", "request_user_input")
        ));
        reader.read().unwrap();
        assert_eq!(reader.questions(), CodexQuestions::default());
        fixture.append(&format!(
            "{}\n{}",
            rows[1].replace(TURN, SESSION),
            ask("wrong", "request_user_input")
        ));
        reader.read().unwrap();
        assert_eq!(reader.questions(), CodexQuestions::default());
        fixture.append(&format!(
            "{}\n{}",
            rows[1],
            ask("current", "request_user_input")
        ));
        reader.read().unwrap();
        assert_eq!(reader.questions().blocking, 1);
        fs::write(&fixture.path, prefix).unwrap();
        assert_eq!(reader.read().unwrap().1, Some("transcript-rewritten"));
        assert_eq!(reader.questions(), CodexQuestions::default());
    }

    #[test]
    fn fork_rollout_uses_primary_session_and_only_reads_new_matching_turn_text() {
        let rows: Vec<_> = ROWS.lines().collect();
        let parent = uuid::Uuid::new_v4().to_string();
        let suffix = uuid::Uuid::new_v4().to_string();
        let parent_turn = uuid::Uuid::new_v4().to_string();
        let header =
            json!({"type":"session_meta","payload":{"id":SESSION,"forked_from_id":parent}});
        let mut fixture = Fixture::new(&format!(
            "{header}\n{}\n{}\n",
            rows[1].replace(TURN, &parent_turn),
            rows[3]
        ));
        let path = fixture.path.with_file_name(format!(
            "rollout-2026-11-25T14-00-00-{SESSION}_{suffix}.jsonl"
        ));
        fs::rename(&fixture.path, &path).unwrap();
        fixture.path = path;
        for other in [&parent, &suffix] {
            assert!(matches!(
                Transcript::open_in(&fixture.home.join("sessions"), &fixture.path, other, TURN),
                Err("invalid-transcript-path")
            ));
        }
        let mut tail = fixture.open(TURN).unwrap();
        fixture.append(&format!("{}\n", rows[3]));
        assert!(tail.read().unwrap().0.is_empty());
        fixture.append(&format!("{}\n{}\n{}\n", rows[1], rows[3], rows[6]));
        let (messages, _) = tail.read().unwrap();
        assert!(
            matches!(&messages[..], [p, f] if p.kind == BanterKind::Progress && f.kind == BanterKind::Completion)
        );
        assert!(messages
            .iter()
            .all(|p| p.session == SESSION && p.turn == TURN));
        fs::write(
            &fixture.path,
            format!("{}\n", rows[0].replace(SESSION, &parent)),
        )
        .unwrap();
        assert!(matches!(
            fixture.open(TURN),
            Err("transcript-session-unverified")
        ));
    }

    #[test]
    fn follows_verified_turn_and_filters_private_rows_and_oversized_tool_output() {
        let rows: Vec<_> = ROWS.lines().collect();
        let fixture = Fixture::new(&format!("{}\n", rows[..3].join("\n")));
        let mut tail = fixture.open(TURN).unwrap();
        let mid = rows[3].len() / 2;
        // Choose a valid UTF-8 split before the Chinese text.
        let mid = (0..=mid)
            .rev()
            .find(|i| rows[3].is_char_boundary(*i))
            .unwrap();
        fixture.append(&rows[3][..mid]);
        assert!(tail.read().unwrap().0.is_empty());
        fixture.append(&format!("{}\n{}\n", &rows[3][mid..], rows[4..6].join("\n")));
        let (messages, issue) = tail.read().unwrap();
        assert_eq!(issue, None);
        assert!(
            matches!(&messages[..], [p] if p.kind == BanterKind::Progress
            && p.text == "正在检查登录测试。" && p.turn == TURN)
        );
        fixture.append(&format!("{}\n", json!({
            "type":"response_item","payload":{"type":"function_call_output","output":"A".repeat(512 * 1024)}
        })));
        fixture.append(&format!("{}\n", rows[6..].join("\n")));
        let (messages, issue) = tail.read().unwrap();
        assert_eq!(issue, None);
        assert!(
            matches!(&messages[..], [p] if p.kind == BanterKind::Completion
            && p.text == "登录测试通过，保存设置还没验证。")
        );
        fixture.append(&format!("{}\n", rows[3]));
        assert!(tail.read().unwrap().0.is_empty());
    }

    #[test]
    fn large_images_never_hide_text_or_following_turn_boundaries() {
        let rows: Vec<_> = ROWS.lines().collect();
        let fixture = Fixture::new(&format!("{}\n", rows[..3].join("\n")));
        let mut reader = fixture.open(TURN).unwrap();
        let mixed = item(json!({
            "type":"message","role":"assistant","phase":"commentary","content":[
                {"type":"output_text","text":"检查开始。"},
                {"type":"output_image","image_url":format!("data:image/png;base64,{}", "A".repeat(9 * 1024 * 1024)), "text":"private"},
                {"type":"reasoning","text":"private"},
                {"type":"output_text","text":"只剩一步。"}
            ]
        }));
        fixture.append(&mixed);
        fixture.append(&item(
            json!({"type":"message","role":"assistant","phase":"final_answer",
            "content":[{"type":"image","data":"private"}]}),
        ));
        fixture.append(&format!("{}\n{}\n{}\n", rows[6], rows[7], rows[3]));
        let (first, issue) = reader.read().unwrap();
        assert!(first.is_empty() && issue.is_none());
        let (messages, issue) = reader.read().unwrap();
        assert_eq!(issue, None);
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0].text, "检查开始。\n只剩一步。");
        assert_eq!(messages[1].text, "登录测试通过，保存设置还没验证。");
        assert!(reader.read().unwrap().0.is_empty());
    }

    #[test]
    fn attaches_mid_turn_after_large_output_without_replaying_old_messages() {
        let rows: Vec<_> = ROWS.lines().collect();
        let large = json!({"type":"response_item","payload":{"type":"function_call_output","output":"x".repeat(MAX_LINE * 3)}});
        let fixture = Fixture::new(&format!("{}\n{large}\n", rows[..4].join("\n")));
        let mut tail = fixture.open(TURN).unwrap();
        assert!(tail.read().unwrap().0.is_empty());
        fixture.append(&format!("{}\n{}\n", rows[3], rows[6]));
        let (messages, _) = tail.read().unwrap();
        assert!(
            matches!(&messages[..], [p, f] if p.kind == BanterKind::Progress && f.kind == BanterKind::Completion)
        );

        fixture.append(&format!("{}\n{large}\n", rows[7]));
        let mut ended = fixture.open(TURN).unwrap();
        fixture.append(&format!("{}\n", rows[3]));
        assert!(ended.read().unwrap().0.is_empty());
    }

    #[test]
    fn never_replays_the_baseline_and_requires_identity_after_rewrite() {
        let rows: Vec<_> = ROWS.lines().collect();
        let prefix = format!("{}\n", rows[..4].join("\n"));
        let fixture = Fixture::new(&prefix);
        let mut tail = fixture.open(TURN).unwrap();
        assert!(tail.read().unwrap().0.is_empty());
        fixture.append(&format!("{}\n", rows[6]));
        assert_eq!(tail.read().unwrap().0.len(), 1);

        // Replacement is already longer than the old cursor when the next poll runs.
        let replacement = format!("{prefix}{}\n{}\n", rows[6].replace("保存", "导出"), rows[7]);
        fs::write(&fixture.path, replacement).unwrap();
        let (messages, issue) = tail.read().unwrap();
        assert!(messages.is_empty());
        assert_eq!(issue, Some("transcript-rewritten"));
        fixture.append(&format!("{}\n", rows[3]));
        assert!(tail.read().unwrap().0.is_empty());

        fs::write(&fixture.path, prefix.replace(SESSION, TURN)).unwrap();
        assert!(matches!(tail.read(), Err("transcript-session-unverified")));
        assert!(matches!(
            fixture.open(TURN),
            Err("transcript-session-unverified")
        ));
    }

    #[test]
    fn waits_for_matching_turn_and_drops_text_after_an_unrelated_boundary() {
        let rows: Vec<_> = ROWS.lines().collect();
        let fixture = Fixture::new(&format!("{}\n", rows[0]));
        let mut tail = fixture.open(TURN).unwrap();
        let wrong = uuid::Uuid::new_v4().to_string();
        fixture.append(&format!("{}\n{}\n", rows[1].replace(TURN, &wrong), rows[3]));
        assert!(tail.read().unwrap().0.is_empty());
        fixture.append(&format!("{}\n", rows[1..4].join("\n")));
        assert_eq!(tail.read().unwrap().0.len(), 1);
        fixture.append(&format!("{}\n{}\n", rows[2].replace(TURN, &wrong), rows[6]));
        assert!(tail.read().unwrap().0.is_empty());
    }
}
