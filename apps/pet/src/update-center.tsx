import { useCallback, useEffect, useRef, useState } from "react";
import { version } from "../src-tauri/tauri.conf.json";
import { invoke, isTauri, watchUpdates } from "./bridge";
import { Icon } from "./settings-art";

type Status = {
  automatic: boolean;
  checkedAt: number;
  available: string | null;
  preview: boolean;
  supported: boolean;
  size: number | null;
  busy: "" | "checking" | "downloading";
  error: string | null;
};

export function UpdateCenter() {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef(0);
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState("");
  const [action, setAction] = useState("");
  const [confirming, setConfirming] = useState<string>();
  const refresh = useCallback(async () => {
    const id = ++request.current;
    try {
      const next = await invoke<Status>("update_status");
      if (id === request.current) setStatus(next);
    } catch (e) {
      if (id === request.current) setError(String(e));
    }
  }, []);
  useEffect(() => {
    if (!isTauri()) return;
    const stop = watchUpdates(refresh);
    void refresh();
    return () => {
      ++request.current;
      void stop.then((fn) => fn());
    };
  }, [refresh]);
  const busy = !!action || !!status?.busy;
  const downloading = action === "install_update" || status?.busy === "downloading";
  const available = status?.available;
  const canInstall = !!(available && status.size);
  const confirm = canInstall && confirming === available;
  async function run(name: string, args?: Record<string, unknown>) {
    if (busy) return;
    setError("");
    setAction(name);
    setConfirming(undefined);
    try {
      await invoke(name, args);
    } catch (e) {
      setError(String(e));
    } finally {
      await refresh();
      setAction("");
    }
  }
  return (
    <>
      <button
        type="button"
        className="text-button version-link"
        data-testid="open-updates"
        disabled={!isTauri()}
        onClick={() => {
          setConfirming(undefined);
          setError("");
          dialog.current?.showModal();
          void refresh();
        }}
      >
        <span>v{version}</span>
        <strong>{available ? "有新版本" : "检查更新"}</strong>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="updates-heading"
        className="update-dialog"
        data-testid="updates-dialog"
        onCancel={(e) => {
          if (downloading) e.preventDefault();
        }}
      >
        <header>
          <Icon name="shield" size={26} />
          <div>
            <h3 id="updates-heading">版本更新</h3>
            <p>代码娘 v{version} · Windows x64</p>
          </div>
        </header>
        <label className="toggle-row">
          <span>
            <strong>自动检查新版本</strong>
            <small>每天从 GitHub 检查一次，包含预发布版。仅在你确认后下载。</small>
          </span>
          <input
            data-testid="auto-update"
            type="checkbox"
            checked={status?.automatic ?? false}
            disabled={busy || !status?.supported}
            onChange={(e) => void run("set_auto_update", { automatic: e.target.checked })}
          />
        </label>
        <div className="update-info" aria-live="polite">
          {downloading ? (
            "正在下载并校验文件，请保持应用运行…"
          ) : status?.busy === "checking" || action === "check_update" ? (
            "正在检查新版本…"
          ) : !status ? (
            "正在读取版本信息…"
          ) : !status.supported ? (
            "仅安装版支持更新。开发和测试环境不会联网。"
          ) : available ? (
            <>
              <strong>
                发现 v{available}
                {status.preview && " 预发布版"}
              </strong>
              {status.size ? (
                <p>安装包 · {(status.size / 1048576).toFixed(1)} MiB</p>
              ) : (
                <p>请重新检查以确认下载文件。</p>
              )}
            </>
          ) : status.error ? (
            "本次未能确认最新版本"
          ) : status.checkedAt ? (
            "当前已是最新版本"
          ) : (
            "还没有检查过新版本"
          )}
          {status?.checkedAt && !busy ? (
            <small>上次检查　{new Date(status.checkedAt * 1000).toLocaleString("zh-CN")}</small>
          ) : null}
        </div>
        {confirm && (
          <p className="update-confirm">
            确认更新到 v{available}
            ？安装包未经数字签名。校验通过后会退出并覆盖升级，保留设置与接线，随后重启。请先保存设置，等工作结束再继续。
          </p>
        )}
        {(error || status?.error) && !busy && (
          <p className="notice error" role="alert">
            {error || status?.error}
          </p>
        )}
        <div className="save-row">
          <button
            type="button"
            className="secondary"
            disabled={downloading}
            onClick={() => (confirm ? setConfirming(undefined) : dialog.current?.close())}
          >
            {confirm ? "取消" : "关闭"}
          </button>
          {status?.supported && !confirm && (
            <button
              type="button"
              data-testid="check-update"
              className={canInstall ? "secondary" : ""}
              disabled={busy}
              onClick={() => void run("check_update")}
            >
              立即检查
            </button>
          )}
          {canInstall && !downloading && (
            <button
              type="button"
              disabled={busy}
              data-testid={confirm ? "confirm-update" : "install-update"}
              onClick={() =>
                confirm
                  ? void run("install_update", { version: available })
                  : setConfirming(available)
              }
            >
              {confirm ? "确认更新并重启" : "更新到新版"}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
