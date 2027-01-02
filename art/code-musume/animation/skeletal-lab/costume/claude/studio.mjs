import { idleClocks, triggerTime } from "./entry.mjs";
import { hold, label, nextTake, order, rate, routes, timeAt } from "./routes.mjs";
import { createStage } from "./stage.mjs";

const $ = (id) => document.getElementById(id);
async function load() {
  const payload = $("payload");
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(payload.textContent)
    : Uint8Array.from(atob(payload.textContent), (c) => c.charCodeAt(0));
  payload.remove();
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const { data, clips, originals, orders, timings } = await new Response(stream).json();
  const seen = {};
  const [actor] = await Promise.all([
    window.RigPlayer.loadCharacter(data),
    ...Object.entries(originals).map(async ([key, src]) => {
      const img = new Image();
      seen[key] = img;
      img.src = src;
      await img.decode();
    }),
  ]);
  const buffer = Object.assign(document.createElement("canvas"), { width: 576, height: 624 });
  const view = window.poseView(buffer);
  const clocks = idleClocks(data, timings);
  const stage = createStage(
    actor,
    orders,
    624,
    (_, camera) => {
      view.draw(actor, camera);
      return buffer;
    },
    clocks,
  );
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) view.dispose();
  });
  function original(g, x, y, w, h, id, time) {
    const { image, column, row, columns, cellWidth, cellHeight } = clips[id];
    const f = row * columns + column + clipFrame(clips[id], time);
    g.drawImage(
      seen[image],
      (f % columns) * cellWidth,
      Math.floor(f / columns) * cellHeight,
      cellWidth,
      cellHeight,
      x,
      y,
      w,
      h,
    );
  }
  function paint(id, time, fx = true, idleTime = 0) {
    return stage.paint(id, Math.min(clips[id].seconds, time), fx, idleTime);
  }
  const idlePhase = (id, seconds) => clocks[routes[id].from].rigTime(seconds);
  const clipFrame = (clip, t) => Math.min(clip.frames - 1, Math.floor(t * clip.fps + 1e-6));
  // Resolve the first texture uploads, masks and effect paths before the
  // clock starts. Nothing is kept for playback. In particular, advancing
  // a gesture must never wait for the other dress to reach the GPU.
  async function prepareStage() {
    $("status").textContent = "正在准备袖口、裙摆和换装光效…";
    const buffer = Object.assign(document.createElement("canvas"), { width: 576, height: 624 });
    const g = buffer.getContext("2d");
    for (const [id, frames] of [
      ["blossom", [0, 33, 48, 57, 70]],
      ["cascade", [0, 40]],
      ["unfold", [43, 47]],
      ["unwind", [32, 48, 51, 58]],
    ]) {
      for (const frame of frames) {
        const t = frame / clips[id].fps;
        original(g, 0, 0, 576, 624, id, t);
        g.drawImage(paint(id, t), 0, 0);
      }
      const phase = idlePhase(id, triggerTime(id, "closing"));
      g.drawImage(paint(id, 0, true, phase), 0, 0);
      g.drawImage(paint(id, 0.1, true, phase), 0, 0);
      if (!document.hidden) await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    // Await a completed composite, not just submission of its draw calls.
    await new Promise((resolve) => buffer.toBlob(resolve));
  }
  await prepareStage();
  const areas = {
    full: [0, 0, 576, 624],
    actual: [0, 0, 576, 624],
    face: [75, 7, 426, 352],
    hands: [48, 168, 480, 251],
    skirt: [37, 285, 502, 330],
    feet: [122, 401, 332, 221],
  };
  const state = {
    id: order[0],
    frame: 0,
    first: 0,
    start: 0,
    phase: 0,
    pending: null,
    playing: false,
  };
  const clip = () => clips[state.id];
  const buttons = new Map();
  const holdTime = hold / rate;
  let cues = [],
    clock = 0,
    updated = null,
    handle;
  const format = (n, end) => `${String(n).padStart(3, "0")} / ${end}`;
  // Some drivers point-sample a single 4:1 draw, which makes hair and
  // embroidery crawl. Two successive bilinear reductions keep those lines.
  const half = Object.assign(document.createElement("canvas"), {
    width: 288,
    height: 312,
  }).getContext("2d");
  function panel(canvas, draw) {
    const view = $("view").value;
    const [x, y, w, h] = areas[view];
    // In the actual-size mode do the reduction before handing it to CSS.
    const dpr = window.devicePixelRatio || 1;
    const size = view === "actual" ? 144 : Math.min(576, canvas.parentElement.clientWidth);
    const s = view === "actual" || view === "full" ? Math.min(1, (size * dpr) / 576) : 576 / w;
    const width = Math.round(w * s),
      height = Math.round(h * s);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const g = canvas.getContext("2d");
    g.clearRect(0, 0, width, height);
    g.imageSmoothingQuality = "high";
    draw(g, -x * s, -y * s, 576 * s, 624 * s);
  }
  function refresh() {
    const { frame, id } = state,
      t = timeAt(clip(), frame);
    const actual = $("view").value === "actual";
    $("stage").classList.toggle("actual", actual);
    $("stage").classList.toggle("solo", !$("compare").checked);
    const idle = frame < 0;
    const image = paint(id, t, $("fx").checked, state.phase);
    const rig = (g, ...args) => {
      if (g.canvas.width < 288) {
        half.clearRect(0, 0, 288, 312);
        half.drawImage(image, 0, 0, 288, 312);
        g.imageSmoothingQuality = "low";
        g.drawImage(half.canvas, ...args);
      } else g.drawImage(image, ...args);
    };
    if ($("compare").checked)
      panel($("before"), idle ? rig : (g, ...args) => original(g, ...args, id, t));
    panel($("after"), rig);
    $("trigger").hidden = !idle;
    $("reference").textContent = idle ? "共同待机" : "原版";
    $("referenceRate").textContent = idle ? " · 60 fps" : " · 24 fps";
    $("effects").textContent = $("fx").checked ? " · 60 fps" : " · 60 fps · 光效关闭";
    $("range").value = frame;
    $("range").style.setProperty(
      "--at",
      `${((frame - state.first) / (clip().last - state.first)) * 100}%`,
    );
    $("now").textContent = t.toFixed(3);
    $("sourceFrame").textContent = idle ? "待机" : format(clipFrame(clip(), t), clip().frames - 1);
    $("newFrame").textContent = idle ? `触发前 ${-frame} 帧` : format(frame, clip().last);
    const current = cues.findLast((c) => c.index <= frame);
    $("beat").textContent = current.title;
    for (const cue of cues) cue.node.setAttribute("aria-current", String(cue === current));
  }
  function queue(id) {
    state.pending = id;
    for (const [key, b] of buttons) b.classList.toggle("next", key === id);
    $("queue").textContent = id
      ? `收势后衔接至 ${label(id)}`
      : state.playing
        ? "播放中可切换方向，当前动作会先收势。"
        : "选择换装方向或动作节点，画面按播放时间对齐。";
  }
  function choose(id, start) {
    if (!clips[id]) throw Error(`Unknown change ${id}`);
    state.id = id;
    const entry = $("entry").value;
    state.start =
      start ?? (entry === "manual" ? clocks[routes[id].from].total : triggerTime(id, entry));
    state.phase = idlePhase(id, state.start);
    state.first = state.start > 0 ? -Math.ceil(state.start * rate) : 0;
    state.frame = state.first;
    clock = timeAt(clip(), state.frame);
    $("range").min = state.first;
    $("range").max = clip().last;
    $("end").textContent = clip().seconds.toFixed(3);
    for (const [key, b] of buttons) b.setAttribute("aria-pressed", String(key === id));
    const name = document.createElement("span");
    name.textContent = "动作节点";
    $("beats").replaceChildren(name);
    const marks = routes[id].beats.map(([f, title]) => [
      Math.ceil((rate * f) / clip().fps),
      state.first && f === 0 ? "换装首帧" : title,
    ]);
    if (state.first < -30) marks.unshift([-30, "触发前半秒"]);
    if (state.first < 0) marks.unshift([state.first, "待机"]);
    marks.push([clip().last, "待机姿势"]);
    cues = marks.map(([index, title]) => {
      const node = document.createElement("button");
      node.textContent = title;
      node.title = `${timeAt(clip(), index).toFixed(3)} s`;
      node.onclick = () => seek(index);
      $("beats").append(node);
      return { index, title, node };
    });
  }
  function pause() {
    cancelAnimationFrame(handle);
    state.playing = false;
    $("play").setAttribute("aria-pressed", "false");
    $("play").setAttribute("aria-label", "播放");
    queue(null);
  }
  function select(id) {
    pause();
    choose(id);
    refresh();
  }
  function seek(index) {
    pause();
    state.frame = Math.min(clip().last, Math.max(state.first, Math.round(index)));
    clock = timeAt(clip(), state.frame);
    refresh();
  }
  function request(id) {
    if (!state.playing) select(id);
    else queue(state.id === id || state.pending === id ? null : id);
  }
  // Consecutive requests replace the destination only. If it starts in
  // another dress, go through the shortest available connecting change.
  function advance() {
    const next = nextTake(state.id, state.pending, $("mode").value);
    if (!next) {
      pause();
      return false;
    }
    if (next === state.pending) queue(null);
    choose(next);
    return true;
  }
  function tick(stamp) {
    if (!state.playing) return;
    // Start on the first *presentable* frame. A cold GPU or resumed
    // process must not consume the whole opening gesture before it draws.
    const delta = updated === null ? 0 : Math.min(0.05, Math.max(0, (stamp - updated) / 1000));
    updated = stamp;
    clock += delta * Number($("speed").value);
    const before = state.frame;
    if (before < 0 && clock >= 0) clock = 0;
    const next =
      clock >= clip().seconds
        ? clip().last
        : Math.min(clip().last - 1, Math.floor(rate * clock + 0.01));
    if (next !== before) {
      state.frame = next;
      refresh();
    }
    if (next === clip().last && before !== next) clock = clip().seconds;
    if (clock >= clip().seconds + holdTime) {
      if (!advance()) return;
      refresh();
    }
    handle = requestAnimationFrame(tick);
  }
  function play() {
    if (state.playing) return;
    if (state.frame === clip().last) seek(state.first);
    state.playing = true;
    $("play").setAttribute("aria-pressed", "true");
    $("play").setAttribute("aria-label", "暂停");
    queue(null);
    updated = null;
    handle = requestAnimationFrame(tick);
  }
  for (const id of order) {
    const b = document.createElement("button");
    b.dataset.route = id;
    b.title = routes[id].title;
    const [from, to] = label(id).split(" → ");
    b.innerHTML =
      from +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M3 12h18m-7-7 7 7-7 7"/></svg>' +
      to;
    b.setAttribute("aria-label", label(id));
    b.onclick = () => request(id);
    buttons.set(id, b);
    $("routes").append(b);
  }
  for (const b of document.querySelectorAll("[data-color]")) {
    b.onclick = () => {
      for (const tile of document.querySelectorAll("[data-color]")) {
        tile.setAttribute("aria-pressed", String(tile === b));
        $("stage").classList.toggle(tile.dataset.color, tile === b);
      }
    };
  }
  $("play").onclick = () => (state.playing ? pause() : play());
  $("restart").onclick = () => seek(state.first);
  $("entry").onchange = () => {
    select(state.id);
    $("entry").blur();
    play();
  };
  $("trigger").onclick = () => {
    if (state.frame >= 0) return;
    const at = Math.max(0, state.start + state.frame / rate);
    const pending = state.pending;
    pause();
    $("entry").value = "manual";
    choose(state.id, at);
    seek(0);
    play();
    if (pending) queue(pending);
  };
  $("prev").onclick = () => seek(state.frame - 1);
  $("next").onclick = () => seek(state.frame + 1);
  $("range").oninput = (e) => seek(Number(e.target.value));
  for (const field of ["fx", "compare", "view"]) $(field).onchange = refresh;
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === "SELECT") return;
    if (e.code === "Space") {
      if (e.target.type === "checkbox") return;
      e.preventDefault();
      if (!e.repeat) $("play").click();
    } else if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      seek(
        {
          ArrowLeft: state.frame - 1,
          ArrowRight: state.frame + 1,
          Home: state.first,
          End: clip().last,
        }[e.key],
      );
    }
  });
  window.addEventListener("resize", () => {
    if (!state.playing) refresh();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  });
  select(order[0]);
  $("status").hidden = true;
  window.studio = {
    clips,
    paint,
    original,
    idlePhase,
    triggerTime,
    select,
    play,
    pause,
    seek,
    request,
    state,
  };
  if (!new URLSearchParams(location.search).has("still")) play();
}
load().catch((e) => {
  $("status").textContent = `预览加载失败，${e}`;
  console.error(e.stack);
});
