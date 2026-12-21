//! Bounded JSONL polling shared by both local transcript readers.
use serde::Deserialize;
use serde_json::value::RawValue;
use std::borrow::Cow;
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};

// Enough for typical embedded screenshots within the two-second final window.
// Never discard the rest of the backlog just because one poll is large.
const POLL_BYTES: u64 = 8 * 1024 * 1024;
const ROW_BYTES: usize = 24 * 1024 * 1024;

#[derive(Deserialize)]
struct Block<'a> {
    #[serde(rename = "type")]
    kind: &'a str,
    #[serde(borrow)]
    text: Option<&'a RawValue>,
}

// Unknown fields are skipped by serde. Do not materialize image payloads, tool
// output, or thinking content as strings, even when a block has a "text" key.
pub fn text_blocks<'a>(raw: &'a RawValue, kind: &'static str) -> impl Iterator<Item = String> + 'a {
    serde_json::from_str::<Vec<Block<'_>>>(raw.get())
        .unwrap_or_default()
        .into_iter()
        .filter(move |b| b.kind == kind)
        .filter_map(|b| serde_json::from_str(b.text?.get()).ok())
}

pub fn visible_text(raw: &RawValue, kind: &'static str) -> Option<String> {
    let mut text = String::new();
    for part in text_blocks(raw, kind) {
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(&part);
    }
    (!text.trim().is_empty()).then_some(text)
}

pub(crate) fn batch(file: &mut File, remaining: u64) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::with_capacity(remaining.min(POLL_BYTES) as usize);
    file.take(remaining.min(POLL_BYTES))
        .read_to_end(&mut bytes)?;
    Ok(bytes)
}

#[derive(Default)]
pub(crate) struct Line {
    pending: usize,
    skip: bool,
}

impl Line {
    pub fn baseline(incomplete: bool) -> Self {
        Self {
            pending: 0,
            skip: incomplete,
        }
    }

    /// Keep only the byte count between polls, not a partial image per session.
    /// Whole rows borrow the poll buffer. Re-read a split row once it is complete.
    pub fn push<'a>(
        &mut self,
        fragment: &'a [u8],
        end: u64,
        file: &mut File,
    ) -> io::Result<Option<Cow<'a, [u8]>>> {
        let complete = fragment.ends_with(b"\n");
        if self.skip {
            self.skip = !complete;
            return Ok(None);
        }
        self.pending += fragment.len();
        if self.pending > ROW_BYTES {
            self.pending = 0;
            self.skip = !complete;
            return Err(io::ErrorKind::FileTooLarge.into());
        }
        if !complete {
            return Ok(None);
        }
        let length = std::mem::take(&mut self.pending);
        if length == fragment.len() {
            return Ok(Some(Cow::Borrowed(fragment)));
        }
        file.seek(SeekFrom::Start(end - length as u64))?;
        let mut bytes = vec![0; length];
        file.read_exact(&mut bytes)?;
        Ok(Some(Cow::Owned(bytes)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn oversized_row_does_not_consume_the_next_message() {
        let mut file = tempfile::tempfile().unwrap();
        let mut line = Line::default();
        let chunk = vec![b'A'; POLL_BYTES as usize];
        let mut offset = 0;
        for _ in 0..ROW_BYTES / chunk.len() {
            offset += POLL_BYTES;
            assert!(line.push(&chunk, offset, &mut file).unwrap().is_none());
        }
        assert_eq!(
            line.push(b"B", offset + 1, &mut file).unwrap_err().kind(),
            io::ErrorKind::FileTooLarge
        );
        assert!(line.push(b"C\n", offset + 3, &mut file).unwrap().is_none());
        assert_eq!(
            &*line.push(b"{}\n", offset + 6, &mut file).unwrap().unwrap(),
            b"{}\n"
        );
    }
}
