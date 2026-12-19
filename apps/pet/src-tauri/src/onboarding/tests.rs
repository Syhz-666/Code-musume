use super::*;
use code_musume_contracts::EnvelopeSrc;
use tempfile::tempdir;

fn initial() -> (tempfile::TempDir, Guide, Engine) {
    let dir = tempdir().unwrap();
    let mut guide = Guide::load(dir.path(), true);
    let engine = Engine::new("test".into(), Config::default());
    guide.act(Action::Ready, 0);
    tick(&mut guide, &engine, 0);
    (dir, guide, engine)
}
fn tick(guide: &mut Guide, engine: &Engine, now: u64) {
    guide.tick(now, &engine.snapshot(), &engine.config, false, false);
}
fn event(agent: Agent, name: &str) -> EnvelopeV2 {
    let field = if agent == Agent::Codex {
        "turn_id"
    } else {
        "prompt_id"
    };
    EnvelopeV2 {
        v: 2,
        id: uuid::Uuid::new_v4().to_string(),
        agent,
        event: name.into(),
        ts: 1,
        src: EnvelopeSrc {
            cli: "test".into(),
            pid: 1,
        },
        payload: serde_json::json!({"session_id":"synthetic-session",(field):"synthetic-turn"})
            .to_string(),
        parse_error: None,
    }
}
fn ingest(guide: &mut Guide, engine: &mut Engine, e: EnvelopeV2, now: u64) {
    engine.ingest(e.clone(), now);
    if engine.latest_diagnostic().unwrap().outcome == "applied" {
        guide.work(&e, engine, now);
    }
    if let Some(t) = engine.take_completed_turn() {
        guide.completed(&t, now);
    }
    tick(guide, engine, now);
}

#[test]
fn fresh_profile_greets_once_and_never_changes_work() {
    let (dir, mut guide, engine) = initial();
    let before = engine.snapshot().revision;
    tick(&mut guide, &engine, 1999);
    assert!(guide.snapshot().text.is_none());
    for (now, message, pose) in INTRO {
        tick(&mut guide, &engine, now);
        assert_eq!(guide.snapshot().text.as_deref(), Some(message));
        assert!(message.chars().count() <= 20);
        assert_eq!(guide.snapshot().pose, pose);
    }
    tick(&mut guide, &engine, 88_001);
    assert!(guide.snapshot().text.is_none());
    tick(&mut guide, &engine, 900_000);
    assert!(guide.snapshot().text.is_none());
    assert_eq!(engine.snapshot().revision, before);
    guide.persist().unwrap();
    assert_eq!(
        Guide::load(dir.path(), true).snapshot().step,
        Step::Nickname
    );
}

#[test]
fn restarting_mid_welcome_resumes_without_repeating_the_greeting() {
    let (dir, mut guide, engine) = initial();
    tick(&mut guide, &engine, 2000);
    guide.persist().unwrap();
    let mut next = Guide::load(dir.path(), true);
    next.act(Action::Ready, 0);
    tick(&mut next, &engine, 0);
    tick(&mut next, &engine, 2000);
    assert!(next.snapshot().text.is_none());
    tick(&mut next, &engine, 5000);
    assert_eq!(next.snapshot().text.as_deref(), Some(INTRO[1].1));
}

#[test]
fn pause_early_open_and_skip_survive_relaunch() {
    let (dir, mut guide, engine) = initial();
    tick(&mut guide, &engine, 1_000);
    guide.tick(1_500, &engine.snapshot(), &engine.config, true, false);
    tick(&mut guide, &engine, 120_000);
    assert!(guide.snapshot().text.is_none());
    tick(&mut guide, &engine, 121_000);
    assert!(guide.snapshot().text.is_some());
    guide.act(Action::Open, 121_001);
    assert!(guide.snapshot().text.is_none());
    guide.act(Action::Nickname { value: None }, 121_002);
    guide.persist().unwrap();
    let mut next = Guide::load(dir.path(), true);
    assert_eq!(next.snapshot().step, Step::Connect);
    next.act(Action::Skip, 0);
    next.persist().unwrap();
    let mut skipped = Guide::load(dir.path(), true);
    assert_eq!(skipped.snapshot().step, Step::Skipped);
    skipped.act(Action::Restart, 0);
    assert!(skipped.asks_name());
}

#[test]
fn existing_corrupt_or_headless_profile_never_gets_an_uninvited_welcome() {
    for file in [
        "config.json",
        "banter.json",
        "updates.json",
        "onboarding.json",
    ] {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join(file), b"invalid").unwrap();
        let mut guide = Guide::load(dir.path(), true);
        guide.act(Action::Open, 0);
        assert_eq!(guide.snapshot().step, Step::Skipped);
        assert_eq!(fs::read(dir.path().join(file)).unwrap(), b"invalid");
    }
    let dir = tempdir().unwrap();
    assert_eq!(
        Guide::load(dir.path(), false).snapshot().step,
        Step::Skipped
    );
    assert!(!dir.path().join("onboarding.json").exists());
}

#[test]
fn existing_connection_skips_teaching_but_waits_for_its_own_task() {
    let (dir, mut guide, mut engine) = initial();
    guide.act(Action::Open, 0);
    guide.act(
        Action::Detected {
            agents: vec![Agent::Codex],
        },
        0,
    );
    guide.persist().unwrap();
    let mut guide = Guide::load(dir.path(), true);
    guide.act(Action::Ready, 0);
    ingest(
        &mut guide,
        &mut engine,
        event(Agent::ClaudeCode, "UserPromptSubmit"),
        100,
    );
    ingest(
        &mut guide,
        &mut engine,
        event(Agent::Codex, "SessionStart"),
        101,
    );
    assert_eq!(guide.snapshot().step, Step::Verify);
    assert!(guide.snapshot().text.is_none());
    guide.act(
        Action::Wired {
            agent: Agent::Codex,
            installed: false,
        },
        102,
    );
    assert_eq!(guide.snapshot().step, Step::Connect);
}

#[test]
fn only_a_new_accepted_main_event_verifies_and_only_its_stop_gets_a_followup() {
    for agent in [Agent::Codex, Agent::ClaudeCode] {
        let (dir, mut guide, mut engine) = initial();
        guide.act(Action::Open, 0);
        guide.act(
            Action::Nickname {
                value: Some("not-in-guide-file".into()),
            },
            0,
        );
        guide.act(Action::Preview, 1);
        assert_eq!(guide.snapshot().step, Step::Connect);
        guide.act(
            Action::Wired {
                agent,
                installed: true,
            },
            2,
        );
        assert_eq!(guide.snapshot().step, Step::Verify);
        let mut bad = event(agent, "UserPromptSubmit");
        bad.payload = "{}".into();
        ingest(&mut guide, &mut engine, bad, 3);
        assert_eq!(guide.snapshot().step, Step::Verify);
        let prompt = event(agent, "UserPromptSubmit");
        ingest(&mut guide, &mut engine, prompt.clone(), 4);
        assert_eq!(guide.snapshot().step, Step::Verified);
        assert!(guide.snapshot().during_work);
        let rev = guide.revision;
        ingest(&mut guide, &mut engine, prompt, 5);
        assert_eq!(guide.revision, rev);
        guide.completed(&Target(agent, "another".into(), "synthetic-turn".into()), 6);
        assert!(guide.congratulate_until.is_none());
        ingest(&mut guide, &mut engine, event(agent, "Stop"), 10);
        assert_eq!(engine.snapshot().state, DisplayState::Done);
        assert!(guide.snapshot().text.is_none());
        engine.tick(3011);
        tick(&mut guide, &engine, 3011);
        assert!(guide.snapshot().text.unwrap().contains("第一次一起工作"));
        guide.persist().unwrap();
        let saved = fs::read_to_string(&guide.file).unwrap();
        for private in [
            "not-in-guide-file",
            "synthetic-session",
            "synthetic-turn",
            "第一次",
        ] {
            assert!(!saved.contains(private));
        }
        assert_eq!(
            Guide::load(dir.path(), true).snapshot().step,
            Step::Finished
        );
    }
}

#[test]
fn real_work_and_banter_preempt_tips_without_replay() {
    let (_dir, mut guide, mut engine) = initial();
    tick(&mut guide, &engine, 2000);
    ingest(
        &mut guide,
        &mut engine,
        event(Agent::Codex, "UserPromptSubmit"),
        2001,
    );
    assert!(guide.snapshot().during_work);
    guide.tick(2002, &engine.snapshot(), &engine.config, true, true);
    assert!(guide.snapshot().text.is_none());
    ingest(&mut guide, &mut engine, event(Agent::Codex, "Stop"), 2003);
    engine.tick(5004);
    guide.tick(5004, &engine.snapshot(), &engine.config, true, true);
    tick(&mut guide, &engine, 6000);
    assert!(guide.snapshot().text.is_none());
    guide.act(Action::Drag, 6001);
    assert!(guide.snapshot().text.unwrap().contains("新位置"));
    tick(&mut guide, &engine, 13000);
    guide.act(Action::Drag, 13001);
    assert!(guide.snapshot().text.is_none());
}

#[test]
fn optional_tips_only_follow_verified_work_and_do_not_repeat_on_restart() {
    let (dir, mut guide, mut engine) = initial();
    ingest(
        &mut guide,
        &mut engine,
        event(Agent::Codex, "UserPromptSubmit"),
        1,
    );
    guide.act(Action::Finish, 2);
    let mut pose = engine.snapshot();
    pose.form_id = "another-form".into();
    guide.tick(70_000, &pose, &engine.config, false, false);
    assert!(guide.snapshot().text.is_none());
    ingest(&mut guide, &mut engine, event(Agent::Codex, "Stop"), 70_100);
    engine.tick(73_101);
    tick(&mut guide, &engine, 73_101);
    tick(&mut guide, &engine, 133_102);
    assert!(guide.snapshot().text.unwrap().contains("心里话"));
    tick(&mut guide, &engine, 223_103);
    assert!(guide.snapshot().text.unwrap().contains("衣服"));
    tick(&mut guide, &engine, 313_104);
    assert!(guide.snapshot().text.unwrap().contains("穿透"));
    guide.persist().unwrap();
    let mut next = Guide::load(dir.path(), true);
    next.act(Action::Ready, 0);
    tick(&mut next, &engine, 60_000);
    assert!(next.snapshot().text.unwrap().contains("开工"));
    next.persist().unwrap();
    let mut again = Guide::load(dir.path(), true);
    again.act(Action::Ready, 0);
    tick(&mut again, &engine, 400_000);
    assert!(again.snapshot().text.is_none());
}

#[test]
fn a_concurrent_task_cancels_the_first_round_farewell() {
    let (_dir, mut guide, mut engine) = initial();
    ingest(
        &mut guide,
        &mut engine,
        event(Agent::Codex, "UserPromptSubmit"),
        1,
    );
    ingest(
        &mut guide,
        &mut engine,
        event(Agent::ClaudeCode, "UserPromptSubmit"),
        2,
    );
    ingest(&mut guide, &mut engine, event(Agent::Codex, "Stop"), 3);
    engine.tick(3004);
    tick(&mut guide, &engine, 3004);
    assert_eq!(engine.snapshot().dominant_agent, Some(Agent::ClaudeCode));
    assert!(guide.snapshot().text.is_none());
    ingest(
        &mut guide,
        &mut engine,
        event(Agent::ClaudeCode, "Stop"),
        3005,
    );
    engine.tick(6006);
    tick(&mut guide, &engine, 6006);
    assert!(guide.snapshot().text.is_none());
}
