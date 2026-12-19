//! Local, one-shot guidance. No model calls, hook writes, or synthetic work events.
use code_musume_contracts::{
    Agent, Config, DisplayState, EnvelopeV2, GuideSnapshot, GuideStep as Step, Projection,
};
use code_musume_core::{adapter, banter::Target, Engine};
use code_musume_hook::runtime::atomic_write;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum Action {
    Ready,
    Open,
    Restart,
    Skip,
    Finish,
    Nickname {
        value: Option<String>,
    },
    Preview,
    Detected {
        agents: Vec<Agent>,
    },
    Drag,
    #[serde(skip)]
    Wired {
        agent: Agent,
        installed: bool,
    },
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum Tip {
    Drag,
    Banter,
    Costume,
    Startup,
    Ghost,
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Eq)]
struct Progress {
    step: Step,
    #[serde(default)]
    next_line: usize,
    agents: Vec<Agent>,
    tips: Vec<Tip>,
}
impl Progress {
    fn new(step: Step) -> Self {
        Self {
            step,
            next_line: 0,
            agents: vec![],
            tips: vec![],
        }
    }
}
const INTRO: [(u64, &str, Option<DisplayState>); 6] = [
    (2_000, "你终于来接我啦！", Some(DisplayState::Notification)),
    (7_000, "我是代码娘，今后请多关照～", None),
    (12_000, "以后写代码，我就陪着你啦。", None),
    (17_000, "不过……还得先接个线。", Some(DisplayState::Thinking)),
    (
        22_000,
        "右键点我，打开「设置与接入」吧！",
        Some(DisplayState::Notification),
    ),
    (82_000, "找不到入口的话，右键点我哦～", None),
];

struct Line {
    text: &'static str,
    pose: Option<DisplayState>,
    during_work: bool,
    until: u64,
}

pub struct Guide {
    file: PathBuf,
    progress: Progress,
    saved: Progress,
    pub revision: u64,
    ready: bool,
    visible_since: Option<u64>,
    intro_ms: u64,
    line: Option<Line>,
    first_turn: Option<Target>,
    congratulate_until: Option<u64>,
    next_tip: u64,
    returning: bool,
    last_form: Option<String>,
    changed_form: bool,
}

impl Guide {
    pub fn load(root: &Path, desktop: bool) -> Self {
        let file = root.join("onboarding.json");
        // Missing marker on an existing installation means an upgrade.
        let mut progress = if !desktop {
            Progress::new(Step::Skipped)
        } else {
            match fs::read(&file) {
                Ok(data) => {
                    serde_json::from_slice(&data).unwrap_or_else(|_| Progress::new(Step::Skipped))
                }
                Err(e)
                    if e.kind() == std::io::ErrorKind::NotFound
                        && !["config.json", "banter.json", "updates.json", "characters"]
                            .iter()
                            .any(|key| root.join(key).exists()) =>
                {
                    Progress::new(Step::Welcome)
                }
                Err(_) => Progress::new(Step::Skipped),
            }
        };
        let returning = matches!(progress.step, Step::Verified | Step::Finished);
        if returning {
            progress.step = Step::Finished;
        }
        let intro_ms = progress
            .next_line
            .checked_sub(1)
            .and_then(|index| INTRO.get(index))
            .map_or(0, |line| line.0);
        let mut guide = Self {
            file,
            saved: progress.clone(),
            progress,
            revision: 0,
            ready: false,
            visible_since: None,
            intro_ms,
            line: None,
            first_turn: None,
            congratulate_until: None,
            next_tip: 60_000,
            returning,
            last_form: None,
            changed_form: false,
        };
        if guide.progress.step == Step::Welcome {
            // Mark this profile before updates or window positioning write their own preferences.
            guide.saved = Progress::new(Step::Skipped);
            let _ = guide.persist();
        }
        guide
    }
    pub fn persist(&mut self) -> Result<(), String> {
        if self.saved != self.progress {
            atomic_write(&self.file, &serde_json::to_vec(&self.progress).unwrap())
                .map_err(|_| "新手引导进度保存失败，请检查配置目录权限".to_owned())?;
            self.saved = self.progress.clone();
        }
        Ok(())
    }
    pub fn snapshot(&self) -> GuideSnapshot {
        GuideSnapshot {
            revision: self.revision,
            step: self.progress.step,
            agents: self.progress.agents.clone(),
            text: self.line.as_ref().map(|l| l.text.to_owned()),
            pose: self.line.as_ref().and_then(|l| l.pose),
            during_work: self.line.as_ref().is_some_and(|l| l.during_work),
        }
    }
    fn step(&mut self, step: Step) {
        self.progress.step = step;
        self.line = None;
        self.revision += 1;
    }
    fn say(&mut self, text: &'static str, now: u64) {
        self.line = Some(Line {
            text,
            pose: None,
            during_work: false,
            until: now + 6_000,
        });
        self.revision += 1;
    }
    pub fn asks_name(&self) -> bool {
        self.progress.step == Step::Nickname
    }
    fn active(&self) -> bool {
        matches!(
            self.progress.step,
            Step::Welcome | Step::Nickname | Step::Connect | Step::Verify
        )
    }
    pub fn act(&mut self, action: Action, now: u64) {
        match action {
            Action::Ready => self.ready = true,
            Action::Open
                if self.progress.step == Step::Welcome
                    || self.asks_name() && self.line.is_some() =>
            {
                self.step(Step::Nickname)
            }
            Action::Restart | Action::Skip => {
                let step = if matches!(action, Action::Restart) {
                    Step::Nickname
                } else {
                    Step::Skipped
                };
                self.progress = Progress::new(step);
                self.first_turn = None;
                self.congratulate_until = None;
                self.changed_form = false;
                self.step(step);
            }
            Action::Finish if self.progress.step == Step::Verified => {
                self.progress.step = Step::Finished;
                self.revision += 1;
            }
            Action::Nickname { value } if self.asks_name() => {
                self.step(Step::Connect);
                self.say(
                    if value.is_some() {
                        "记住啦，今后请多关照！"
                    } else {
                        "选你平时用的那个就好啦～"
                    },
                    now,
                );
            }
            Action::Preview if self.active() => {
                if self.asks_name() {
                    self.step(Step::Connect);
                }
                self.say("要经过你同意，我才会动手哦。", now);
            }
            Action::Detected { agents }
                if self.active() && self.progress.agents.is_empty() && !agents.is_empty() =>
            {
                self.progress.agents = agents;
                self.step(Step::Verify);
            }
            Action::Wired { agent, installed } if self.active() => {
                self.progress.agents.retain(|a| *a != agent);
                if installed {
                    self.progress.agents.insert(0, agent);
                    self.step(Step::Verify);
                    self.say(
                        match agent {
                            Agent::Codex => "还差一步，去 Codex 确认一下吧！",
                            Agent::ClaudeCode => "准备好啦，快让我看看你工作！",
                        },
                        now,
                    );
                } else if self.progress.step == Step::Verify {
                    self.step(if self.progress.agents.is_empty() {
                        Step::Connect
                    } else {
                        Step::Verify
                    });
                }
            }
            Action::Drag if self.line.is_none() && self.progress.step != Step::Skipped => {
                self.tip(Tip::Drag, "这里就是我的新位置啦？", now);
            }
            _ => {}
        }
    }

    // Called only for events that the core actually accepted. An existing
    // session in the settings snapshot is never sufficient proof of a new task.
    pub fn work(&mut self, e: &EnvelopeV2, engine: &Engine, now: u64) {
        if !self.active()
            || !matches!(e.event.as_str(), "UserPromptSubmit" | "PreToolUse")
            || !self.progress.agents.is_empty() && !self.progress.agents.contains(&e.agent)
        {
            return;
        }
        let Ok(Some(event)) = adapter::normalize(e) else {
            return;
        };
        if event.actor.is_some() {
            return;
        }
        let turn = engine.active_turn(e.agent, &event.session);
        if let Some(turn) = turn {
            self.first_turn = Some(Target(e.agent, event.session, turn.to_owned()));
        }
        self.progress.agents = vec![e.agent];
        self.step(Step::Verified);
        self.say("收到了！我能感应到你工作啦！", now);
        if let Some(line) = &mut self.line {
            line.during_work = true;
        }
        self.next_tip = now + 60_000;
    }
    pub fn completed(&mut self, turn: &Target, now: u64) {
        if self.first_turn.as_ref() == Some(turn) {
            self.first_turn = None;
            self.congratulate_until = Some(now + 12_000);
        }
    }
    fn tip(&mut self, tip: Tip, text: &'static str, now: u64) {
        if !self.progress.tips.contains(&tip) {
            self.progress.tips.push(tip);
            self.say(text, now);
            self.next_tip = now + 90_000;
        }
    }
    pub fn tick(&mut self, now: u64, p: &Projection, c: &Config, blocked: bool, has_banter: bool) {
        if !self.ready || self.progress.step == Step::Skipped {
            return;
        }
        if let Some(last) = &self.last_form {
            if last != &p.form_id && p.dominant_agent.is_some() {
                self.changed_form = true;
            }
        }
        if self.last_form.as_ref() != Some(&p.form_id) {
            self.last_form = Some(p.form_id.clone());
        }
        let idle = p.state == DisplayState::Idle && p.bubble_key.is_none() && p.pending_count == 0;
        let can_show = !blocked && p.bubble_key.is_none() && p.pending_count == 0;
        let running = matches!(p.state, DisplayState::Thinking | DisplayState::Working);
        if self.line.as_ref().is_some_and(|l| {
            now >= l.until
                || !can_show
                || if l.during_work {
                    !running || p.dominant_agent != self.progress.agents.first().copied()
                } else {
                    !idle
                }
        }) {
            self.line = None;
            self.revision += 1;
        }
        if !can_show || !idle {
            self.visible_since = None;
        }
        if self.progress.step == Step::Welcome {
            if !can_show || !idle {
                return;
            }
            let previous = self.visible_since.replace(now).unwrap_or(now);
            self.intro_ms += now.saturating_sub(previous);
            let Some(&(due, text, pose)) = INTRO.get(self.progress.next_line) else {
                return;
            };
            if self.intro_ms >= due {
                self.intro_ms = due;
                self.progress.next_line += 1;
                if self.progress.next_line == INTRO.len() {
                    self.step(Step::Nickname);
                }
                self.say(
                    if c.ghost && self.progress.next_line >= 5 {
                        "从托盘打开「设置与接入」吧！"
                    } else {
                        text
                    },
                    now,
                );
                if let Some(line) = &mut self.line {
                    line.pose = pose;
                    if self.progress.next_line == 5 {
                        line.until = now + 12_000;
                    }
                }
            }
            return;
        }
        if !matches!(self.progress.step, Step::Verified | Step::Finished) {
            return;
        }
        if let Some(deadline) = self.congratulate_until {
            if now >= deadline
                || blocked
                || !matches!(p.state, DisplayState::Done | DisplayState::Idle)
            {
                self.congratulate_until = None;
            } else if idle {
                self.congratulate_until = None;
                self.say("第一次一起工作，感觉还不错嘛～", now);
                self.next_tip = now + 60_000;
            }
        }
        if !idle || !can_show || self.line.is_some() || now < self.next_tip {
            return;
        }
        let unseen = |tip| !self.progress.tips.contains(&tip);
        if self.returning && !c.autostart && unseen(Tip::Startup) {
            self.tip(Tip::Startup, "要不要让我每天陪你一起开工？", now);
        } else if !has_banter && unseen(Tip::Banter) {
            self.tip(Tip::Banter, "想听我偶尔说说心里话吗？", now);
        } else if self.changed_form && unseen(Tip::Costume) {
            self.tip(Tip::Costume, "怎么样？这身衣服好看吧！", now);
        } else if !c.ghost && now >= 300_000 && unseen(Tip::Ghost) {
            self.tip(Tip::Ghost, "挡住你了吗？右键可开启点击穿透哦。", now);
        }
    }
}

#[cfg(test)]
mod tests;
