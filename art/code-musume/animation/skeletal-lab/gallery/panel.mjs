import { title } from "./player.mjs";

const areas = {
  full: [0, 0, 576, 624],
  actual: [0, 0, 576, 624],
  head: [82, 12, 412, 343],
  arms: [40, 162, 496, 258],
  hem: [16, 280, 544, 340],
  feet: [106, 403, 364, 221],
};
const sources = new Map();
export async function loadOriginal(item) {
  const wanted = new Set(item.parts.map((p) => p.file));
  for (const file of sources.keys()) if (!wanted.has(file)) sources.delete(file);
  for (const file of wanted) {
    if (sources.has(file)) continue;
    const img = new Image();
    img.src = document.getElementById(file).textContent;
    sources.set(file, img);
  }
  await Promise.all([...sources.values()].map((i) => i.decode()));
}

const half = Object.assign(document.createElement("canvas"), {
  width: 288,
  height: 312,
}).getContext("2d");
export function panel(item, label, select) {
  const node = document.createElement(select ? "button" : "div");
  node.className = "panel";
  if (select) {
    node.onclick = select;
    node.title = `放大对照 · ${title(item.key)}`;
  }
  node.innerHTML =
    '<span class="caption"><span></span><span class="description"><small></small>' +
    (select ? '<svg aria-hidden="true"><use href="#expand"/></svg>' : "") +
    "</span></span><canvas></canvas>";
  const heading = node.querySelector("span span"),
    info = node.querySelector("small");
  const canvas = node.querySelector("canvas"),
    g = canvas.getContext("2d");
  function draw(img, lens, rect) {
    const [x, y, w, h] = areas[lens];
    const [sx, sy, sw, sh] = rect ?? [0, 0, img.width, img.height];
    const actual = lens === "actual";
    const zoom = actual ? Math.min(1, (window.devicePixelRatio || 1) * 0.25) : 576 / w;
    const width = Math.round(w * zoom),
      height = Math.round(h * zoom);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    g.clearRect(0, 0, width, height);
    g.imageSmoothingQuality = "high";
    if (actual && width < 288 && !rect) {
      half.clearRect(0, 0, 288, 312);
      half.drawImage(img, 0, 0, 288, 312);
      g.drawImage(half.canvas, 0, 0, width, height);
    } else {
      g.drawImage(
        img,
        sx + (x * sw) / 576,
        sy + (y * sh) / 624,
        (w * sw) / 576,
        (h * sh) / 624,
        0,
        0,
        width,
        height,
      );
    }
  }
  return {
    node,
    item,
    rig(img, lens, t, lead = false) {
      heading.textContent = lead ? "共同待机" : label;
      info.textContent = `${(t < 0 ? "待机 " : "") + (t >= item.total ? Math.ceil(item.total * 60 - 1e-7) : Math.round(t * 60))} 帧`;
      draw(img, lens);
    },
    original(t, lens) {
      const p = item.parts.findLast((c) => c.start <= t + 1e-8);
      const index = Math.max(0, Math.min(p.frames - 1, Math.floor((t - p.start) * p.fps + 1e-6)));
      const k = p.row * p.columns + p.column + index;
      const w = p.cellWidth,
        h = p.cellHeight;
      heading.textContent = label;
      info.textContent = `${p.fps} fps · ${p.offset + index} 帧`;
      draw(sources.get(p.file), lens, [(k % p.columns) * w, Math.floor(k / p.columns) * h, w, h]);
    },
  };
}
