import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

// The offline viewer is the player under test. No additional pose fitting here.
export async function film(page, out) {
  const clips = await page.evaluate(() => {
    const { actor, pair } = studio;
    const canvas = (width, height) =>
      Object.assign(document.createElement("canvas"), { width, height });
    const c = canvas(1120, 952),
      g = c.getContext("2d", { willReadFrequently: true });
    const seen = pair.catalog.map(() => new Set());
    const check = canvas(384, 800),
      view = poseView(check);
    const mask = canvas(384, 800).getContext("2d", { willReadFrequently: true });
    const coverage = new Map();
    const collar = { checked: 0, maxExcess: 0 };
    function inspect(i, t) {
      const sk = actor.skeleton,
        order = sk.drawOrder;
      function render(include) {
        sk.drawOrder = order.filter((slot) => include(slot.data.id));
        try {
          view.draw(actor, { x: 0, y: 351, zoom: 1 });
        } finally {
          sk.drawOrder = order;
        }
        mask.clearRect(0, 0, 384, 800);
        mask.drawImage(check, 0, 0);
        return mask.getImageData(0, 0, 384, 800).data;
      }
      function sample(pixels, key, bone, x0 = 0, x1 = 0, y0 = 0, y1 = 0) {
        const b = actor.bone(bone);
        const x = Math.round(192 + b.x),
          y = Math.round(751 - b.y);
        let alpha = 255;
        for (let dy = y0; dy <= y1; dy++)
          for (let dx = x0; dx <= x1; dx++)
            alpha = Math.min(alpha, pixels[(x + dx + 384 * (y + dy)) * 4 + 3]);
        if (!coverage.has(key) || coverage.get(key).alpha > alpha)
          coverage.set(key, { alpha, i, t });
      }
      const rgba = render((id) => id.startsWith("pj."));
      for (const side of [".r", ".l"]) {
        for (const name of ["arm", "forearm", "wrist", "thigh", "shin"]) {
          const key = name + side;
          sample(rgba, key, key);
        }
      }
      // Exclude locks, hands and forearms so a lifted sleeve cannot mask a
      // gap at the neckline or between the shoulder and the shirt.
      const joins = render(
        (id) => id === "neck" || id === "top" || id.startsWith("pj.blouse.") || id.endsWith(".cap"),
      );
      sample(joins, "throat", "neck", -14, 14, -9, 6);
      sample(joins, "collar", "neck", -28, 28, 0, 48);
      const neck = actor.bone("neck");
      const cx = Math.round(192 + neck.x),
        cy = Math.round(751 - neck.y);
      // A rear tab over the throat is fully opaque too. Compare the actual
      // colours with the bare neck just above each front lapel instead.
      const skin = render((id) => id === "neck");
      for (const side of [".r", ".l"]) {
        const panel = sk.slots.find((s) => s.data.id === "pj.blouse" + side);
        const start = sk.slotAttachment(panel).triangles[0] * 2;
        const edge = Math.floor(751 - sk.bones[0].worldY - panel.deform[start + 1]);
        const sign = side === ".r" ? -1 : 1;
        let count = 0;
        for (let y = edge - 5; y < edge; y++) {
          for (let dx = 8; dx <= 23; dx++) {
            const offset = 4 * (cx + sign * dx + 384 * y);
            // The painted neck has alpha 253 even in the interior. A layer
            // behind it can change a channel by at most the uncovered share.
            const alpha = skin[offset + 3];
            if (alpha < 250) continue;
            count++;
            for (let c = offset; c < offset + 3; c++) {
              const excess = Math.abs(joins[c] - skin[c]) - (255 - alpha);
              if (excess > collar.maxExcess)
                Object.assign(collar, { maxExcess: excess, i, t, side });
            }
          }
        }
        if (!count) throw Error("Empty collar sample " + side);
        collar.checked += count;
      }
      // Once a column meets the opaque collar it must stay filled down to the chest.
      for (let dx = -28; dx <= 28; dx++) {
        let dy = -14;
        while (dy < 0 && joins[(cx + dx + 384 * (cy + dy)) * 4 + 3] < 230) dy++;
        sample(joins, "lapel", "neck", dx, dx, dy, 0);
      }
      for (const side of [".r", ".l"]) sample(joins, "shoulder" + side, "arm" + side, -8, 8, 1, 24);
    }
    function draw(i, t, verify) {
      const s = pair.catalog[i];
      g.fillStyle = "#f8f6f7";
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = "#e5edf5";
      g.fillRect(0, 68, 559, 840);
      g.fillStyle = "#dce6f0";
      g.fillRect(561, 68, 559, 840);
      pair.draw(g, i, t, 0, 68, 560, 840, "full");
      seen[i].add(pair.find(s, t));
      if (verify) inspect(i, t);
      g.textAlign = "center";
      g.font = "600 22px Microsoft YaHei UI";
      g.fillStyle = "#384e69";
      g.fillText("原版睡衣  /  PNG", 280, 42);
      g.fillStyle = "#913e61";
      g.fillText("新版睡衣  /  共用骨架", 840, 42);
      g.font = "600 17px Microsoft YaHei UI";
      g.fillStyle = "#42536b";
      g.fillText(s.label + "     " + t.toFixed(2) + " s     ·     60 fps", 560, 936);
      g.fillStyle = "#ac5378";
      g.fillRect(0, 905, (1120 * t) / s.total, 3);
    }
    window.nextBatch = (i, n, stop, count) => {
      const frames = [];
      for (let j = n; j < stop; j++) {
        draw(i, (pair.catalog[i].total * j) / count, true);
        frames.push(c.toDataURL("image/png").split(",")[1]);
      }
      return frames;
    };
    window.report = () => {
      const still = (i, t) => {
        draw(i, t, false);
        return g.getImageData(561, 68, 559, 830).data;
      };
      function diff(a, b) {
        let changed = 0,
          max = 0;
        for (let n = 0; n < a.length; n++)
          if (a[n] !== b[n]) {
            changed++;
            max = Math.max(max, Math.abs(a[n] - b[n]));
          }
        return { changed, max };
      }
      const first = still(0, 0);
      const boundaries = pair.catalog.map(({ id, enter, hold, total, once }, i) => ({
        id,
        seen: seen[i].size,
        first: diff(first, still(i, 0)),
        last: diff(first, still(i, total)),
        loop: once ? null : diff(still(i, enter), still(i, enter + hold)),
      }));
      return { coverage: Object.fromEntries(coverage), collar, boundaries };
    };
    return pair.catalog.map((s) => ({ id: s.id, total: s.total, frames: s.frames.length }));
  });
  const path = join(out, "homewear.mp4");
  const ff = spawn(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      "60",
      "-vcodec",
      "png",
      "-i",
      "pipe:0",
      "-an",
      "-c:v",
      "libx264",
      "-threads",
      "4",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "14",
      "-preset",
      "veryfast",
      "-movflags",
      "+faststart",
      path,
    ],
    { windowsHide: true, stdio: ["pipe", "inherit", "inherit"] },
  );
  const closed = once(ff, "close");
  let total = 0;
  try {
    for (const [i, s] of clips.entries()) {
      const count = Math.round(s.total * 60);
      for (let start = 0; start < count; start += 6) {
        const batch = await page.evaluate(
          (args) => window.nextBatch(...args),
          [i, start, Math.min(count, start + 6), count],
        );
        for (const frame of batch) {
          if (!ff.stdin.write(Buffer.from(frame, "base64"))) await once(ff.stdin, "drain");
          total++;
        }
      }
      console.log(s.id, count);
    }
  } finally {
    ff.stdin.end();
  }
  assert.equal((await closed)[0], 0);
  const {
    streams: [stream],
  } = JSON.parse(
    execFileSync("ffprobe", [
      "-loglevel",
      "error",
      "-of",
      "json",
      "-show_entries",
      "stream=nb_frames,r_frame_rate,width,height",
      path,
    ]),
  );
  const report = { stream, ...(await page.evaluate(() => window.report())) };
  writeFileSync(join(out, "film.json"), JSON.stringify(report, null, 2));
  console.log(report);
  assert.equal(Number(stream.nb_frames), total);
  assert.equal(stream.r_frame_rate, "60/1");
  assert.ok(report.collar.maxExcess <= 1, JSON.stringify(report.collar));
  for (const [i, b] of report.boundaries.entries()) {
    assert.equal(b.seen, clips[i].frames);
    for (const diff of [b.first, b.last, b.loop].filter(Boolean))
      assert.equal(diff.changed, 0, JSON.stringify(b));
  }
  for (const [name, worst] of Object.entries(report.coverage))
    assert.ok(worst.alpha > 180, name + " " + JSON.stringify(worst));
}
