// Render the real preview controller, including interrupted transitions.
// Input changes occur on integer frame numbers. No pose is reconstructed
// from the rendered movie and neither camera follows the actor.
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs"),
  { once } = require("node:events"),
  assert = require("node:assert/strict");
module.exports = async (p) => {
  const tests = [
    ["待机下沉时开始干活", "idle", 2.94, [[34, "working"]], 111, "working"],
    [
      "刚开始思考就连续改换状态",
      "idle",
      3.32,
      [
        [11, "thinking"],
        [13, "notification"],
        [14, "waiting-permission"],
      ],
      107,
      "waiting-permission",
    ],
    ["睡眠吸气时醒来思考", "sleeping", 2.55, [[35, "thinking"]], 144, "thinking"],
    ["等你处理时恢复工作", "waiting-permission", 2.6, [[28, "working"]], 120, "working"],
    ["抬手途中切到干活", "thinking", 0.642, [[24, "working"]], 126, "working"],
    [
      "托腮眨眼时连续改目标",
      "thinking",
      4.519,
      [
        [27, "waiting-permission"],
        [31, "working"],
      ],
      136,
      "working",
    ],
    ["托腮后收手，点头微笑", "thinking", 1.78, [[27, "done"]], 225, "idle"],
  ];
  await p.evaluate((tests) => {
    const { data, a } = rig,
      player = makePlayer(a);
    const frame = document.createElement("canvas"),
      g = frame.getContext("2d");
    frame.width = 1120;
    frame.height = 764;
    const subject = document.createElement("canvas");
    subject.width = 1100;
    subject.height = 1600;
    const view = poseView(subject);
    const text = (str, x, y, size = 18, color = "#506989", weight = 500, align = "left") => {
      g.font = weight + " " + size + 'px "Microsoft YaHei UI","Segoe UI",sans-serif';
      g.fillStyle = color;
      g.textAlign = align;
      g.fillText(str, x, y);
    };
    const border = (x, w) => {
      g.save();
      g.beginPath();
      g.roundRect(x, 79, w, 648, 12);
      g.clip();
      g.fillStyle = "#dfeaf5";
      g.fillRect(x, 79, w, 648);
    };
    window.renderSwitch = (i, j) => {
      const [label, source, time, events, count] = tests[i];
      if (j === 0) player.seek(source, time);
      else player.advance(1 / 60);
      for (const [frame, id] of events) if (j === frame) player.change(id);
      view.draw(a, { x: 0, y: 351, zoom: 2 });
      g.imageSmoothingQuality = "high";
      g.fillStyle = "#f0f4fa";
      g.fillRect(0, 0, 1120, 764);
      text(
        "0" + (i + 1) + " / " + String(tests.length).padStart(2, "0"),
        19,
        44,
        19,
        "#617da0",
        600,
      );
      text(label, 134, 47, 24, "#1b3859", 650);
      text(player.state.label + "  ·  " + player.phase(), 710, 44, 17, "#2d536e", 600, "right");
      text("目标  " + player.target.label, 895, 44, 17, "#176e62", 600, "right");
      text(
        (j / 60).toFixed(2) + "  /  " + (count / 60).toFixed(2) + " s",
        1099,
        44,
        18,
        "#496789",
        500,
        "right",
      );
      border(20, 454);
      g.drawImage(subject, 20, 79, 454, 660.36);
      g.restore();
      border(490, 610);
      const z = 1.33,
        cy = 480;
      g.drawImage(subject, 795 - 275 * z, 403 - (400 - (cy - 351)) * z, 550 * z, 800 * z);
      const bones = [
        "hips",
        "waist",
        "chest",
        "neck",
        "head",
        "clavicle.r",
        "clavicle.l",
        "arm.r",
        "forearm.r",
        "wrist.r",
        "arm.l",
        "forearm.l",
        "wrist.l",
      ];
      const pinch = player.state.id === "thinking";
      if (pinch) bones.push("index1.r", "index2.r", "index3.r", "thumb1.r", "thumb2.r", "thumb3.r");
      for (const name of bones) {
        const finger = /^(index|thumb)/.test(name);
        const b = a.bone(name),
          a0 = (b.rotation * Math.PI) / 180,
          x = 795 + b.x * z,
          y = 403 + (cy - b.y) * z;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + z * b.length * Math.cos(a0), y - z * b.length * Math.sin(a0));
        g.strokeStyle = "#234465";
        g.lineWidth = finger ? 2.5 : 4.5;
        g.stroke();
        g.strokeStyle =
          name === "neck" || name === "head" ? "#f8c870" : finger ? "#ffc6b0" : "#48e4ce";
        g.lineWidth = finger ? 1.33 : 2.5;
        g.stroke();
        g.beginPath();
        g.arc(x, y, finger ? 1.73 : 4.1, 0, Math.PI * 2);
        g.fillStyle = "#153958";
        g.fill();
        g.beginPath();
        g.arc(x, y, finger ? 0.84 : 1.9, 0, Math.PI * 2);
        g.fillStyle = "#fff";
        g.fill();
      }
      g.restore();
      for (let n = 0; n < tests.length; n++) {
        const span = 1090 / tests.length,
          x = 20 + span * n;
        g.fillStyle = "#cedae9";
        g.fillRect(x, 744, span - 10, 4);
        g.fillStyle = "#278175";
        g.fillRect(x, 744, (span - 10) * (n < i ? 1 : n === i ? (j + 1) / count : 0), 4);
      }
      const head = a.bone("expression"),
        n = a.bone("neck"),
        h = a.bone("head"),
        ang = (n.rotation * Math.PI) / 180;
      const gap = Math.hypot(
        h.x - n.x - n.length * Math.cos(ang),
        h.y - n.y - n.length * Math.sin(ang),
      );
      return {
        state: player.state.id,
        gap,
        x: head.x,
        y: head.y,
        image: frame.toDataURL().split(",")[1],
      };
    };
  }, tests);
  const path = "review/handoffs.mp4";
  const ff = spawn(
    "ffmpeg",
    [
      "-v",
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
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const closed = once(ff, "close"),
    audit = [],
    probes = [];
  let total = 0;
  try {
    for (const [i, [name, id, t, events, frames, expected]] of tests.entries()) {
      let prev = null,
        peak = 0,
        worst = 0;
      const event = events[0][0];
      for (const idx of [event - 1, event + 3, event + 10, event + 23, event + 52, frames - 1])
        probes.push(total + idx);
      for (let j = 0; j < frames; j++) {
        const { state, gap, x, y, image } = await p.evaluate(
          (pair) => window.renderSwitch(...pair),
          [i, j],
        );
        worst = Math.max(gap, worst);
        if (prev) peak = Math.max(peak, Math.hypot(x - prev.x, y - prev.y));
        prev = { x, y, state };
        if (!ff.stdin.write(Buffer.from(image, "base64"))) await once(ff.stdin, "drain");
      }
      assert.equal(prev.state, expected);
      assert(worst < 1e-5 && peak < 4, name);
      audit.push({ name, id, t, events, frames, expected, worst, peak, start: total });
      total += frames;
      console.log(name, frames, peak.toFixed(2), worst.toExponential(2));
    }
  } finally {
    ff.stdin.end();
  }
  if ((await closed)[0]) throw Error("Cannot encode handoff reel");
  const probe = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=nb_frames,r_frame_rate",
      "-of",
      "json",
      path,
    ]),
  );
  assert.equal(+probe.streams[0].nb_frames, total);
  assert.equal(probe.streams[0].r_frame_rate, "60/1");
  const sequence = probes.map((x) => "eq(n," + x + ")").join("+");
  execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-xerror",
      "-y",
      "-i",
      path,
      "-vf",
      "select='" +
        sequence +
        "',crop=490:394:550:246,scale=226:182:flags=lanczos,tile=6x" +
        tests.length,
      "-frames:v",
      "1",
      "checks/handoffs.png",
    ],
    { stdio: "inherit" },
  );
  fs.writeFileSync("checks/handoffs.json", JSON.stringify({ audit, total }, null, 2));
};
