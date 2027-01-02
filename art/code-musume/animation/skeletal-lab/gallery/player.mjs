import { makePlayer, poseView, RigPlayer } from "virtual:rig-player";
import builtin from "../../../../../apps/pet/assets/builtin/musume.json";
import orange from "../../../../../apps/pet/assets/claude-original/musume.json";
import silk from "../../../../../apps/pet/assets/codex-original/musume.json";
import pink from "../../../../../apps/pet/assets/homewear-original/musume.json";
import { outfitData } from "../../../../../apps/pet/src/rig-template.ts";
import { closeSheet, decodeSheet } from "../../../../../apps/pet/src/sprite-sheet.ts";
import torso from "../base/art/torso.png?url";
import { fittingPlayer } from "../base/retarget.mjs";
import { installTorso } from "../base/torso.mjs";
import capes from "../claude/art/cape.png?url";
import linen from "../claude/art/sleeves.png?url";
import dressImage from "../claude/art/turnaround.png?url";
import { claudeCamera, dressClaude, installClaude } from "../claude/garment.mjs";
import { claudePerformance } from "../claude/performance.mjs";
import { claudeTimeline } from "../claude/timeline.mjs";
import armlets from "../codex/art/armlets.png?url";
import gown from "../codex/art/gown.png?url";
import limbs from "../codex/art/limbs.png?url";
import sleeves from "../codex/art/sleeves.png?url";
import veils from "../codex/art/veils.png?url";
import { fitGarment, installFitting } from "../codex/fitting.mjs";
import { codexPerformance } from "../codex/performance.mjs";
import { codexCamera, codexTimeline } from "../codex/timeline.mjs";
import { triggerTime } from "../costume/claude/entry.mjs";
import { prepare } from "../costume/claude/fitting.mjs";
import { outfits, readings, routes } from "../costume/claude/routes.mjs";
import { createStage as claudeStage } from "../costume/claude/stage.mjs";
import { prepareCostume, createStage as silkStage } from "../costume/stage.mjs";
import pajamas from "../homewear/art/pink.png?url";
import { dress, homewearCamera, installGarment } from "../homewear/garment.mjs";

const art = {
  torso,
  pink: pajamas,
  gown,
  armlets,
  limbs,
  sleeves,
  veils,
  dress: dressImage,
  linen,
  capes,
};
const forms = { default: pink.forms[0], claude: orange.forms[0], codex: silk.forms[0] };
export const names = { ...outfits, "base-rig": "基础服装" };
export const changes = {
  ...routes,
  intoCodex: {
    from: "default",
    to: "codex",
    beats: [
      [0, "起势"],
      [8.5, "摊掌"],
      [11, "星光"],
      [18, "领口"],
      [27.6, "垂袖"],
      [36, "落裙"],
      [43, "穿鞋"],
      [52.5, "亮相"],
      [57, "收势"],
    ],
  },
  intoHomewear: {
    from: "codex",
    to: "default",
    beats: [
      [0, "起势"],
      [6, "闭眼"],
      [10, "拢袖"],
      [19.56, "领口"],
      [27, "袖口"],
      [33, "鞋面"],
      [39, "收裙"],
      [49.56, "呼吸"],
      [55.5, "睁眼"],
      [58.5, "松手"],
    ],
  },
};
export const columns = ["blossom", "cascade", "intoCodex", "unwind", "unfold", "intoHomewear"];
export const reel = ["blossom", "cascade", "intoHomewear", "intoCodex", "unfold", "unwind"];

const costumeClips = readings(orange);
const silkClips = {};
for (const key of ["intoCodex", "intoHomewear"]) {
  const { from, to } = changes[key];
  silkClips[to] = builtin.forms.find((f) => f.id === from).clips[`form-to-${to}`];
}
const cameras = {
  default: homewearCamera,
  claude: claudeCamera,
  codex: codexCamera,
  "base-rig": (h) => ({ x: 0, y: 351, zoom: h / 800 }),
};
export const title = (key) =>
  changes[key] ? `${names[changes[key].from]} → ${names[changes[key].to]}` : names[key];
export const trigger = (key, mode) =>
  triggerTime({ intoCodex: "blossom", intoHomewear: "unfold" }[key] ?? key, mode);

function segment(folder, layout, clip, start = 0) {
  const { columns, cellWidth, cellHeight } = layout;
  return {
    ...clip,
    columns,
    cellWidth,
    cellHeight,
    start,
    offset: 0,
    file: `${folder}/${clip.image ?? layout.image}`,
  };
}
function reference(outfit, take) {
  const dir = { default: "homewear", codex: "codex", claude: "claude", "base-rig": "homewear" }[
    outfit
  ];
  const form = forms[outfit] ?? forms.default;
  const parts = [];
  let start = 0,
    offset = 0;
  for (const ending of ["-enter", "", "-exit"]) {
    const c = form.clips[take.id + ending];
    if (!c) continue;
    parts.push({ ...segment(`${dir}-original`, form, c, start), offset });
    offset += c.frames;
    // The pajama error pose is a single cell held for the authored duration.
    start += take.id === "error" && !ending && c.frames === 1 ? take.hold : c.frames / c.fps;
  }
  if (Math.abs(start - take.total) > 1e-5)
    throw Error(`Missing reference time for ${outfit} ${take.id}`);
  return parts;
}

function costume(key) {
  const { to, beats } = changes[key],
    clip = silkClips[to];
  const c = costumeClips[key];
  const parts = c
    ? [segment("claude-original", c, c)]
    : [segment("codex-original", forms.codex, silk.changes[to])];
  const total = c ? c.seconds : (clip.frames - 1) / clip.fps;
  return { key, total, parts, marks: beats.map(([n, label]) => [n / parts[0].fps, label]) };
}
function motion(outfit, take) {
  const marks = [[0, "起势"]];
  if (take.enter) marks.push([take.enter, "进入持续段"]);
  marks.push([take.poster, "代表姿势"]);
  if (take.exit) marks.push([take.enter + take.hold, "收势"]);
  return { key: outfit, id: take.id, total: take.total, marks, parts: reference(outfit, take) };
}

// One view and one copy of each decoded painting. Different fits have their
// own tracks and slots. Seek by time, never by the index in a different atlas.
export async function createPlayer(status) {
  const glCanvas = Object.assign(document.createElement("canvas"), { width: 576, height: 624 });
  const view = poseView(glCanvas);
  const signal = new AbortController().signal;
  const sheets = new Map();
  const copy = (fit) => outfitData(fit, signal, () => {});
  async function attach(data) {
    const actor = RigPlayer.createCharacter(data);
    await Promise.all(
      Object.entries(data.images).map(async ([id, url]) => {
        if (!sheets.has(url)) sheets.set(url, decodeSheet(url, "none"));
        actor.images.set(id, await sheets.get(url));
      }),
    );
    return actor;
  }
  function draw(actor, cam) {
    view.draw(actor, cam);
    return glCanvas;
  }
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    view.dispose();
    for (const sheet of sheets.values()) sheet.then(closeSheet, () => {});
  });
  const fits = {};
  for (const outfit of Object.keys(names)) {
    status.textContent = `正在准备${names[outfit]}…`;
    const data = await copy(outfit);
    let catalog = data.catalog;
    if (outfit !== "base-rig") installTorso(data, torso);
    if (outfit === "default") installGarment(data, pajamas);
    if (outfit === "claude") {
      catalog = claudeTimeline(data.catalog, forms.claude.clips);
      installClaude(data, art);
      claudePerformance(data, catalog);
    }
    if (outfit === "codex") {
      catalog = codexTimeline(data.catalog, forms.codex.clips, true);
      installFitting(data, art);
      codexPerformance(data, catalog);
    }
    const actor = await attach(data);
    if (outfit === "default") dress(actor);
    if (outfit === "claude") dressClaude(actor);
    if (outfit === "codex") fitGarment(actor, catalog);
    const control =
      catalog === data.catalog ? makePlayer(actor) : fittingPlayer(actor, catalog, makePlayer);
    const camera = cameras[outfit](glCanvas.height);
    fits[outfit] = {
      catalog,
      idle: data.skeleton.animations.find((take) => take.name === "idle"),
      time: catalog.find((s) => s.id === "idle").rigTime ?? ((t) => t),
      at(id, t) {
        control.seek(id, t);
        return draw(actor, camera);
      },
    };
  }
  status.textContent = "正在准备六段换装…";
  const clocks = Object.fromEntries(
    ["default", "codex", "claude"].map((id) => [id, fits[id].catalog.find((t) => t.id === "idle")]),
  );
  clocks.default = { ...clocks.default, rigTime: (t) => t, seconds: (t) => t };
  const rests = { codex: fits.codex.idle, claude: fits.claude.idle };
  async function stage(claude) {
    const data = await copy("codex");
    const layers = claude
      ? prepare(data, art, costumeClips, rests)
      : prepareCostume(data, art, silkClips, rests.codex);
    const actor = await attach(data);
    const render = (_, cam) => draw(actor, cam);
    return claude
      ? claudeStage(actor, layers, 624, render, clocks)
      : silkStage(actor, layers, 624, render);
  }
  const flower = await stage(true),
    silk = await stage(false);
  const transitions = Object.fromEntries(columns.map((key) => [key, costume(key)]));
  const states = fits.default.catalog.map(({ id, label }) => ({ id, label }));
  const actions = Object.fromEntries(
    Object.entries(fits).map(([key, fit]) => [
      key,
      Object.fromEntries(fit.catalog.map((s) => [s.id, motion(key, s)])),
    ]),
  );
  const at = (item, time, fx, start) => {
    const { key, id, total } = item;
    const t = Math.min(time, total);
    if (id) return fits[key].at(id, t);
    const { from, to } = changes[key];
    if (t < 0) return fits[from].at("idle", Math.max(0, start + t));
    const phase = fits[from].time(start);
    return costumeClips[key] ? flower.paint(key, t, fx, phase) : silk.paint(to, t, fx, phase);
  };
  return { at, transitions, states, actions, idleLength: clocks.default.total };
}
