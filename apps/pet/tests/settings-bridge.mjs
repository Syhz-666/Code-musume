// Used only by test-settings.mjs's in-memory Vite server.
import { builtinManifest } from "../src/builtin-character";

export { preview, watchAnimationPreview, watchProjection } from "../src/bridge.ts";
export const isTauri = () => true;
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
