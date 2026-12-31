import { createStage } from "./stage.mjs";

const $ = (id) => document.getElementById(id);
const markers = {
  codex: [
    [0, "起势"],
    [0.283, "摊掌"],
    [0.366, "星光"],
    [0.6, "领口"],
    [0.92, "垂袖"],
    [1.2, "落裙"],
    [1.433, "穿鞋"],
    [1.75, "亮相"],
    [1.9, "收势"],
  ],
  default: [
    [0, "起势"],
    [0.2, "闭眼"],
    [0.333, "拢袖"],
    [0.652, "领口"],
    [0.9, "袖口"],
    [1.1, "鞋面"],
    [1.3, "收裙"],
    [1.652, "呼吸"],
    [1.85, "睁眼"],
    [1.95, "松手"],
  ],
};
const areas = {
  full: [0, 0, 1],
  actual: [0, 0, 1],
  upper: [0, -0.12, 1.47],
  arms: [0, 0.115, 2.14],
  // The old train flares almost as wide as the atlas cell. Crop above
  // the shoulders only, leaving both horizontal edges in the viewer.
  lower: [0, 108 / 624, 1],
  feet: [0, 0.287, 2.47],
};
async function load() {
  const file = $("payload");
  const input = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(file.textContent)
    : Uint8Array.from(atob(file.textContent), (c) => c.charCodeAt(0));
  file.remove();
  const stream = new Blob([input]).stream().pipeThrough(new DecompressionStream("gzip"));
  const {
    data,
    source,
    clips,
    orders,
    timing: { rate, hold },
  } = await new Response(stream).json();
  const atlas = new Image();
  atlas.src = source;
  const [actor] = await Promise.all([window.RigPlayer.loadCharacter(data), atlas.decode()]);
  const buffer = document.createElement("canvas");
  buffer.width = $("after").width;
  buffer.height = $("after").height;
  const pose = window.poseView(buffer);
  const stage = createStage(actor, orders, buffer.height, (_, camera) => {
    pose.draw(actor, camera);
    return buffer;
  });
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) pose.dispose();
  });
  function original(context, dx, dy, width, height, id, t) {
    const clip = clips[id];
    const { columns, cellWidth: w, cellHeight: h } = clip;
    const frame =
      clip.column + clip.row * columns + Math.min(clip.frames - 1, Math.floor(t * clip.fps + 1e-6));
    context.drawImage(
      atlas,
      (frame % columns) * w,
      Math.floor(frame / columns) * h,
      w,
      h,
      dx,
      dy,
      width,
      height,
    );
  }
  function paint(id, t, fx = true) {
    return stage.paint(id, t, fx);
  }
  function panel(canvas, view, draw) {
    // Downsample in the drawing pass. CSS reduction of a 4x canvas can
    // drop fine strands, the cuff piping and the stitches of a shoe.
    const scale = view === "actual" ? Math.min(4, window.devicePixelRatio || 1) : 4;
    const width = Math.round(144 * scale),
      height = Math.round((view === "lower" ? 102 : 156) * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const g = canvas.getContext("2d");
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.imageSmoothingQuality = "high";
    // Leave room for the open palm when turning into the silk dress.
    const [x, y, zoom] = view === "arms" && target === "codex" ? [0, 0.086, 1.46] : areas[view];
    const w = canvas.width * zoom,
      h = view === "lower" ? 624 : canvas.height * zoom;
    draw(g, (canvas.width - w) / 2 - x * w, (canvas.height - h) / 2 - y * h, w, h);
  }
  let target = "codex",
    view = "full",
    clock = 0,
    playing = false,
    last = 0,
    start = target,
    pending;
  let raf;
  const duration = () => clips[target].seconds;
  function refresh() {
    const at = Math.min(duration(), clock);
    panel($("before"), view, (g, x, y, w, h) => original(g, x, y, w, h, target, at));
    const image = paint(target, at, $("fx").checked);
    panel($("after"), view, (g, x, y, w, h) => g.drawImage(image, x, y, w, h));
    $("beat").textContent =
      at >= duration()
        ? "回到待机"
        : markers[target].findLast(([t]) => at >= Math.round(t * rate) / rate)[1];
    $("time").value = Math.round(at * rate);
    $("info").textContent =
      at.toFixed(3) +
      " / " +
      duration().toFixed(3) +
      " s　·　" +
      $("time").value +
      " / " +
      $("time").max;
  }
  function queue(id) {
    pending = id;
    $("queue").textContent = !id
      ? ""
      : id === target
        ? "本段播完后停止"
        : `收势后换回${id === "codex" ? " Codex" : "睡衣"}`;
  }
  function select(id, continuing = false) {
    queue(null);
    target = id;
    clock = 0;
    if (!continuing) start = target;
    for (const b of document.querySelectorAll("[data-target]")) {
      const active = b.dataset.target === id;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    }
    $("time").max = Math.round(duration() * rate);
    $("markers").replaceChildren(
      ...markers[id].slice(1).map(([t, name]) => {
        const b = document.createElement("button");
        b.textContent = name;
        b.onclick = () => seek(Math.round(t * rate));
        return b;
      }),
    );
  }
  function pause() {
    cancelAnimationFrame(raf);
    playing = false;
    $("play").textContent = "播放";
  }
  function frame() {
    const now = performance.now();
    const dt = last ? Math.max(0, now - last) / 1000 : 0;
    last = now;
    const end = duration();
    clock += dt * Number($("speed").value);
    if (clock >= end + hold / rate) {
      if (pending) {
        if (pending === target) {
          clock = end;
          pause();
          queue(null);
        } else {
          start = target;
          select(pending, true);
        }
      } else if ($("both").checked && (target === start || $("loop").checked)) {
        select(target === "codex" ? "default" : "codex", true);
      } else {
        clock = end;
        pause();
      }
    }
    refresh();
    if (playing) raf = requestAnimationFrame(frame);
  }
  function play(restart = false) {
    pause();
    if (restart || clock >= duration()) {
      clock = 0;
      queue(null);
    }
    if (!clock) start = target;
    last = 0;
    playing = true;
    $("play").textContent = "暂停";
    raf = requestAnimationFrame(frame);
  }
  function seek(n) {
    pause();
    clock = Math.min(Math.max(0, n / rate), duration());
    refresh();
  }
  $("play").onclick = () => (playing ? pause() : play());
  $("restart").onclick = () => play(true);
  $("time").oninput = () => seek(+$("time").value);
  $("prev").onclick = () => seek(+$("time").value - 1);
  $("next").onclick = () => seek(+$("time").value + 1);
  $("fx").onchange = refresh;
  $("loop").onchange = () => {
    if ($("loop").checked) $("both").checked = true;
  };
  $("both").onchange = () => {
    if (!$("both").checked) $("loop").checked = false;
  };
  $("solo").onchange = () => $("pair").classList.toggle("solo", $("solo").checked);
  $("bg").onchange = () => document.documentElement.style.setProperty("--stage", $("bg").value);
  for (const b of document.querySelectorAll("[data-target]"))
    b.onclick = () => {
      if (playing) {
        queue(b.dataset.target);
        return;
      }
      select(b.dataset.target);
      refresh();
    };
  for (const b of document.querySelectorAll("[data-view]"))
    b.onclick = () => {
      view = b.dataset.view;
      for (const item of document.querySelectorAll("[data-view]"))
        item.classList.toggle("active", item === b);
      $("pair").classList.toggle("small", view === "actual");
      $("pair").classList.toggle("hem", view === "lower");
      refresh();
    };
  window.addEventListener("keydown", (e) => {
    if (
      e.target.tagName === "SELECT" ||
      (e.target.type === "checkbox" && e.code === "Space") ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return;
    const key = { Space: "play", ArrowLeft: "prev", ArrowRight: "next" }[e.code];
    if (!key) return;
    e.preventDefault();
    $(key).click();
  });
  document.addEventListener("visibilitychange", () => {
    last = 0;
  });
  select(target);
  refresh();
  $("status").textContent = "";
  window.studio = { clips, original, paint, select, seek };
}
load().catch((error) => {
  $("status").textContent = `打开预览失败，请使用支持 WebGL 2 的浏览器。${error.message}`;
  console.error(error);
});
