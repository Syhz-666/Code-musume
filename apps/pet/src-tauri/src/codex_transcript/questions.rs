//! Only retain call identities and unanswered indexes, never titles or answers.
use code_musume_core::engine::CodexQuestions;
use serde::{de::IgnoredAny, Deserialize};
use serde_json::value::RawValue;
use std::collections::{BTreeMap, VecDeque};

const ASYNC: &str = "request_user_input_async";
const MAX_CALLS: usize = 64;

#[derive(Deserialize)]
struct Item<'a> {
    #[serde(rename = "type")]
    kind: &'a str,
    name: Option<&'a str>,
    call_id: Option<&'a str>,
    role: Option<&'a str>,
    #[serde(borrow)]
    arguments: Option<&'a RawValue>,
    #[serde(borrow)]
    output: Option<&'a RawValue>,
    #[serde(borrow)]
    content: Option<&'a RawValue>,
}

#[derive(Deserialize)]
struct Arguments {
    questions: Vec<IgnoredAny>,
}

#[derive(Deserialize)]
struct Acceptance {
    accepted: bool,
}

#[derive(Deserialize)]
struct Answer {
    #[serde(rename = "questionItemId")]
    item: String,
    #[serde(rename = "answer")]
    _answer: IgnoredAny,
}

enum Card {
    Blocking,
    Async { accepted: bool, remaining: u64 },
}

#[derive(Default)]
pub(super) struct Questions {
    calls: BTreeMap<String, Card>,
    closed: VecDeque<String>,
}

impl Questions {
    pub fn counts(&self) -> CodexQuestions {
        let mut count = CodexQuestions::default();
        for card in self.calls.values() {
            match card {
                Card::Blocking => count.blocking += 1,
                Card::Async { accepted: true, .. } => count.asynchronous += 1,
                Card::Async { .. } => {}
            }
        }
        count
    }

    fn close(&mut self, id: &str) {
        if let Some((key, _)) = self.calls.remove_entry(id) {
            if self.closed.len() == MAX_CALLS {
                self.closed.pop_front();
            }
            self.closed.push_back(key);
        }
    }

    pub fn observe(&mut self, payload: &RawValue) {
        let Ok(item) = serde_json::from_str::<Item<'_>>(payload.get()) else {
            return;
        };
        if item.kind == "message" && item.role == Some("user") && !self.calls.is_empty() {
            if let Some(content) = item.content {
                self.reply(content);
            }
            return;
        }
        let Some(id) = item.call_id.filter(|s| !s.is_empty() && s.len() <= 512) else {
            return;
        };
        match item.kind {
            "function_call" if matches!(item.name, Some("request_user_input" | ASYNC)) => {
                if self.calls.len() >= MAX_CALLS
                    || self.calls.contains_key(id)
                    || self.closed.iter().any(|old| old == id)
                {
                    return;
                }
                let Some(args) = item
                    .arguments
                    .and_then(|v| serde_json::from_str::<String>(v.get()).ok())
                    .and_then(|s| serde_json::from_str::<Arguments>(&s).ok())
                else {
                    return;
                };
                let n = args.questions.len();
                if !(1..=64).contains(&n) {
                    return;
                }
                let card = if item.name == Some(ASYNC) {
                    Card::Async {
                        accepted: false,
                        remaining: u64::MAX >> (64 - n),
                    }
                } else {
                    Card::Blocking
                };
                self.calls.insert(id.into(), card);
            }
            "function_call_output" => match self.calls.get_mut(id) {
                Some(Card::Blocking) => self.close(id),
                Some(Card::Async { accepted, .. }) => {
                    // The immediate result only acknowledges delivery of the card.
                    match item
                        .output
                        .and_then(|v| serde_json::from_str::<String>(v.get()).ok())
                        .and_then(|s| serde_json::from_str::<Acceptance>(&s).ok())
                    {
                        Some(Acceptance { accepted: true }) => *accepted = true,
                        Some(Acceptance { accepted: false }) => self.close(id),
                        None => {}
                    }
                }
                None => {}
            },
            _ => {}
        }
    }

    fn reply(&mut self, content: &RawValue) {
        if !content.get().contains("<send_user_message_question_reply>") {
            return;
        }
        let Ok(blocks) = serde_json::from_str::<Vec<super::Block<'_>>>(content.get()) else {
            return;
        };
        for block in blocks.into_iter().filter(|b| b.kind == "input_text") {
            let Some(data) = block
                .text
                .as_deref()
                .map(str::trim)
                .and_then(|t| t.strip_prefix("<send_user_message_question_reply>"))
                .and_then(|t| t.strip_suffix("</send_user_message_question_reply>"))
            else {
                continue;
            };
            let Ok(answers) = serde_json::from_str::<Vec<Answer>>(data) else {
                continue;
            };
            for answer in answers {
                let Ok((name, id, index)) = serde_json::from_str::<(&str, &str, u32)>(&answer.item)
                else {
                    continue;
                };
                if name != ASYNC || index >= 64 {
                    continue;
                }
                if let Some(Card::Async { remaining, .. }) = self.calls.get_mut(id) {
                    *remaining &= !(1 << index);
                    if *remaining == 0 {
                        self.close(id);
                    }
                }
            }
        }
    }
}
