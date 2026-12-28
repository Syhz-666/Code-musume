import type { BanterProjection } from "@code-musume/protocol";
import {
  type AnimationPreview,
  DEFAULT_ANIMATION_PREVIEW,
  type GuideSnapshot,
  type Projection,
  ProjectionStore,
  STATE_LABELS,
} from "@code-musume/protocol";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Application, Rectangle, Sprite, Texture } from "pixi.js";
import {
  invoke,
  isTauri,
  preview,
  watchAnimationPreview,
  watchBanter,
  watchGuide,
  watchProjection,
} from "./bridge";
import {
  builtinAssetUrl,
  builtinForm,
  builtinManifest,
  type CharacterForm,
  type Clip,
} from "./builtin-character";
import { spriteFramePosition } from "./sprite-layout";
import { SpriteTransition } from "./sprite-transition";
import { CostumePlayback, WaitingPresentation } from "./waiting-presentation";
import "./pet.css";
import "virtual:desktop-test";

let current = preview;
const projectionStore = new ProjectionStore();
let animationPreview: AnimationPreview = { ...DEFAULT_ANIMATION_PREVIEW };
let guide: GuideSnapshot | undefined;
function guideLine() {
  if (
    !guide?.text ||
    !visible ||
    manualPreviewActive() ||
    current.bubbleKey ||
    current.pendingCount ||
    (banter?.instanceId === current.instanceId && banter.text)
  )
    return null;
  if (guide.duringWork) {
    return current.dominantAgent === guide.agents[0] &&
      (current.state === "thinking" || current.state === "working")
      ? guide
      : null;
  }
  return current.state === "idle" ? guide : null;
}
const waitingPresentation = new WaitingPresentation();
let visualTarget = {
  formId: current.formId,
  state: current.state,
};
function manualPreviewActive() {
  return animationPreview.enabled && animationPreview.state !== null;
}
function displayedState() {
  return (
    (animationPreview.enabled ? animationPreview.state : null) ?? guideLine()?.pose ?? current.state
  );
}
function displayFPS() {
  if (!visible) return 1;
  if (
    rig ||
    costumeChange ||
    transition.active ||
    visualTarget.state !== displayedState() ||
    loadedForm !== current.formId ||
    elapsed < touchUntil
  )
    return 60;
  return 1;
}
let form: CharacterForm | null = null;
let elapsed = 0,
  touchUntil = 0,
  lastTouch = -5000,
  loadEpoch = 0,
  visible = true;
let renderFrames = 0,
  renderSince = performance.now();
let characterReady = false;
const atlases = new Map<
  string,
  { image: HTMLImageElement; texture: Texture | null; url: string }
>();
let loadedForm: string | null = null;
let loadingForm: string | null = null;
let switchScheduled = false;
let costumeChange: {
  from: CharacterForm;
  fromRig: Rig | null;
  key: string;
  clip: Clip;
  playback: CostumePlayback;
} | null = null;
let characterLoad: Promise<void> | null = null;
type Rig = Awaited<ReturnType<typeof import("./rig-runtime").loadRig>>;
let rig: Rig | null = null;
let rigLoad: AbortController | undefined;
let wakeDOM = () => {};
let receiptScheduled = false;
let acknowledged = "";
const host = document.getElementById("app");
if (!host) throw new Error("Missing pet host");
host.innerHTML =
  '<div class="bubble" aria-live="polite"></div><div class="character" role="button" aria-label="拖动代码娘" title="右键打开菜单"></div><div class="agent-label"></div>';
const bubble = host.querySelector<HTMLDivElement>(".bubble"),
  stage = host.querySelector<HTMLDivElement>(".character"),
  label = host.querySelector<HTMLDivElement>(".agent-label");
if (!bubble || !stage || !label) throw new Error("Missing pet view");
const bubbleNode = bubble,
  stageNode = stage,
  labelNode = label;
const transition = new SpriteTransition(stageNode);
let poseReady = false;
let renderer: "pixi" | "dom" = "pixi";
let app: Application | null = null;
let sprite: Sprite | null = null;
let frames: Texture[] = [],
  frameKey = "",
  domFrame = "";
function companion() {
  elapsed = performance.now();
  if (!manualPreviewActive() && current.state === "idle" && elapsed - lastTouch >= 5000) {
    lastTouch = elapsed;
    touchUntil = elapsed + 850;
  }
}
let dragNotified = false;
function dragPet() {
  const win = getCurrentWindow();
  const track = guide && guide.step !== "skipped" && !dragNotified && !guide.text;
  const before = track ? win.outerPosition().catch(() => null) : null;
  void win.startDragging().catch(() => {});
  if (!before) return;
  // A touch or an OS-initiated reposition is not a user drag.
  window.setTimeout(() => {
    void Promise.all([before, win.outerPosition()])
      .then(([start, end]) => {
        if (!start || (start.x === end.x && start.y === end.y)) return;
        dragNotified = true;
        return invoke("onboarding", { action: { type: "drag" } });
      })
      .catch(() => {});
  }, 750);
}
stageNode.addEventListener("pointerdown", (e) => {
  if (e.button === 0) {
    companion();
    if (isTauri()) dragPet();
  }
});
let contextMenuOpen = false;
document.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (!isTauri() || contextMenuOpen) return;
  contextMenuOpen = true;
  void invoke("show_pet_menu", { x: e.clientX, y: e.clientY })
    .catch(() => {
      bubbleNode.textContent = "菜单打开失败，请从托盘操作";
      bubbleNode.classList.add("shown");
    })
    .finally(() => {
      contextMenuOpen = false;
    });
});
document.addEventListener(
  "wheel",
  (e) => {
    if (e.ctrlKey) e.preventDefault();
  },
  { passive: false },
);
function switchToDomRenderer(error: unknown) {
  if (renderer === "dom") return;
  console.warn("标准渲染不可用，已自动切换到兼容模式", error);
  renderer = "dom";
  hostNode.dataset.renderer = renderer;
  const failed = app;
  app = null;
  failed?.stop?.();
  stageNode.querySelector(".pixi-pet")?.remove();
  // Keep the rig, decoded images and in-flight costume clock intact.
  stageNode.insertAdjacentHTML("afterbegin", '<div class="dom-sprite"></div>');
  sprite = null;
  wakeDOM();
  // A draw failure can occur inside the ticker that destroy() will release.
  queueMicrotask(() => {
    clearFrames();
    for (const atlas of atlases.values()) {
      atlas.texture?.destroy(true);
      atlas.texture = null;
    }
    if (failed?.renderer) failed.destroy(true, { children: true });
  });
}
function renderPixi() {
  try {
    app?.render();
  } catch (error) {
    switchToDomRenderer(error);
  }
}
async function initPixi() {
  app = new Application();
  await app.init({
    autoStart: false,
    preference: ["webgl"],
    backgroundAlpha: 0,
    width: 160,
    height: 166,
    antialias: true,
    resolution: Math.min(devicePixelRatio || 1, 2),
    autoDensity: true,
  });
  app.canvas.classList.add("pixi-pet");
  app.canvas.addEventListener("webglcontextlost", switchToDomRenderer, { once: true });
  stageNode.appendChild(app.canvas);
  sprite = new Sprite();
  sprite.anchor.set(0.5);
  sprite.position.set(80, 83);
  sprite.visible = false;
  app.stage.addChild(sprite);
  app.ticker.maxFPS = 24;
  app.ticker.remove(app.render, app);
  app.ticker.add(() => {
    draw();
    renderPixi();
  });
  app.start();
}
function clearFrames() {
  for (const t of frames) t.destroy(false);
  frames = [];
  frameKey = "";
  domFrame = "";
}
function formPending() {
  return loadedForm !== visualTarget.formId;
}
function costumeClip() {
  return form?.clips[`form-to-${visualTarget.formId}`];
}
function refreshVisualTarget(now: number, immediate = false) {
  const previous = visualTarget;
  visualTarget = waitingPresentation.resolve(
    { formId: current.formId, state: displayedState() },
    now,
    immediate || manualPreviewActive(),
  );
  return previous.formId !== visualTarget.formId;
}
function syncCharacter(immediate: boolean) {
  const key = visualTarget.formId;
  if (loadingForm === key || (!loadingForm && !formPending())) return;
  if (!immediate && visible && (costumeChange || (characterReady && costumeClip()))) return;
  characterLoad = loadForm(visualTarget.formId);
}
function cachePage(key: string, image: HTMLImageElement, url: string) {
  let texture: Texture | null = null;
  if (renderer === "pixi") {
    try {
      texture = Texture.from(image);
    } catch (error) {
      switchToDomRenderer(error);
    }
  }
  atlases.set(key, { image, url, texture });
}
const pendingPages = new Map<string, Promise<void>>();
function loadPage(name: string) {
  if (atlases.has(name)) return;
  const pending = pendingPages.get(name);
  if (pending) return pending;
  const url = builtinAssetUrl(name);
  const image = new Image();
  image.src = url;
  const load = image
    .decode()
    .then(() => cachePage(name, image, url))
    .catch((error) => console.warn(`无法加载内置图集 ${name}`, error))
    .finally(() => pendingPages.delete(name));
  pendingPages.set(name, load);
  return load;
}

async function loadForm(id: string, playCostume = false) {
  rigLoad?.abort();
  rigLoad = undefined;
  const previous = form;
  const changeKey = `form-to-${id}`;
  const changeClip = playCostume && characterReady ? previous?.clips[changeKey] : undefined;
  if (costumeChange) finishCostume();
  characterReady = false;
  loadingForm = id;
  const epoch = ++loadEpoch;
  const target = builtinForm(id);
  // A missing transition must not disable the destination rig or its stills.
  await Promise.all([loadPage(target.image), changeClip?.image && loadPage(changeClip.image)]);
  if (epoch !== loadEpoch) return;
  if (!atlases.has(target.image)) {
    const backup = builtinForm(target.id === "default" ? "base-rig" : "default");
    await loadPage(backup.image);
    if (epoch !== loadEpoch) return;
  }
  let nextRig: Rig | null = null;
  const controller = new AbortController();
  rigLoad = controller;
  try {
    const runtime = await import("./rig-runtime");
    if (controller.signal.aborted) return;
    nextRig = await runtime.loadRig(target.id, controller.signal);
  } catch (error) {
    if (controller.signal.aborted) return;
    console.warn("骨骼加载失败，使用对应状态的静帧", error);
  }
  if (epoch !== loadEpoch) {
    nextRig?.dispose();
    return;
  }
  rigLoad = undefined;
  const changing = visible && changeClip?.image && atlases.has(changeClip.image);
  // Keep the outgoing rig for a possible reversal of the recorded change.
  if (!changing) transition.reset();
  clearFrames();
  loadedForm = id;
  loadingForm = null;
  poseReady = false;
  form = target;
  if (previous && changeClip && changing) {
    if (rig) rig.canvas.hidden = true;
    costumeChange = {
      from: previous,
      fromRig: rig,
      key: changeKey,
      clip: changeClip,
      playback: new CostumePlayback(performance.now(), changeClip.frames, changeClip.fps),
    };
  } else rig?.dispose();
  rig = nextRig;
  if (rig) {
    rig.canvas.hidden = !!costumeChange;
    if (sprite) sprite.visible = false;
    const ds = stageNode.querySelector<HTMLElement>(".dom-sprite");
    if (ds) ds.style.display = "none";
    stageNode.appendChild(rig.canvas);
  }
  characterReady = true;
  draw();
  renderPixi();
  wakeDOM();
  submitReceipt();
}
function visualReady() {
  return (
    loadedForm === current.formId &&
    visualTarget.state === displayedState() &&
    poseReady &&
    !costumeChange &&
    !transition.active
  );
}
function submitReceipt() {
  if (
    !isTauri() ||
    !visible ||
    !characterReady ||
    !visualReady() ||
    receiptScheduled ||
    manualPreviewActive()
  )
    return;
  const receiptKey = () =>
    `${current.instanceId}:${current.revision}:${loadEpoch}:${animationPreview.revision}`;
  const key = receiptKey();
  if (key === acknowledged) return;
  receiptScheduled = true;
  requestAnimationFrame(() => {
    if (manualPreviewActive() || key !== receiptKey()) {
      receiptScheduled = false;
      submitReceipt();
      return;
    }
    draw();
    renderPixi();
    // A second frame callback follows submission of both canvas and DOM updates.
    requestAnimationFrame(() => {
      receiptScheduled = false;
      if (
        !visible ||
        !characterReady ||
        !visualReady() ||
        manualPreviewActive() ||
        key !== receiptKey()
      ) {
        submitReceipt();
        return;
      }
      acknowledged = key;
      hostNode.dataset.renderedRevision = String(current.revision);
      void invoke<boolean>("report_rendered", {
        instanceId: current.instanceId,
        revision: current.revision,
      })
        .then((accepted) => {
          if (!accepted && key === receiptKey() && visible && !manualPreviewActive()) {
            return refreshProjection();
          }
        })
        .catch(() => {});
    });
  });
}
const hostNode = host;
let banter: BanterProjection | undefined;
let submittedBanter: BanterProjection | undefined;
function updateBubble() {
  const p = current;
  const summary =
    banter?.instanceId === p.instanceId &&
    !p.bubbleKey &&
    !manualPreviewActive() &&
    (banter.kind === "completion" ||
      (banter.kind === "idle" && p.state === "idle") ||
      (banter.kind === "progress" &&
        banter.agent === p.dominantAgent &&
        banter.sessionLabel === p.sessionLabel &&
        p.certainty !== "unknown" &&
        (p.state === "working" || p.state === "thinking")))
      ? banter.text
      : null;
  const status =
    p.bubbleKey === "uncertain" ? "暂时没有新消息" : p.bubbleKey ? STATE_LABELS[p.state] : "";
  const hint = guideLine()?.text;
  const text = status || summary || hint || "";
  bubbleNode.textContent = text;
  bubbleNode.dataset.kind = status ? "status" : summary ? "banter" : hint ? "guide" : "";
  bubbleNode.classList.toggle("shown", Boolean(text));
  const shown = banter;
  if (!shown || status || !summary || !visible || !isTauri() || shown === submittedBanter) return;
  submittedBanter = shown;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (banter !== shown || !visible || bubbleNode.dataset.kind !== "banter") {
        if (submittedBanter === shown) submittedBanter = undefined;
        return;
      }
      void invoke("report_banter_rendered", {
        instanceId: shown.instanceId,
        revision: shown.revision,
      }).catch(() => {});
    });
  });
}
function apply(p: Projection, immediate = false) {
  current = p;
  if (immediate) {
    if (costumeChange) finishCostume();
    transition.reset();
    rig?.reset();
  }
  Object.assign(hostNode.dataset, {
    state: p.state,
    displayState: displayedState(),
    animationMode: manualPreviewActive() ? "manual" : "real",
    previewRevision: String(animationPreview.revision),
    agent: p.dominantAgent ?? "",
    form: p.formId,
    certainty: p.certainty,
    pending: String(p.pendingCount),
    revision: String(p.revision),
    instance: p.instanceId,
    renderer,
  });
  labelNode.textContent = manualPreviewActive()
    ? "手动预览"
    : p.dominantAgent === "claude-code"
      ? "CLAUDE"
      : p.dominantAgent === "codex"
        ? "CODEX"
        : isTauri()
          ? "代码娘"
          : "界面预览";
  updateBubble();
  if (app) app.ticker.maxFPS = displayFPS();
  refreshVisualTarget(performance.now(), immediate);
  syncCharacter(immediate);
  draw();
  renderPixi();
  submitReceipt();
  wakeDOM();
}
async function refreshProjection(repaint = false, immediate = false) {
  const latest = await invoke<Projection>("get_projection");
  if (projectionStore.accept(latest)) apply(latest, immediate);
  else if (repaint) apply(current, immediate);
}
function applyAnimationPreview(next: AnimationPreview) {
  const wasManual = manualPreviewActive();
  animationPreview = next;
  touchUntil = 0;
  apply(current, !!rig && wasManual && !manualPreviewActive());
}
function reportFrame(
  index: number,
  frames: number,
  fps: number,
  state: string,
  segment: string,
  phase: string,
) {
  if (import.meta.env.VITE_E2E === "1") {
    // Synchronous evidence cannot coalesce multiple draws like a MutationObserver.
    // Both the fields and event are removed from production builds.
    Object.assign(hostNode.dataset, {
      frameSampledAtMs: String(elapsed),
      frameFps: String(fps),
    });
    window.dispatchEvent(
      new CustomEvent("code-musume:e2e-frame", {
        detail: {
          frame: index,
          frames,
          fps,
          atMs: elapsed,
          state,
          segment,
          phase,
          ready: visualReady(),
        },
      }),
    );
  }
}
function scheduleCostume() {
  if (!transition.active && !switchScheduled) {
    const target = visualTarget.formId;
    switchScheduled = true;
    requestAnimationFrame(() => {
      switchScheduled = false;
      if (
        visible &&
        characterReady &&
        !loadingForm &&
        target === visualTarget.formId &&
        formPending() &&
        costumeClip()
      ) {
        characterLoad = loadForm(visualTarget.formId, true);
      }
    });
  }
}
function finishCostume(returning = false) {
  if (!costumeChange) return;
  if (returning) {
    rig?.dispose();
    rig = costumeChange.fromRig;
  } else costumeChange.fromRig?.dispose();
  costumeChange = null;
  rig?.reset();
}
function draw() {
  if (!visible) return;
  // Event-driven draws use the event's own time. A long sleeping-frame interval
  // must not be charged to the first frame of a newly requested animation.
  elapsed = performance.now();
  if (refreshVisualTarget(elapsed)) syncCharacter(false);
  const state = visualTarget.state;
  renderFrames++;
  const renderNow = performance.now();
  if (renderNow - renderSince >= 2000) {
    if (isTauri())
      void invoke("report_render_stats", {
        fps: (renderFrames * 1000) / (renderNow - renderSince),
      }).catch(() => {});
    renderFrames = 0;
    renderSince = renderNow;
  }
  const jump =
    !manualPreviewActive() && elapsed < touchUntil && state === "idle"
      ? Math.sin(((touchUntil - elapsed) / 850) * Math.PI) * 15
      : 0;
  if (!form || !characterReady) return;
  const returning = costumeChange?.from.id === visualTarget.formId;
  const changeSample = costumeChange?.playback.sample(elapsed, returning);
  if (costumeChange && changeSample?.done) {
    if (returning) {
      form = costumeChange.from;
      loadedForm = visualTarget.formId;
    }
    finishCostume(returning);
    syncCharacter(false);
    if (!characterReady) return;
  }
  const preparingCostume = !costumeChange && formPending() && !!costumeClip();
  if (rig && !costumeChange) {
    try {
      rig.canvas.hidden = false;
      rig.canvas.style.top = `${5 - jump}px`;
      const sample = rig.paint(preparingCostume ? "idle" : state, elapsed, manualPreviewActive());
      const atNeutral = preparingCostume && sample.ready;
      transition.bridgeRig(rig.canvas, form, elapsed, atNeutral);
      rig.canvas.style.visibility = transition.active ? "hidden" : "visible";
      if (sprite) sprite.visible = false;
      const ds = stageNode.querySelector<HTMLElement>(".dom-sprite");
      if (ds) ds.style.display = "none";
      if (atNeutral) scheduleCostume();
      poseReady = sample.ready;
      Object.assign(hostNode.dataset, {
        clip: state,
        frame: String(sample.frame),
        frameCount: String(sample.frames),
        spriteColumn: "",
        spriteRow: "",
        animationRunning: String(sample.running),
        segment: sample.state,
        animationPhase: sample.phase,
        visualState: sample.state,
        visualForm: form.id,
        visualReady: String(visualReady()),
        blending: String(!sample.ready || transition.active),
        atlas: "base.rig",
      });
      reportFrame(sample.frame, sample.frames, 60, state, sample.state, sample.phase);
      if (app) app.ticker.maxFPS = displayFPS();
      submitReceipt();
      return;
    } catch (error) {
      console.warn("骨骼绘制失败，使用对应状态的静帧", error);
      rig.dispose();
      rig = null;
      transition.reset();
    }
  }
  const paintedForm =
    costumeChange?.from ??
    (atlases.has(form.image)
      ? form
      : builtinManifest.forms.find((item) => atlases.has(item.image)));
  if (!paintedForm) return;
  const segment = costumeChange?.key ?? (preparingCostume ? "idle" : state);
  const clip = costumeChange?.clip ?? paintedForm.clips[segment];
  if (!clip) return;
  const index = costumeChange && changeSample ? changeSample.index : 0;
  const imageName = clip.image ?? paintedForm.image;
  const atlas = atlases.get(imageName);
  if (!atlas) return;
  transition.paint(
    atlas.image,
    paintedForm,
    clip,
    index,
    `${imageName}:${segment}`,
    elapsed,
    costumeChange || preparingCostume ? 80 : 180,
  );
  poseReady = !costumeChange && paintedForm.id === form.id;
  const position = spriteFramePosition(paintedForm.columns, clip, index);
  const phase = costumeChange ? "costume" : "still";
  Object.assign(hostNode.dataset, {
    clip: state,
    frame: String(index),
    frameCount: String(clip.frames),
    spriteColumn: String(position.column),
    spriteRow: String(position.row),
    animationRunning: String(clip.frames > 1),
    segment,
    animationPhase: phase,
    visualState: state,
    visualForm: paintedForm.id,
    visualReady: String(visualReady()),
    blending: String(transition.active),
    atlas: imageName,
  });
  if (renderer === "dom") {
    const el = stageNode.querySelector<HTMLElement>(".dom-sprite");
    const key = `${imageName}:${position.row}:${position.column}`;
    if (el) {
      el.style.display = "block";
      el.style.visibility = transition.active ? "hidden" : "visible";
    }
    if (el && domFrame !== key) {
      domFrame = key;
      el.style.backgroundImage = `url("${atlas.url}")`;
      const scale = 144 / paintedForm.cellWidth;
      el.style.width = "144px";
      el.style.height = `${paintedForm.cellHeight * scale}px`;
      el.style.backgroundSize = `${paintedForm.cellWidth * paintedForm.columns * scale}px auto`;
      el.style.backgroundPosition = `${-position.column * 144}px ${-position.row * paintedForm.cellHeight * scale}px`;
    }
  } else if (sprite && atlas.texture) {
    const key = `${imageName}:${clip.row}:${clip.column}:${clip.frames}`;
    if (frameKey !== key) {
      clearFrames();
      frameKey = key;
      for (let i = 0; i < clip.frames; i++) {
        const position = spriteFramePosition(paintedForm.columns, clip, i);
        frames.push(
          new Texture({
            source: atlas.texture.source,
            frame: new Rectangle(
              position.column * paintedForm.cellWidth,
              position.row * paintedForm.cellHeight,
              paintedForm.cellWidth,
              paintedForm.cellHeight,
            ),
          }),
        );
      }
    }
    const frame = frames[index];
    if (frame) {
      sprite.visible = !transition.active;
      sprite.texture = frame;
      sprite.width = 144;
      sprite.height = (144 * paintedForm.cellHeight) / paintedForm.cellWidth;
    }
  }
  costumeChange?.playback.markPresented(index);
  if (preparingCostume) scheduleCostume();
  reportFrame(index, clip.frames, clip.fps, state, segment, phase);
  if (app) app.ticker.maxFPS = displayFPS();
  submitReceipt();
}
async function main() {
  let stopGuide: (() => void) | undefined;
  let stopped = false,
    domTimer: ReturnType<typeof setTimeout> | undefined;
  const domTick = () => {
    if (stopped) return;
    if (visible) draw();
    domTimer = setTimeout(domTick, 1000 / displayFPS());
  };
  wakeDOM = () => {
    if (stopped || renderer !== "dom") return;
    clearTimeout(domTimer);
    domTimer = setTimeout(domTick, 0);
  };
  await initPixi().catch(switchToDomRenderer);
  const stopAnimationPreview = await watchAnimationPreview(applyAnimationPreview);
  const stop = await watchProjection(apply, projectionStore);
  const stopBanter = await watchBanter((snapshot) => {
    banter = snapshot;
    updateBubble();
  }).catch(() => () => {});
  if (characterLoad) await characterLoad;
  else await loadForm(visualTarget.formId);
  apply(current);
  if (isTauri()) {
    await listen<boolean>("pet-visibility", async (e) => {
      const wasVisible = visible;
      visible = e.payload;
      renderFrames = 0;
      renderSince = performance.now();
      if (visible) {
        await refreshProjection(true, !wasVisible);
        app?.start();
      } else app?.stop();
    });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    await invoke("pet_ready");
    stopGuide = await watchGuide("ready", (next) => {
      guide = next;
      apply(current);
    }).catch(() => undefined);
  }
  window.addEventListener(
    "pagehide",
    () => {
      stopped = true;
      loadEpoch++;
      rigLoad?.abort();
      costumeChange?.fromRig?.dispose();
      rig?.dispose();
      clearTimeout(domTimer);
      wakeDOM = () => {};
      stop();
      stopAnimationPreview();
      stopBanter();
      stopGuide?.();
      app?.destroy(true);
      for (const atlas of atlases.values()) atlas.texture?.destroy(true);
    },
    { once: true },
  );
}
void main().catch((error: unknown) => {
  bubbleNode.textContent = "暂时无法连接，打开设置检查";
  bubbleNode.classList.add("shown");
  console.error("pet initialization failed", error);
});
