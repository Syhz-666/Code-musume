import type {
  Agent,
  BanterStatus,
  GuideSnapshot,
  HookStatus,
  InstallPreview,
} from "@code-musume/protocol";
import { useCallback, useEffect, useState } from "react";
import avatar from "../assets/branding/avatar.png";
import { invoke, isTauri, watchGuide } from "./bridge";
import { agentNames } from "./settings-layout";
import "./settings-guide.css";

type Action =
  | { type: "restart" | "skip" | "finish" | "preview" }
  | { type: "nickname"; value: string | null }
  | { type: "detected"; agents: Agent[] };

export function useGuide(statuses: HookStatus[], onError: (message: string) => void) {
  const [guide, setGuide] = useState<GuideSnapshot>();
  const accept = useCallback((snapshot: GuideSnapshot) => {
    setGuide((old) => (!old || snapshot.revision > old.revision ? snapshot : old));
  }, []);
  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;
    void watchGuide("open", (next) => {
      if (!cancelled) accept(next);
    })
      .then((dispose) => {
        if (cancelled) dispose();
        else stop = dispose;
      })
      .catch((e: unknown) => {
        if (!cancelled) onError(String(e));
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [accept, onError]);
  const send = useCallback(
    async (action: Action) => {
      accept(await invoke<GuideSnapshot>("onboarding", { action }));
    },
    [accept],
  );
  useEffect(() => {
    if (guide?.step !== "nickname" && guide?.step !== "connect") return;
    const agents = statuses.filter((s) => s.installed).map((s) => s.agent);
    if (agents.length)
      void send({ type: "detected", agents }).catch((e: unknown) => onError(String(e)));
  }, [guide?.step, statuses, send, onError]);
  const active = guide && !["skipped", "finished", "welcome"].includes(guide.step) ? guide : null;
  return { active, send };
}

type Props = {
  guide: GuideSnapshot;
  busy: boolean;
  pending: InstallPreview | null;
  act: (action: Action) => void;
};

function Nickname({ act, busy }: Pick<Props, "act" | "busy">) {
  const [name, setName] = useState("");
  useEffect(() => {
    let cancelled = false;
    void invoke<BanterStatus>("get_banter_status")
      .then(({ config }) => {
        if (!cancelled) setName((value) => value || config.nickname);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <>
      <h3>对啦，我该怎么称呼你呢？</h3>
      <p>昵称和「碎碎念」共用，随时可以改。填昵称不会开启碎碎念。</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && name.trim()) act({ type: "nickname", value: name.trim() });
        }}
      >
        <input
          aria-label="你的昵称"
          placeholder="昵称（选填）"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={busy}
        />
        <button type="submit" disabled={busy || !name.trim()}>
          记住啦
        </button>
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => act({ type: "nickname", value: null })}
        >
          跳过昵称
        </button>
      </form>
    </>
  );
}

function Hint({ guide, busy, pending, act }: Props) {
  if (pending?.operation === "install")
    return (
      <>
        <h3>先看看我要修改的地方吧。</h3>
        <p>检查下方的文件和接线详情，点「确认写入」才会添加工作通知。之后也可以卸载接线。</p>
      </>
    );
  if (guide.step === "nickname") return <Nickname act={act} busy={busy} />;
  if (guide.step === "verified")
    return (
      <>
        <h3>收到{guide.agents[0] && agentNames[guide.agents[0]]}的工作消息啦！</h3>
        <p>联动成功。以后看我的动作，就知道工作进展啦。</p>
      </>
    );
  if (guide.step === "verify")
    return (
      <>
        <h3>接线已写好，试着交给助手一个小任务吧！</h3>
        {guide.agents.includes("codex") && (
          <p>在 Codex 桌面审阅并信任新增的 Hook，再新开一个本机任务。</p>
        )}
        {guide.agents.includes("claude-code") && (
          <p>在受信任的项目里新开 Claude Code 会话，发一条消息。</p>
        )}
        <p>等我收到工作消息就能确认联动。可以先关掉设置。</p>
      </>
    );
  return (
    <>
      <h3>让我认识一下你的工作伙伴吧！</h3>
      <p>选一个常用的助手，点「预览接线」。接好后，我就能提醒你工作进度啦。</p>
    </>
  );
}

export function SettingsGuide(props: Props) {
  const done = props.guide.step === "verified";
  return (
    <section
      className="settings-guide"
      aria-label="新手引导"
      data-testid="guide"
      data-step={props.guide.step}
    >
      <img width="52" height="52" src={avatar} alt="" />
      <div aria-live="polite">
        <Hint {...props} />
      </div>
      <button
        type="button"
        className="text-button"
        disabled={props.busy}
        onClick={() => props.act({ type: done ? "finish" : "skip" })}
      >
        {done ? "知道啦" : "跳过引导"}
      </button>
    </section>
  );
}

export function ReplayGuide({ busy, restart }: { busy: boolean; restart: () => void }) {
  return (
    <button
      className="text-button replay-guide"
      type="button"
      onClick={restart}
      disabled={busy || !isTauri()}
    >
      重新开始新手引导
    </button>
  );
}
