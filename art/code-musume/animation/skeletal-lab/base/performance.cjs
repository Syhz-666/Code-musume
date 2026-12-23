// Registered face measurements against every displayed homewear sprite.
// Read the rendered color buffer, not just the animation's keys.
module.exports = async (p) => {
  const { readFileSync: read, writeFileSync: write } = require("node:fs");
  const source = JSON.parse(read("source/measurements.json"));
  const out = await p.evaluate((rows) => {
    const { a, data } = rig,
      sk = a.skeleton;
    const e = document.createElement("canvas");
    e.width = 472;
    e.height = 384;
    const view = poseView(e),
      z = 1.8;
    const b = document.createElement("canvas");
    b.width = 192;
    b.height = 124;
    const g = b.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    const coords = new Map(sk.bones.map((b) => [b.data.name, b]));
    const lift = (name) => coords.get(name).y - coords.get(name).data.y;
    const focus = () => {
      const h = a.bone("expression"),
        th = (h.rotation * Math.PI) / 180;
      view.draw(a, { x: h.x, y: h.y, zoom: z });
      g.resetTransform();
      g.clearRect(0, 0, 192, 124);
      g.translate(96.5, 64.5);
      g.rotate(th);
      const w = e.width / (z * 3.82),
        ht = e.height / (z * 3.82);
      g.drawImage(e, -w / 2, -ht / 2, w, ht);
      const f = g.getImageData(0, 0, 192, 124).data;
      const rect = (cx, cy, w, h, weight) => {
        let sum = 0,
          mx = 0,
          my = 0,
          yy = 0,
          xx = 0,
          peak = 0;
        for (let y = cy - h; y <= cy + h; y++)
          for (let x = cx - w; x <= cx + w; x++) {
            const p = 4 * (y * 192 + x);
            const l = weight(
              ((255 - 0.28 * f[p] - 0.51 * f[p + 1] - 0.21 * f[p + 2]) * f[p + 3]) / 255,
              f[p],
              f[p + 2],
            );
            sum += l;
            mx += l * x;
            my += l * y;
            yy += l * y * y;
            xx += l * x * x;
            peak = Math.max(peak, l);
          }
        if (!sum) return [0, cx, cy, 0, 0, 0];
        return [
          sum / 200,
          mx / sum,
          my / sum,
          Math.sqrt(Math.max(0, xx / sum - (mx / sum) ** 2)),
          Math.sqrt(Math.max(0, yy / sum - (my / sum) ** 2)),
          peak,
        ];
      };
      const eye = (cx, cy) => rect(cx, cy, 8, 9, (y) => Math.max(y - 82, 0));
      const pupil = (cx, cy) =>
        rect(cx, cy, 7, 8, (y, r, b) => Math.min(Math.max(0, b - r - 10) * 2, Math.max(y - 20, 0)));
      const l = eye(82, 65),
        r = eye(109, 62),
        i = pupil(82, 65),
        j = pupil(109, 62);
      const lip = rect(96, 76, 5, 4, (y, r, b) => Math.max(y - 37, 0));

      const openness = [".r", ".l"].map((k) => 1 + lift("lid" + k) / 68);
      return {
        q: [h.x / 3.82, (516 - h.y) / 3.82, -th],
        l,
        r,
        i,
        j,
        lip,
        openness,
        jaw: -lift("jaw") / 17,
      };
    };
    const result = {};
    for (const { id, hold } of data.catalog) {
      const samples = [];
      result[id] = samples;
      let last = 0;
      a.play(id, { mix: 0, loop: false });
      for (const [i, ref] of rows[id].entries()) {
        // The source error hold is a static one-second still. The rig keeps
        // breathing while holding the pose. Align the starts of both releases.
        const t = ref.t + (id === "error" && ref.seg === "-exit" ? hold - 1 : 0);
        a.update(t - last);
        last = t;
        samples.push({ t, ...focus() });
      }
    }
    return result;
  }, source);
  write(
    "checks/observed.json",
    JSON.stringify(out, (k, v) => (typeof v === "number" ? +v.toFixed(6) : v)),
  );
  console.log(Object.values(out).flat().length, "original frame times rendered");
};
