// Registered default costume. Use the packed sprite cells, never a previous
// skeleton render. This function is shared by the offline viewer and proof.
async function pngPair(actor, data, form, sleeveWidth = 396) {
  const { cellWidth: W, cellHeight: H, columns: C, clips } = form;
  const canv = (width, height) =>
    Object.assign(document.createElement("canvas"), { width, height });
  const sheets = new Map();
  function atlas(src) {
    if (!sheets.has(src)) {
      const image = new Image();
      image.src = form.files[src];
      sheets.set(src, image);
    }
    return sheets.get(src);
  }
  const catalog = data.catalog.map((s) => {
    const frames = [];
    let t = 0;
    for (const ext of ["-enter", "", "-exit"]) {
      const name = s.id + ext,
        c = clips[name];
      if (!c) continue;
      const source = c.image || form.image;
      const img = atlas(source);
      for (let j = 0; j < c.frames; j++) {
        const cell = c.row * C + c.column + j;
        frames.push({
          t,
          j,
          name,
          source,
          img,
          cell,
          x: (cell % C) * W,
          y: Math.floor(cell / C) * H,
        });
        t += s.id === "error" && !ext ? s.hold : 1 / c.fps;
      }
    }
    if (Math.abs(t - s.total) > 1e-5) throw Error("Timing mismatch in " + s.id);
    return { ...s, frames };
  });
  await Promise.all([...sheets.values()].map((img) => img.decode()));
  for (const { frames } of catalog)
    for (const f of frames)
      if (f.img.width !== W * C || f.y + H > f.img.height) throw Error("Cell outside " + f.source);
  const pet = canv(960, 1100),
    view = poseView(pet);
  const find = (s, t) => s.frames.findLastIndex((f) => f.t <= t + 0.000001);
  let current = null;
  function draw(g, i, t, x, y, w, h, lens) {
    const s = catalog[i],
      frame = s.frames[find(s, t)];
    if (current !== i || t < actor.time - 1e-7) actor.play(s.id, { mix: 0, loop: false });
    current = i;
    actor.update(Math.max(0, t - actor.time));
    const [cx, cy, width, height] =
      lens === "sleeves"
        ? [0, 347, sleeveWidth, 337]
        : lens === "face"
          ? [0, 505, 284, 222]
          : lens === "head"
            ? [0, 482, 368, 424]
            : [0, 351, 488, 795];
    const scale = Math.min(w / width, h / height);
    const viewX = w / 2 - cx * scale,
      viewY = h / 2 + (cy - 516) * scale;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(
      frame.img,
      frame.x,
      frame.y,
      W,
      H,
      x + viewX - 96.5 * 3.82 * scale,
      y + viewY - 64.5 * 3.82 * scale,
      W * scale * 3.82,
      H * scale * 3.82,
    );
    g.restore();
    const zoom = Math.min(pet.width / (w / scale), pet.height / (h / scale));
    view.draw(actor, { x: cx, y: cy, zoom });
    const sw = (w * zoom) / scale,
      sh = (h * zoom) / scale;
    g.drawImage(pet, (pet.width - sw) / 2, (pet.height - sh) / 2, sw, sh, x + w, y, w, h);
    return frame;
  }
  return { catalog, draw, find };
}
module.exports = pngPair;
