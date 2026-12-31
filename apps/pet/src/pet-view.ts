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
  type Costume,
} from "./builtin-character";
import { spriteFramePosition } from "./sprite-layout";
import { closeSheet, decodeSheet, type Sheet } from "./sprite-sheet";
import { SpriteTransition } from "./sprite-transition";
import { CostumePlayback, WaitingPresentation } from "./waiting-presentation";
import "./pet.css";
import "virtual:desktop-test";

let current = preview;
const projectionStore = new ProjectionStore();
const lifetime = new AbortController();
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
    form?.id !== current.formId ||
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
const atlases = new Map<string, { image: Sheet; texture: Texture | null; url: string }>();
type CostumeStage = Awaited<ReturnType<typeof import("./rig-runtime").loadCostume>>;
type PendingForm = {
  target: CharacterForm;
  controller: AbortController;
  change: Costume | null;
  stage: CostumeStage | null;
  changeReady: boolean;
  ready: boolean;
  rig: Rig | null;
};
let pendingForm: PendingForm | null = null;
let switchScheduled = false;
let costumeChange:
  | (Costume & {
      stage: CostumeStage | null;
      playback: CostumePlayback;
    })
  | null = null;
let characterLoad: Promise<void> | null = null;
type Rig = Awaited<ReturnType<typeof import("./rig-runtime").loadRig>>;
let rig: Rig | null = null;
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
  if (renderer === "dom" || lifetime.signal.aborted) return;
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
  if (!visible) return;
  try {
    app?.render();
  } catch (error) {
    switchToDomRenderer(error);
  }
}
async function initPixi() {
  const instance = new Application();
  await instance.init({
    autoStart: false,
    preference: ["webgl"],
    backgroundAlpha: 0,
    width: 160,
    height: 166,
    antialias: true,
    resolution: Math.min(devicePixelRatio || 1, 2),
    autoDensity: true,
  });
  if (lifetime.signal.aborted) {
    instance.destroy(true);
    return;
  }
  app = instance;
  app.canvas.classList.add("pixi-pet");
  app.canvas.addEventListener("webglcontextlost", switchToDomRenderer, { once: true });
  // Compile the sprite program offscreen, before a recorded change is timed.
  sprite = new Sprite(Texture.WHITE);
  sprite.position.set(-2, -2);
  app.stage.addChild(sprite);
  app.render();
  sprite.visible = false;
  stageNode.appendChild(app.canvas);
  sprite.anchor.set(0.5);
  sprite.position.set(80, 83);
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
  // Once a change is visible, draw() owns the handoff. Returning to its
  // source reverses the played frames. A third outfit waits for the endpoint.
  if (!visible || (costumeChange && !immediate)) return;
  const target = builtinForm(visualTarget.formId);
  if (pendingForm?.target === target) {
    if (immediate) {
      // Returning from preview can use the work already done on this target.
      stopCostume();
      pendingForm.change = null;
      if (pendingForm.ready) activateForm(pendingForm);
    }
    return;
  }
  cancelPreparation();
  if (form === target) return;
  const key = `form-to-${target.id}`;
  const job: PendingForm = {
    target,
    controller: new AbortController(),
    change: immediate ? null : (form?.changes[key] ?? null),
    stage: null,
    changeReady: false,
    ready: false,
    rig: null,
  };
  pendingForm = job;
  characterLoad = prepareForm(job);
}
function stopCostume() {
  if (costumeChange?.stage) {
    costumeChange.stage.canvas.remove();
    transition.reset();
  }
  costumeChange = null;
  if (rig) rig.canvas.hidden = false;
}
function cancelPreparation() {
  if (!pendingForm) return;
  stopCostume();
  pendingForm.controller.abort();
  pendingForm.rig?.dispose();
  pendingForm = null;
}
function cachePage(key: string, image: Sheet, url: string) {
  if (lifetime.signal.aborted) {
    closeSheet(image);
    return;
  }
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
  const load = decodeSheet(url, renderer === "pixi" ? "premultiply" : "dom", lifetime.signal)
    .then((image) => cachePage(name, image, url))
    .catch((error) => {
      if (!lifetime.signal.aborted) console.warn(`无法加载内置图集 ${name}`, error);
    })
    .finally(() => pendingPages.delete(name));
  pendingPages.set(name, load);
  return load;
}

async function prepareForm(job: PendingForm) {
  const { target, change, controller } = job;
  const { signal } = controller;
  const pages = async () => {
    if (change?.recording) {
      const { image } = change.recording;
      await loadPage(image);
      if (signal.aborted) return;
      const texture = atlases.get(image)?.texture;
      if (texture && app) {
        try {
          app.renderer.texture.initSource(texture.source);
        } catch (error) {
          switchToDomRenderer(error);
        }
      }
      job.changeReady = true;
    }
    await loadPage(target.image);
    if (signal.aborted || atlases.has(target.image)) return;
    const backup = builtinForm(target.id === "default" ? "base-rig" : "default");
    await loadPage(backup.image);
  };
  const prepareRig = async () => {
    try {
      const runtime = await import("./rig-runtime");
      if (signal.aborted) return;
      const next = await runtime.loadRig(
        target.id,
        signal,
        change ? () => visualTarget.state : undefined,
      );
      if (signal.aborted) next.dispose();
      else job.rig = next;
    } catch (error) {
      if (!signal.aborted) console.warn("骨骼加载失败，使用对应状态的静帧", error);
    }
  };
  await Promise.all([pages(), prepareRig()]);
  if (pendingForm !== job) return;
  if (job.change && !job.change.recording) {
    // Both views must be ready before the first sample. An interrupted
    // preparation leaves the live player and its shared textures alone.
    if (rig && job.rig) {
      try {
        const runtime = await import("./rig-runtime");
        job.stage = await runtime.loadCostume(rig, job.rig, signal);
      } catch (error) {
        if (!signal.aborted) console.warn("换装准备失败，直接切换到目标形态", error);
      }
    }
    if (pendingForm !== job) return;
    if (!job.stage) job.change = null;
    job.changeReady = true;
  }
  job.ready = true;
  if (!job.change) activateForm(job);
  draw();
  renderPixi();
  wakeDOM();
  submitReceipt();
}

function activateForm(job: PendingForm) {
  if (!costumeChange) transition.reset();
  stopCostume();
  clearFrames();
  rig?.dispose();
  form = job.target;
  rig = job.rig;
  pendingForm = null;
  loadEpoch++;
  poseReady = false;
  if (rig) {
    if (sprite) sprite.visible = false;
    const ds = stageNode.querySelector<HTMLElement>(".dom-sprite");
    if (ds) ds.style.display = "none";
    stageNode.appendChild(rig.canvas);
  }
}
function visualReady() {
  return (
    form?.id === current.formId &&
    !pendingForm &&
    visualTarget.state === displayedState() &&
    poseReady &&
    !costumeChange &&
    !transition.active
  );
}
function submitReceipt() {
  if (!isTauri() || !visible || !visualReady() || receiptScheduled || manualPreviewActive()) return;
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
      if (!visible || !visualReady() || manualPreviewActive() || key !== receiptKey()) {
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
  if (lifetime.signal.aborted) return;
  current = p;
  if (immediate) {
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
  apply(current, wasManual && !manualPreviewActive());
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
  const job = pendingForm;
  if (!job?.changeReady || !job.change || switchScheduled || transition.active) return;
  const change = job.change;
  switchScheduled = true;
  requestAnimationFrame(() => {
    switchScheduled = false;
    if (
      !visible ||
      job !== pendingForm ||
      job.change !== change ||
      costumeChange ||
      job.target.id !== visualTarget.formId
    )
      return;
    if (job.stage || (change.recording && atlases.has(change.recording.image))) {
      if (rig) rig.canvas.hidden = true;
      if (job.stage) stageNode.appendChild(job.stage.canvas);
      costumeChange = {
        ...change,
        stage: job.stage,
        playback: new CostumePlayback(performance.now(), change.frames, change.fps),
      };
    } else if (job.ready) {
      // A missing recording must not disable the destination rig.
      activateForm(job);
    } else return;
    draw();
    renderPixi();
    wakeDOM();
  });
}
function finishCostume(job: PendingForm, returning: boolean) {
  if (returning) {
    cancelPreparation();
    if (job.stage) rig?.resume(elapsed);
    else rig?.reset();
  } else activateForm(job);
  syncCharacter(false);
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
  if (!form) return;
  const returning = !!costumeChange && form.id === visualTarget.formId;
  const changeSample = costumeChange?.playback.sample(elapsed, returning);
  if (changeSample?.done && pendingForm && (returning || pendingForm.ready)) {
    finishCostume(pendingForm, returning);
  }
  if (costumeChange?.stage && pendingForm && changeSample) {
    try {
      const { key, frames, fps, stage, playback } = costumeChange;
      const { index } = changeSample;
      stage.paint(index / fps);
      playback.markPresented(index);
      poseReady = false;
      Object.assign(hostNode.dataset, {
        clip: state,
        frame: String(index),
        frameCount: String(frames),
        spriteColumn: "",
        spriteRow: "",
        animationRunning: "true",
        segment: key,
        animationPhase: "costume",
        visualState: state,
        visualForm: form.id,
        visualReady: "false",
        blending: String(transition.active),
        atlas: "base.rig",
      });
      reportFrame(index, frames, fps, state, key, "costume");
      return;
    } catch (error) {
      console.warn("换装绘制失败，直接切换形态", error);
      finishCostume(pendingForm, returning);
    }
  }
  const preparingCostume = !costumeChange && !!pendingForm?.change;
  if (rig && !costumeChange) {
    try {
      rig.canvas.hidden = false;
      rig.canvas.style.top = `${5 - jump}px`;
      const sample = rig.paint(
        pendingForm ? "idle" : state,
        elapsed,
        !pendingForm && manualPreviewActive(),
      );
      const atNeutral = preparingCostume && sample.ready;
      transition.bridgeRig(
        rig.canvas,
        form,
        elapsed,
        atNeutral && !!pendingForm?.change?.recording,
      );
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
    costumeChange || atlases.has(form.image)
      ? form
      : builtinManifest.forms.find((item) => atlases.has(item.image));
  if (!paintedForm) return;
  const segment = costumeChange?.key ?? (pendingForm ? "idle" : state);
  const clip = costumeChange?.recording ?? paintedForm.clips[segment];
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
  const { signal } = lifetime;
  let domTimer: ReturnType<typeof setTimeout> | undefined;
  const domTick = () => {
    if (!visible) return;
    draw();
    domTimer = setTimeout(domTick, 1000 / displayFPS());
  };
  wakeDOM = () => {
    if (!visible || renderer !== "dom") return;
    clearTimeout(domTimer);
    domTimer = setTimeout(domTick, 0);
  };
  const track = (unlisten: () => void) => {
    if (signal.aborted) unlisten();
    else signal.addEventListener("abort", () => unlisten(), { once: true });
  };
  // Register before any async work. A window can be rebuilt while its first
  // rig or the native event subscriptions are still being prepared.
  window.addEventListener(
    "pagehide",
    () => {
      visible = false;
      lifetime.abort();
      cancelPreparation();
      rig?.dispose();
      rig = null;
      clearTimeout(domTimer);
      clearFrames();
      if (app?.renderer) app.destroy(true, { children: true });
      app = null;
      for (const atlas of atlases.values()) {
        atlas.texture?.destroy(true);
        closeSheet(atlas.image);
      }
      atlases.clear();
    },
    { once: true },
  );
  await initPixi().catch(switchToDomRenderer);
  if (signal.aborted) return;
  track(await watchAnimationPreview(applyAnimationPreview));
  if (signal.aborted) return;
  track(await watchProjection(apply, projectionStore));
  if (signal.aborted) return;
  track(
    await watchBanter((snapshot) => {
      banter = snapshot;
      updateBubble();
    }).catch(() => () => {}),
  );
  syncCharacter(false);
  while (!form && pendingForm && characterLoad) await characterLoad;
  if (signal.aborted) return;
  apply(current);
  if (isTauri()) {
    track(
      await listen<boolean>("pet-visibility", async (e) => {
        if (signal.aborted) return;
        const wasVisible = visible;
        visible = e.payload;
        renderFrames = 0;
        renderSince = performance.now();
        if (visible) {
          await refreshProjection(true, !wasVisible);
          if (visible) app?.start();
        } else {
          app?.stop();
          clearTimeout(domTimer);
          cancelPreparation();
          transition.reset();
        }
      }),
    );
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    if (signal.aborted) return;
    await invoke("pet_ready");
    if (signal.aborted) return;
    track(
      await watchGuide("ready", (next) => {
        guide = next;
        apply(current);
      }).catch(() => () => {}),
    );
  }
}
void main().catch((error: unknown) => {
  bubbleNode.textContent = "暂时无法连接，打开设置检查";
  bubbleNode.classList.add("shown");
  console.error("pet initialization failed", error);
});
