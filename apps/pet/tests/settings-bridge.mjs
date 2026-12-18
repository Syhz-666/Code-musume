// Used only by test-settings.mjs's in-memory Vite server.
import { builtinManifest } from "../src/builtin-character";

export { preview, watchAnimationPreview, watchProjection } from "../src/bridge.ts";
export const isTauri = () => true;
export const watchUpdates = async () => () => {};
const updates = {
  automatic: true,
  checkedAt: 0,
  available: null,
  preview: false,
  supported: true,
  size: null,
  busy: "",
  error: null,
};
window.updateTest = { installs: [], offline: false };
window.uninstallTest = { calls: [], reject: true };
let offered;
let config = {
  schemaVersion: 1,
  characterId: "builtin",
  formLock: null,
  agentForms: {},
  ghost: false,
  userHidden: false,
  reducedMotion: false,
  manualAnimationEnabled: false,
  fullscreenHide: true,
  autostart: false,
  renderer: "pixi",
  position: null,
};
let banter = {
  enabled: false,
  idleEnabled: false,
  protocol: "open-ai",
  baseUrl: "",
  model: "",
  nickname: "",
  promptCache: false,
};
export async function invoke(name, args = {}) {
  switch (name) {
    case "update_status":
      return { ...updates };
    case "set_auto_update":
      updates.automatic = args.automatic;
      return;
    case "check_update":
      if (window.updateTest.offline) throw "模拟网络不可用";
      Object.assign(updates, {
        available: "1.2.3",
        preview: true,
        checkedAt: 1797523200,
        size: 210 * 1024 * 1024,
      });
      return;
    case "install_update":
      window.updateTest.installs.push(args.version);
      throw "模拟文件校验失败，更新已取消";
    case "prepare_uninstall":
      offered = crypto.randomUUID();
      window.uninstallTest.calls.push("prepare");
      return offered;
    case "cancel_uninstall":
    case "confirm_uninstall": {
      if (!offered || args.ticket !== offered) throw "无效确认";
      offered = undefined;
      window.uninstallTest.calls.push(name === "cancel_uninstall" ? "cancel" : "confirm");
      if (name === "confirm_uninstall" && window.uninstallTest.reject) throw "模拟卸载失败";
      return;
    }
    case "get_config":
      return config;
    case "list_characters":
      return [builtinManifest];
    case "hook_status":
      return { agent: args.agent, installed: false };
    case "get_banter_status":
      return { config: banter, hasKey: false, skippedLong: 0, outcome: "尚未请求" };
    case "save_banter":
      if (args.config.enabled && !args.config.model) throw "请填写模型名";
      banter = args.config;
      return { config: banter, hasKey: false };
    case "set_config":
      config = args.config;
      return config;
    case "get_diagnostics":
      return [];
    case "get_pipeline_diagnostics":
      return { codexApprovalSync: { enabled: false, sessions: {}, metrics: null } };
    default:
      throw Error(`Unexpected settings mock call: ${name}`);
  }
}
