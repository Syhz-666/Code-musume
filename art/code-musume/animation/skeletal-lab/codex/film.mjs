import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";

// Record the same live rig used in the inspector. No frame interpolation,
// cuts or speed changes. Each boundary is rendered once, in the next take.
export async function record(page, out, compare = false) {
  const fps = 60;
  const takes = await page.evaluate(
    ([rate, originalOnly]) => {
      const { model, catalog, pose, original } = window.studio;
      const canvas = () =>
        Object.assign(document.createElement("canvas"), { width: 672, height: 896 });
      const stage = canvas(),
        frame = canvas(),
        view = originalOnly ? null : poseView(stage),
        ctx = frame.getContext("2d", { alpha: false, willReadFrequently: originalOnly });
      const backdrop = ctx.createLinearGradient(100, 0, 562, 896);
      backdrop.addColorStop(0, "#e9edf8");
      backdrop.addColorStop(1, "#d9d9ed");
      // The PNG atlas advances at its own frame rate. Encode each source
      // frame once, even when the 60 Hz comparison repeats the same cell.
      let lastCell, lastImage;
      window.captureBatch = (i, from, end) => {
        const frames = [],
          spec = catalog[i];
        for (let j = from; j < end; j++) {
          ctx.fillStyle = backdrop;
          ctx.fillRect(0, 0, frame.width, frame.height);
          if (originalOnly) {
            const cell = original(ctx, 0, 0, 672, 896, spec, j / rate, {
              x: 0,
              y: 365,
              zoom: (1.06 * 1040) / 896,
            });
            if (cell === lastCell) {
              frames.push(lastImage);
              continue;
            }
            lastCell = cell;
          } else {
            pose(i, j / rate);
            view.draw(model, { x: 0, y: 365, zoom: 1.06 });
            ctx.drawImage(stage, 0, 0);
          }
          ctx.fillStyle = "#605281";
          ctx.font = '600 16px "Segoe UI"';
          ctx.fillText((originalOnly ? "PNG" : "CODEX") + "    /    0" + (i + 1), 28, 38);
          ctx.font = '600 20px "Microsoft YaHei UI"';
          ctx.fillText(spec.label, 28, 69);
          lastImage = (
            originalOnly ? frame.toDataURL("image/jpeg", 0.98) : frame.toDataURL("image/png")
          ).split(",")[1];
          frames.push(lastImage);
        }
        return frames;
      };
      return catalog.map(({ id, total }) => ({ id, total }));
    },
    [fps, compare],
  );
  // Round cumulative times once, sharing exact frame boundaries between
  // the renderer, the comparison's closed GOPs and its slow-motion takes.
  let seconds = 0,
    recorded = 0;
  const ranges = takes.map(({ id, total }) => {
    const start = recorded;
    seconds += total;
    recorded = Math.round(seconds * fps);
    return { id, start, count: recorded - start };
  });
  const path = join(out, compare ? "compare.mp4" : "codex.mp4");
  const ff = spawn(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      String(fps),
      "-vcodec",
      compare ? "mjpeg" : "png",
      "-i",
      "pipe:0",
      ...(compare
        ? [
            "-i",
            join(out, "codex.mp4"),
            "-filter_complex",
            "[0:v]format=yuv420p[left];[left][1:v]hstack=inputs=2:shortest=1",
            "-force_key_frames",
            "expr:" + ranges.map(({ start }) => `eq(n,${start})`).join("+"),
          ]
        : []),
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
  let error;
  ff.stdin.on("error", (e) => {
    error = e;
  });
  try {
    for (const [i, { id, count: n }] of ranges.entries()) {
      console.log("Recording", id, n);
      for (let start = 0; start < n; start += 6) {
        const images = await page.evaluate(
          ([i, a, b]) => window.captureBatch(i, a, b),
          [i, start, Math.min(start + 6, n)],
        );
        for (const frame of images) {
          if (error) throw error;
          if (!ff.stdin.write(Buffer.from(frame, "base64"))) await once(ff.stdin, "drain");
        }
      }
    }
    ff.stdin.end();
    const [code] = await closed;
    if (code) throw Error("Video encoding exited with " + code);
    console.log(path, recorded, "frames");
  } finally {
    if (ff.exitCode === null) ff.kill();
  }
  if (!compare) return;
  // Each take starts on an IDR frame. Double the packet timestamps and
  // durations, keeping all compressed pictures and their original order.
  for (const { id, start, count } of ranges) {
    execFileSync(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-y",
        "-ss",
        String(start / fps),
        "-i",
        path,
        "-frames:v",
        String(count),
        "-c:v",
        "copy",
        "-bsf:v",
        `setts=pts=2*PTS:dts=2*DTS:duration=2*DURATION,h264_metadata=tick_rate=${fps}`,
        "-movflags",
        "+faststart",
        join(out, id + "-half.mp4"),
      ],
      { windowsHide: true, stdio: "inherit" },
    );
  }
}
