import { useRef, useState } from "react";
import { invoke, isTauri } from "./bridge";

export function Uninstall({ busy }: { busy: boolean }) {
  const modal = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [ticket, setTicket] = useState("");
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const pending = useRef(false);
  const generation = useRef(0);

  async function open() {
    const current = ++generation.current;
    setTicket("");
    setError("");
    modal.current?.showModal();
    cancel.current?.focus();
    try {
      const id = await invoke<string>("prepare_uninstall");
      if (current === generation.current && modal.current?.open) setTicket(id);
      else void invoke("cancel_uninstall", { ticket: id }).catch(() => {});
    } catch (e) {
      if (current === generation.current) setError(String(e));
    }
  }

  function dismiss() {
    if (pending.current) return;
    // A native close event may arrive after the next dialog has opened.
    // Invalidate this ticket synchronously, before a new one can be issued.
    ++generation.current;
    setTicket("");
    if (ticket) void invoke("cancel_uninstall", { ticket }).catch(() => {});
    modal.current?.close();
  }

  async function confirm() {
    if (!ticket || pending.current) return;
    pending.current = true;
    setRemoving(true);
    setTicket("");
    try {
      await invoke("confirm_uninstall", { ticket });
      // Keep the dialog locked until the native application exits.
    } catch (e) {
      pending.current = false;
      setRemoving(false);
      setError(String(e));
      cancel.current?.focus();
    }
  }

  return (
    <>
      <button
        type="button"
        className="text-button uninstall-link"
        data-testid="uninstall"
        disabled={busy || !isTauri()}
        onClick={() => void open()}
      >
        卸载代码娘
      </button>
      <dialog
        ref={modal}
        className="uninstall-dialog"
        aria-labelledby="uninstall-title"
        aria-describedby="uninstall-details"
        onCancel={(e) => {
          e.preventDefault();
          dismiss();
        }}
      >
        <h2 id="uninstall-title">确定彻底卸载代码娘？</h2>
        <div id="uninstall-details">
          <p>将移除程序、开机启动项和已登记的工作接线。</p>
          <p>
            同时清除当前用户的设置、导入的角色副本、缓存和碎碎念保存的所有 API
            密钥。安装版和便携版共用这些数据。
          </p>
          <p>
            保留原始角色文件、项目和其他工具的接线。<strong>删除后无法恢复。</strong>
          </p>
        </div>
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
        <div className="save-row">
          <button
            type="button"
            ref={cancel}
            disabled={removing}
            className="secondary"
            onClick={dismiss}
          >
            {error ? "关闭" : "取消"}
          </button>
          <button
            type="button"
            className="danger"
            data-testid="confirm-uninstall"
            disabled={busy || !ticket || removing}
            onClick={() => void confirm()}
          >
            {removing ? "正在卸载…" : "确认彻底卸载"}
          </button>
        </div>
      </dialog>
    </>
  );
}
