//! Normalize visible assistant text before deduplication, history and model dispatch.
use super::MAX_PROGRESS;

pub const OMITTED: &str = "\n[…部分原文已省略…]\n";

/// Skip balanced Markdown brackets, including escaped delimiters and paths with parentheses.
fn balanced(s: &str, open: char, close: char) -> Option<usize> {
    let mut depth = 0usize;
    let mut escaped = false;
    for (i, ch) in s.char_indices() {
        if escaped {
            escaped = false;
        } else if ch == '\\' {
            escaped = true;
        } else if ch == open {
            depth += 1;
        } else if ch == close {
            depth = depth.checked_sub(1)?;
            if depth == 0 {
                return Some(i + 1);
            }
        }
    }
    None
}

fn image_len(s: &str) -> Option<usize> {
    if s.starts_with("![") {
        let label = 1 + balanced(&s[1..], '[', ']')?;
        let tail = &s[label..];
        return match tail.as_bytes().first()? {
            b'(' => Some(label + balanced(tail, '(', ')')?),
            b'[' => Some(label + balanced(tail, '[', ']')?),
            _ => None,
        };
    }
    if s.get(..4).is_some_and(|v| v.eq_ignore_ascii_case("<img"))
        && s.as_bytes().get(4).is_some_and(u8::is_ascii_whitespace)
    {
        return s.find('>').map(|i| i + 1);
    }
    if s.get(..11)
        .is_some_and(|v| v.eq_ignore_ascii_case("data:image/"))
    {
        let comma = s.as_bytes().iter().take(128).position(|b| *b == b',')?;
        let header = &s[..comma];
        if header.contains(char::is_whitespace) {
            return None;
        }
        let payload = &s[comma + 1..];
        let size = payload
            .bytes()
            .take_while(|b| b.is_ascii_alphanumeric() || b"+/=_-%".contains(b))
            .count();
        return Some(header.len() + 1 + size);
    }
    None
}

fn without_images(s: String) -> String {
    let mut out = String::new();
    let mut copied = 0;
    let mut pos = 0;
    while let Some(index) = s[pos..].find(['!', '<', 'd', 'D']) {
        pos += index;
        if let Some(len) = image_len(&s[pos..]) {
            out.push_str(&s[copied..pos]);
            out.push(' ');
            pos += len;
            copied = pos;
        } else {
            pos += 1;
        }
    }
    if copied == 0 {
        return s;
    }
    out.push_str(&s[copied..]);
    out.trim().to_owned()
}

fn important(line: &str) -> bool {
    let lower = line.to_ascii_lowercase();
    [
        "失败", "错误", "异常", "未", "尚", "待", "无法", "阻塞", "没有", "风险", "限制", "剩余",
    ]
    .iter()
    .any(|key| line.contains(key))
        || [
            "fail",
            "error",
            "pending",
            "not ",
            "unverified",
            "blocked",
            "todo",
        ]
        .iter()
        .any(|key| lower.contains(key))
}

/// Keep complete ordinary messages. Only excerpt messages larger than the whole
/// available request budget. Mark gaps so the model cannot assume continuity.
pub fn prepare_text(s: String) -> String {
    let text = without_images(s);
    if text.chars().nth(MAX_PROGRESS).is_none() {
        return text;
    }
    let head = text.char_indices().nth(MAX_PROGRESS / 3).unwrap().0;
    let tail = text
        .char_indices()
        .rev()
        .nth(MAX_PROGRESS / 2 - 1)
        .unwrap()
        .0;
    let mut result = text[..head].to_owned();
    result.push_str(OMITTED);
    let mut remaining =
        MAX_PROGRESS - MAX_PROGRESS / 3 - MAX_PROGRESS / 2 - 2 * OMITTED.chars().count();
    let mut selected = Vec::new();
    for line in text[head..tail]
        .split_inclusive(['\n', '。', '！', '？', '；'])
        .rev()
    {
        let line = line.trim();
        if remaining == 0 {
            break;
        }
        if line.is_empty() || line.len() > 4 * remaining || !important(line) {
            continue;
        }
        let cost = line.chars().count() + 1;
        if cost <= remaining {
            selected.push(line);
            remaining -= cost;
        }
    }
    if !selected.is_empty() {
        for line in selected.into_iter().rev() {
            result.push_str(line);
            result.push('\n');
        }
        result.push_str(OMITTED);
    }
    result.push_str(&text[tail..]);
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn images_are_removed_before_excerpting_and_regular_links_survive() {
        let text = format!(
            "开始![私密](<C:/图 (1).png>)检查。<IMG src=\"private.png\">完成。data:image/png;base64,{} [文档](manual.md)",
            "a".repeat(200_000)
        );
        let result = prepare_text(text);
        assert!(result.contains("开始") && result.contains("检查。") && result.contains("完成。"));
        assert!(result.ends_with("[文档](manual.md)"));
        for secret in ["私密", "C:/", "private", "base64", "aaa", OMITTED] {
            assert!(!result.contains(secret));
        }
        assert!(prepare_text("![截图](a.png)\n<img src='b.jpg'>".into()).is_empty());
    }

    #[test]
    fn excerpt_is_bounded_and_stable_on_unicode_input() {
        let exact = "花".repeat(MAX_PROGRESS);
        assert_eq!(prepare_text(exact.clone()), exact);
        let short = prepare_text(format!("{exact}还未通过。"));
        assert!(short.chars().count() <= MAX_PROGRESS);
        assert!(short.ends_with("还未通过。"));
        assert_eq!(prepare_text(short.clone()), short);
    }
}
