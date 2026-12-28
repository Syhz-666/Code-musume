import {
  type Agent,
  type AnimationPreview,
  AnimationPreviewStore,
  type CodexSyncFailure,
  type CodexSyncMetrics,
  type Config,
  type Diagnostic,
  type DisplayState,
  type HookStatus,
  type InstallPreview,
  STATE_LABELS,
} from "@code-musume/protocol";
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BanterSettings } from "./banter-settings";
import { invoke, isTauri, preview, watchAnimationPreview, watchProjection } from "./bridge";
import { builtinForm, builtinManifest } from "./builtin-character";
import { CharacterPortrait, formName } from "./character-portrait";
import { AgentMark, Icon } from "./settings-art";
import { ReplayGuide, SettingsGuide, useGuide } from "./settings-guide";
import { agentNames, type Page, SettingsLayout } from "./settings-layout";
import { Preferences } from "./settings-preferences";
import "./settings.css";
import "virtual:desktop-test";

const defaults: Config = {
  schemaVersion: 1,
  formLock: null,
  agentForms: {},
  ghost: false,
  userHidden: false,
  manualAnimationEnabled: false,
  fullscreenHide: true,
  autostart: false,
  position: null,
};
type CodexSync = {
  enabled: boolean;
  sessions: Record<
    string,
    {
      status: "observed" | "degraded" | "never";
      questions: { blocking: number; asynchronous: number };
    }
  >;
  metrics: CodexSyncMetrics | null;
};
const syncFailureText: Record<CodexSyncFailure, string> = {
  "unsupported-version": "协议版本不受支持",
  "version-changed": "协议版本变化，需重新同步",
  "invalid-frame": "同步数据格式无法读取",
  "revision-gap": "缺少中间更新，需重新同步",
  disconnected: "桌面同步已断开",
};
function codexSyncText(sync: CodexSync) {
  const sessions = Object.values(sync.sessions);
  const pending = sessions.reduce(
    (sum, s) => sum + s.questions.blocking + s.questions.asynchronous,
    0,
  );
  const local = `本地待回答问题卡 ${pending} 张`;
  if (!sync.enabled) return `${local}，旧版同步已关闭，命令审批状态未知`;
  const observed = sessions.filter((s) => s.status === "observed").length;
  const metrics = sync.metrics;
  const state = sessions.length ? `已同步 ${observed}/${sessions.length}` : "尚无会话";
  const details = [local, state];
  if (sessions.length > observed) details.push("未同步会话的人工审批状态未知");
  if (metrics) {
    details.push(
      `收到的协议 ${metrics.lastReceivedVersion ?? "暂无"}（支持 ${metrics.supportedVersions.join(" / ")}）`,
      `已采集 ${metrics.visibleMessages} 条进度`,
    );
    if (metrics.lastVisibleAtUnixMs != null)
      details.push(`最近采集于 ${new Date(metrics.lastVisibleAtUnixMs).toLocaleString()}`);
    if (metrics.lastFailure) details.push(`最近同步异常：${syncFailureText[metrics.lastFailure]}`);
  }
  return details.join("，");
}
const agents = ["claude-code", "codex"] as const;

function Settings() {
  const [p, setP] = useState(preview),
    [config, setConfig] = useState(defaults);
  const [tab, setTab] = useState<Page>("connect"),
    [scope, setScope] = useState<"user" | "project">("user"),
    [cwd, setCwd] = useState("");
  const [statuses, setStatuses] = useState<HookStatus[]>([]),
    [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]),
    [codexSync, setCodexSync] = useState<CodexSync | null>(null);
  const [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState<InstallPreview | null>(null);
  const { active: guide, send: guideAction } = useGuide(busy ? [] : statuses, setError);
  const guideRef = useRef<HTMLDivElement>(null);
  const [animationPreview, setAnimationPreview] = useState<AnimationPreview | null>(null);
  const previewStore = useRef(new AnimationPreviewStore());
  const acceptAnimationPreview = useCallback((next: AnimationPreview) => {
    if (!previewStore.current.accept(next)) return;
    setAnimationPreview(next);
    setConfig((previous) => ({ ...previous, manualAnimationEnabled: next.enabled }));
  }, []);
  useEffect(() => {
    let cancel = false,
      stop: (() => void) | undefined,
      stopAnimationPreview: (() => void) | undefined;
    void watchProjection(setP)
      .then((f) => {
        if (cancel) f();
        else stop = f;
      })
      .catch((e: unknown) => setError(String(e)));
    void watchAnimationPreview((next) => {
      if (!cancel) acceptAnimationPreview(next);
    })
      .then((f) => {
        if (cancel) f();
        else stopAnimationPreview = f;
      })
      .catch((e: unknown) => setError(String(e)));
    if (isTauri())
      void invoke<Config>("get_config")
        .then((c) => {
          if (!cancel) {
            setConfig({
              ...c,
              manualAnimationEnabled:
                previewStore.current.current?.enabled ?? c.manualAnimationEnabled,
            });
          }
        })
        .catch((e: unknown) => setError(String(e)));
    return () => {
      cancel = true;
      stop?.();
      stopAnimationPreview?.();
    };
  }, [acceptAnimationPreview]);
  const planRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (guide?.step && !pending) guideRef.current?.scrollIntoView({ block: "nearest" });
  }, [guide?.step, pending]);
  useEffect(() => {
    if (pending) planRef.current?.scrollIntoView({ block: "nearest" });
  }, [pending]);
  const directory = scope === "project" ? cwd : null;
  useEffect(() => {
    setStatuses([]);
    if (!isTauri() || directory === "") return;
    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        void Promise.all(
          agents.map((agent) =>
            invoke<HookStatus>("hook_status", { agent, scope, cwd: directory }),
          ),
        )
          .then((results) => {
            if (!cancelled) setStatuses(results);
          })
          .catch((e: unknown) => {
            if (!cancelled) setError(String(e));
          });
      },
      directory ? 250 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [scope, directory]);
  const portraitId =
    config.formLock ??
    (p.dominantAgent &&
      (config.agentForms[p.dominantAgent] ?? builtinManifest.agentForms[p.dominantAgent])) ??
    builtinManifest.defaultForm;
  const portrait = builtinForm(portraitId);
  const previewState = animationPreview?.enabled ? animationPreview.state : null;
  async function task(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function save(next = config) {
    await task(async () => {
      setConfig(await invoke<Config>("set_config", { config: next }));
      setMessage("设置已保存");
    });
  }
  async function prepare(agent: Agent, operation: string) {
    await task(async () => {
      setPending(null);
      let target = directory;
      if (target === "") {
        target = await invoke<string | null>("choose_project_directory");
        if (!target) return;
        setCwd(target);
      }
      setPending(
        await invoke<InstallPreview>("preview_hooks", {
          agent,
          operation,
          scope,
          cwd: target,
        }),
      );
      if (guide && operation === "install" && guide.step !== "verified") {
        await guideAction({ type: "preview" });
      }
    });
  }
  async function confirm() {
    const plan = pending;
    if (!plan) return;
    await task(async () => {
      await invoke("apply_hooks", {
        agent: plan.agent,
        operation: plan.operation,
        scope,
        cwd: directory,
        digest: plan.digest,
      });
      setPending(null);
      setStatuses(
        await Promise.all(
          agents.map((agent) =>
            invoke<HookStatus>("hook_status", { agent, scope, cwd: directory }),
          ),
        ),
      );
      setMessage(
        plan.agent === "codex" && plan.operation === "install"
          ? "接线已写入。请在 Codex 中审阅并信任这些 hook，然后新开本机任务验证。"
          : plan.operation === "install"
            ? "接线已写入，请新开受信任项目中的会话验证。"
            : "已卸载所选接线",
      );
    });
  }
  async function chooseProject() {
    await task(async () => {
      const path = await invoke<string | null>("choose_project_directory");
      if (path) {
        setPending(null);
        setCwd(path);
      }
    });
  }
  return (
    <SettingsLayout
      projection={p}
      tab={tab}
      onSelect={(id) => {
        setTab(id);
        setError("");
        setMessage("");
      }}
      onQuit={() => void task(() => invoke<void>("quit_app"))}
    >
      {!isTauri() && <p className="notice">界面预览 · 在桌宠应用中打开设置即可保存更改。</p>}
      {(error || message) && (
        <div
          className={`notice feedback ${error ? "error" : "success"}`}
          role={error ? "alert" : "status"}
        >
          {error || message}
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => {
              setMessage("");
              setError("");
            }}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      {tab === "connect" && (
        <>
          {guide && (
            <div ref={guideRef}>
              <SettingsGuide
                guide={guide}
                pending={pending}
                busy={busy}
                act={(action) => void task(() => guideAction(action))}
              />
            </div>
          )}
          <section className="panel scope">
            <div className="row">
              <h3>
                <Icon name="folder" />
                接线范围
              </h3>
              <fieldset className="segments" aria-label="接线范围">
                {(
                  [
                    ["user", "所有项目"],
                    ["project", "指定项目"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    type="button"
                    key={id}
                    data-testid={`scope-${id}`}
                    aria-pressed={scope === id}
                    disabled={busy}
                    onClick={() => {
                      if (id === scope) return;
                      setPending(null);
                      setError("");
                      setMessage("");
                      setScope(id);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </fieldset>
            </div>
            {scope === "project" ? (
              <div className="path-input">
                <input
                  aria-label="项目目录"
                  placeholder="选择或粘贴项目目录"
                  value={cwd}
                  disabled={busy}
                  onChange={(e) => {
                    setPending(null);
                    setError("");
                    setMessage("");
                    setCwd(e.target.value);
                  }}
                />
                <button
                  className="secondary"
                  type="button"
                  disabled={busy || !isTauri()}
                  onClick={() => void chooseProject()}
                >
                  选择目录
                </button>
              </div>
            ) : (
              <p>接线后，新打开的受信任项目都可以联动。</p>
            )}
          </section>
          <section
            className="panel connections"
            aria-busy={isTauri() && directory !== "" && !error && statuses.length !== agents.length}
          >
            <h3>
              <Icon name="plug" />
              编程助手
            </h3>
            {agents.map((agent) => {
              const connection = statuses.find((s) => s.agent === agent);
              const seen = p.sessions.some((s) => s.agent === agent);
              const installed = connection?.installed;
              return (
                <article key={agent} className="agent-row">
                  <AgentMark agent={agent} />
                  <div className="agent-info">
                    <div className="agent-title">
                      <h4>{agentNames[agent]}</h4>
                      <span className={seen || installed ? "tag linked" : "tag"}>
                        {seen
                          ? "已收到事件"
                          : installed
                            ? "已接线"
                            : connection
                              ? "尚未接线"
                              : directory === ""
                                ? "待选目录"
                                : "未检查"}
                      </span>
                    </div>
                    <p>
                      {agent === "codex"
                        ? "支持本机任务，接线后需在 Codex 中确认信任。"
                        : "同步工作进度、审批请求和完成状态。"}
                    </p>
                  </div>
                  <div className="agent-actions">
                    <button
                      type="button"
                      disabled={busy || !isTauri()}
                      data-guide-target={guide?.step === "connect" && !pending}
                      onClick={() => void prepare(agent, "install")}
                      data-testid={`preview-${agent}`}
                    >
                      {installed ? "更新接线" : "预览接线"}
                      <Icon name="right" size={14} />
                    </button>
                    {installed && (
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy}
                        onClick={() => void prepare(agent, "uninstall")}
                      >
                        卸载接线
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
          {pending && (
            <section className="panel preview-panel" ref={planRef}>
              <h3>
                {pending.operation === "install" ? "添加工作事件连接" : "移除工作事件连接"} ·{" "}
                {agentNames[pending.agent]}
              </h3>
              <p>{pending.target}</p>
              {pending.warnings.map((w) => (
                <p className="notice" key={w}>
                  {w}
                </p>
              ))}
              <details>
                <summary>查看接线详情</summary>
                <pre>{pending.changes}</pre>
              </details>
              <div className="actions">
                <button
                  type="button"
                  disabled={busy || !pending.changed}
                  data-guide-target={Boolean(
                    guide && guide.step !== "verified" && pending.operation === "install",
                  )}
                  onClick={() => void confirm()}
                >
                  {pending.changed ? "确认写入" : "配置已是最新"}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setPending(null)}
                >
                  取消
                </button>
              </div>
            </section>
          )}
          <p className="footnote guide-footer">
            <Icon name="shield" size={16} />
            接线前可预览改动，确认后才会写入配置。
            {!guide && (
              <ReplayGuide
                busy={busy}
                restart={() =>
                  void task(async () => {
                    setPending(null);
                    await guideAction({ type: "restart" });
                  })
                }
              />
            )}
          </p>
        </>
      )}
      {tab === "character" && (
        <>
          <section className="panel wardrobe">
            <CharacterPortrait key={portrait.id} form={portrait} />
            <div className="form-grid">
              <label className="wide">
                形态
                <select
                  value={config.formLock ?? ""}
                  data-testid="form-select"
                  onChange={(e) => setConfig({ ...config, formLock: e.target.value || null })}
                >
                  <option value="">自动切换</option>
                  {builtinManifest.forms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {formName(f.id)}
                    </option>
                  ))}
                </select>
              </label>
              {!config.formLock &&
                agents.map((agent) => (
                  <label key={agent}>
                    {agentNames[agent]} 形态
                    <select
                      value={config.agentForms[agent] ?? ""}
                      onChange={(e) => {
                        const forms = { ...config.agentForms };
                        if (e.target.value) forms[agent] = e.target.value;
                        else delete forms[agent];
                        setConfig({ ...config, agentForms: forms });
                      }}
                    >
                      <option value="">
                        默认 · {formName(builtinManifest.agentForms[agent]).replace(/ 形态$/, "")}
                      </option>
                      {builtinManifest.forms.map((f) => (
                        <option key={f.id} value={f.id}>
                          {formName(f.id)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              <div className="save-row">
                <button type="button" disabled={busy || !isTauri()} onClick={() => void save()}>
                  保存形态设置
                </button>
              </div>
            </div>
          </section>
          <section className="panel" data-testid="animation-preview-panel">
            <label className="toggle-row">
              <Icon name="monitor" />
              <span>
                <strong>手动状态预览</strong>
                <small>只改变桌宠的动作，真实工作状态仍会更新。</small>
              </span>
              <input
                type="checkbox"
                data-testid="animation-preview-enabled"
                checked={animationPreview?.enabled ?? false}
                disabled={busy || !isTauri() || !animationPreview}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  void task(async () => {
                    acceptAnimationPreview(
                      await invoke<AnimationPreview>("set_animation_preview_enabled", {
                        enabled,
                      }),
                    );
                  });
                }}
              />
            </label>
            {animationPreview?.enabled && (
              <div className="animation-preview-controls">
                <label>
                  预览状态
                  <select
                    aria-label="预览动画状态"
                    data-testid="animation-preview-state"
                    value={previewState ?? ""}
                    disabled={busy || !isTauri()}
                    onChange={(e) => {
                      const state = e.target.value as DisplayState;
                      void task(async () => {
                        acceptAnimationPreview(
                          await invoke<AnimationPreview>("set_animation_preview_state", {
                            state,
                          }),
                        );
                      });
                    }}
                  >
                    <option value="" disabled>
                      选择预览状态
                    </option>
                    {(
                      [
                        "idle",
                        "thinking",
                        "working",
                        "waiting-permission",
                        "notification",
                        "done",
                        "error",
                        "sleeping",
                      ] as const
                    ).map((state) => (
                      <option key={state} value={state}>
                        {STATE_LABELS[state]}
                      </option>
                    ))}
                  </select>
                </label>
                <p data-testid="animation-preview-mode">
                  当前显示：
                  {previewState
                    ? `手动预览 · ${STATE_LABELS[previewState]}`
                    : `真实状态 · ${STATE_LABELS[p.state]}`}
                </p>
                <p data-testid="animation-preview-real-state">
                  实时工作状态：{STATE_LABELS[p.state]}
                </p>
                <button
                  type="button"
                  data-testid="animation-preview-return"
                  disabled={busy || !isTauri() || !previewState}
                  onClick={() =>
                    void task(async () => {
                      acceptAnimationPreview(
                        await invoke<AnimationPreview>("set_animation_preview_state", {
                          state: null,
                        }),
                      );
                    })
                  }
                >
                  返回真实状态
                </button>
                <p className="hint">关闭设置窗口后仍保留手动预览；重启代码娘后自动回到真实状态。</p>
              </div>
            )}
          </section>
        </>
      )}
      {tab === "preferences" && (
        <Preferences config={config} setConfig={setConfig} busy={busy} save={save} />
      )}
      {tab === "banter" && <BanterSettings />}
      {tab === "diagnostics" && (
        <>
          <section className="panel">
            <div className="row">
              <h3>
                <Icon name="diagnostics" />
                实时会话
              </h3>
              <button
                type="button"
                className="secondary"
                disabled={busy || !isTauri()}
                onClick={() =>
                  void task(async () => {
                    await invoke("reset_sessions");
                    setMessage("已清理旧状态，等待新的工作事件");
                  })
                }
              >
                清理旧状态
              </button>
            </div>
            <div className="metrics">
              <div>
                活跃会话<strong>{p.activeSessions}</strong>
              </div>
              <div>
                待处理<strong>{p.pendingCount}</strong>
              </div>
              <div>
                无效或丢失<strong>{p.missedEvents}</strong>
              </div>
              <div>
                可信度
                <strong>
                  {p.certainty === "observed"
                    ? "有事件依据"
                    : p.certainty === "stale"
                      ? "消息较旧"
                      : "暂不确定"}
                </strong>
              </div>
            </div>
            {p.sessions.length ? (
              <table>
                <thead>
                  <tr>
                    <th>来源</th>
                    <th>会话</th>
                    <th>状态</th>
                    <th>待处理</th>
                  </tr>
                </thead>
                <tbody>
                  {p.sessions.map((s) => (
                    <tr key={`${s.agent}:${s.label}`}>
                      <td>{agentNames[s.agent]}</td>
                      <td>{s.label}</td>
                      <td>{STATE_LABELS[s.state]}</td>
                      <td>{s.pendingCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="empty">
                <Icon name="sessions" size={30} />
                <p>还没有会话</p>
                <small>接线后开始一轮工作，就能在这里看到状态。</small>
              </div>
            )}
          </section>
          <section className="panel">
            <div className="row">
              <h3>
                <Icon name="clock" />
                事件记录
              </h3>
              <button
                type="button"
                disabled={busy || !isTauri()}
                onClick={() =>
                  void task(async () => {
                    setDiagnostics(await invoke<Diagnostic[]>("get_diagnostics"));
                    const report = await invoke<{ codexApprovalSync: CodexSync }>(
                      "get_pipeline_diagnostics",
                    );
                    setCodexSync(report.codexApprovalSync);
                  })
                }
              >
                <Icon name="refresh" size={16} />
                刷新事件记录
              </button>
            </div>
            <p>只记录事件名称、状态与会话短标识。提示内容、代码和路径不会写入记录。</p>
            {codexSync && (
              <p data-testid="codex-approval-sync" className="notice">
                Codex 提问与审批 · {codexSyncText(codexSync)}
              </p>
            )}
            {diagnostics.length > 0 ? (
              <pre>
                {diagnostics
                  .map((d) =>
                    [d.seq, d.agent ?? "接收服务", d.event, d.sessionLabel ?? "—", d.outcome].join(
                      "  ",
                    ),
                  )
                  .join("\n")}
              </pre>
            ) : (
              codexSync && <p>暂无事件记录</p>
            )}
          </section>
        </>
      )}
    </SettingsLayout>
  );
}
const host = document.getElementById("app");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Settings />
    </StrictMode>,
  );
}
