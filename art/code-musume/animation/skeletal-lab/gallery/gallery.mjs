import { loadOriginal, panel } from "./panel.mjs";
import { changes, columns, createPlayer, names, reel, title, trigger } from "./player.mjs";

const $ = (id) => document.getElementById(id);
const fps = 60;
const press = (id, v) => $(id).setAttribute("aria-pressed", String(v));
const selected = (id) => $(id).getAttribute("aria-pressed") === "true";
function options(id, items, value) {
  $(id).replaceChildren(...items.map(([v, text]) => new Option(text, v)));
  $(id).value = value;
}
function fail(err) {
  $("status").textContent = `预览加载失败，请用支持 WebGL 2 的浏览器打开。${err.message}`;
  $("splash").hidden = false;
  document.querySelector(".loader").hidden = true;
  console.error(err);
}
async function start() {
  const player = await createPlayer($("status"));
  const { states, transitions, actions } = player;
  const offers = Object.keys(names);
  const state = {
    daily: false,
    reverse: false,
    take: 0,
    key: "",
    frame: 0,
    first: 0,
    end: 0,
    playing: false,
    starts: {},
    busy: false,
  };
  let panels = [],
    reference,
    cues = [],
    clock = 0,
    stamp = null,
    raf,
    origin,
    generation = 0;
  const current = () => states[state.take];
  const item = (key) => (state.daily ? actions[key][current().id] : transitions[key]);
  const choices = () => (state.daily ? offers : columns);
  const opposite = (key) => {
    const { from, to } = changes[key];
    return columns.find((k) => changes[k].from === to && changes[k].to === from);
  };
  const render = () => {
    if (state.busy) return;
    const { frame, first, end, starts } = state;
    const lens = $("view").value,
      fx = selected("fx");
    for (const p of panels) {
      const { key, total } = p.item;
      const t = Math.min(frame / fps, total);
      if (p.last === t && p.lens === lens && p.fx === fx) continue;
      p.last = t;
      p.lens = lens;
      p.fx = fx;
      const img = player.at(p.item, t, fx, starts[key] ?? 0);
      if (reference) {
        if (t < 0) reference.rig(img, lens, t, true);
        else reference.original(t, lens);
      }
      p.rig(img, lens, t);
    }
    $("trigger").hidden = frame >= 0;
    $("range").value = frame;
    $("range").style.setProperty("--at", `${(100 * (frame - first)) / (end - first)}%`);
    $("time").textContent = Math.min(state.total, frame / fps).toFixed(3);
    const active = cues.findLast((c) => c.frame <= frame);
    for (const c of cues) c.button.setAttribute("aria-current", String(active === c));
  };
  function pause() {
    state.playing = false;
    cancelAnimationFrame(raf);
    press("play", false);
    $("play").setAttribute("aria-label", "播放");
    $("play").querySelector("use").setAttribute("href", "#go");
  }
  function seek(n) {
    pause();
    state.frame = Math.max(state.first, Math.min(state.end, Math.round(n)));
    clock = state.frame;
    render();
  }
  function play() {
    if (state.playing || state.busy) return;
    if (state.frame === state.end) seek(state.first);
    state.playing = true;
    press("play", true);
    $("play").setAttribute("aria-label", "暂停");
    $("play").querySelector("use").setAttribute("href", "#stop");
    stamp = null;
    raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    if (!state.playing) return;
    const elapsed = stamp === null ? 0 : Math.min(100, now - stamp);
    stamp = now;
    clock += (elapsed * fps * Number($("speed").value)) / 1000;
    if (state.frame < 0 && clock >= 0) clock = 0;
    const next = Math.min(state.end, Math.floor(clock + 0.001));
    if (state.frame !== next) {
      state.frame = next;
      if (next === state.end) clock = next;
      render();
    }
    if (clock >= state.end + 18) {
      const mode = $("mode").value;
      if (mode === "once") {
        pause();
        return;
      }
      if (mode === "reel") {
        origin = undefined;
        if (state.daily) state.take = (state.take + 1) % states.length;
        else state.key = reel[(reel.indexOf(state.key) + 1) % reel.length];
      }
      if (mode === "pair") {
        origin = undefined;
        if (state.key) state.key = opposite(state.key);
        else state.reverse = !state.reverse;
      }
      openView({ run: true, mode });
      return;
    }
    raf = requestAnimationFrame(tick);
  }
  function marks() {
    cues = [];
    $("cues").replaceChildren();
    function add(n, label) {
      const button = document.createElement("button");
      button.textContent = label;
      button.title = `${(n / fps).toFixed(3)} s`;
      button.onclick = () => seek(n);
      cues.push({ frame: n, button });
    }
    if (state.first < 0) {
      add(state.first, "待机");
      if (state.first < -30) add(-30, "触发前半秒");
      add(0, "换装首帧");
    }
    if (state.key) {
      for (const [t, name] of item(state.key).marks) {
        if (!t && state.first < 0) continue;
        add(Math.round(t * fps), name);
      }
      add(state.end, "回到待机");
    }
    cues.sort((a, b) => a.frame - b.frame);
    $("cues").append(...cues.map((c) => c.button));
  }
  const captured = new Option("刚才的时机", "captured");
  captured.disabled = true;
  function resetEntry() {
    origin = undefined;
    const mode = $("entry").value;
    if (mode === "captured") return;
    captured.remove();
    state.starts = Object.fromEntries(
      columns.map((key) => [key, mode === "manual" ? player.idleLength : trigger(key, mode)]),
    );
  }
  async function openView({ run = false, frame, mode } = {}) {
    pause();
    const turn = ++generation;
    const { daily, key } = state;
    const single = !!key,
      pair = single && selected("compare");
    const list = single ? [key] : !daily && state.reverse ? columns.map(opposite) : choices();
    state.busy = true;
    // Start the incoming idle at the previous take's final rest. In a grid
    // line up the triggers even when the idle clocks blink at different times.
    const lead = daily ? 0 : Math.max(...list.map((k) => state.starts[k]));
    state.first = -Math.ceil(lead * fps - 1e-7);
    state.total = Math.max(...list.map((k) => item(k).total));
    state.end = Math.ceil(state.total * fps - 1e-7);
    const modes = [
      ["loop", single ? "单段循环" : "同屏循环"],
      ["once", "播放一次"],
    ];
    if (!daily) modes.push(["pair", single ? "往返循环" : "同屏往返"]);
    modes.push(["reel", daily ? "八态连播" : "六段连播"]);
    options("mode", modes, mode ?? (daily ? "reel" : single ? "loop" : "pair"));
    options(
      "pick",
      [["", daily ? "四套服装" : "六段换装"], ...choices().map((k) => [k, title(k)])],
      key,
    );
    press("overview", !single);
    press("costumes", !daily);
    press("daily", daily);
    $("moves").hidden = !daily;
    for (const [i, button] of Array.from($("moves").children).entries()) {
      button.setAttribute("aria-pressed", String(i === state.take));
    }
    $("entry").hidden = $("fx").hidden = daily;
    $("compare").hidden = !single;
    $("trigger").hidden = true;
    $("total").textContent = state.total.toFixed(3);
    $("range").min = state.first;
    $("range").max = state.end;
    $("cut").hidden = state.first === 0;
    $("cut").style.left = `${(100 * -state.first) / (state.end - state.first)}%`;
    marks();
    if (pair) {
      $("hint").textContent = "正在载入原版…";
      try {
        await loadOriginal(item(key));
      } catch (error) {
        if (generation === turn) fail(error);
        return;
      }
      if (generation !== turn) return;
    }
    const stage = $("stage");
    stage.classList.toggle("detail", single);
    stage.classList.toggle("solo", single && !pair);
    stage.classList.toggle("states", daily);
    reference = pair ? panel(item(key), key === "base-rig" ? "睡衣原版 · 动作参考" : "原版") : null;
    panels = list.map((k) =>
      panel(item(k), single ? `新版 · ${title(k)}` : title(k), single ? null : () => focus(k)),
    );
    stage.replaceChildren(...[reference, ...panels].filter(Boolean).map((p) => p.node));
    $("hint").textContent = single
      ? state.first < 0
        ? "负数为待机时间，第 0 帧触发换装。"
        : "同一时刻对照，左右键按 1/60 秒步进。"
      : !daily && $("mode").value === "pair"
        ? "点击任意一格放大对照。每格换装后原地换回，短片段会等其他动作结束。"
        : "点击任意一格放大对照。各段按原速播放，先结束的保留最后一帧。";
    state.busy = false;
    seek(frame ?? state.first);
    if (run && !document.hidden) play();
  }
  function focus(key) {
    if (state.busy || state.key === key) return;
    let frame = state.frame;
    let mode = key ? "loop" : state.daily ? "reel" : "pair";
    if (key) {
      origin = { frame, key, take: state.take, mode: $("mode").value };
    } else if (origin && origin.key === state.key && origin.take === state.take) {
      // A shorter take may have been holding its final pose in the grid.
      if (frame === Math.max(state.first, Math.min(origin.frame, state.end))) frame = origin.frame;
      mode = origin.mode;
    }
    state.key = key;
    openView({ frame, mode });
  }
  function tab(daily) {
    origin = undefined;
    state.key = "";
    state.daily = daily;
    state.reverse = false;
    if (!daily) resetEntry();
    openView({ run: true });
  }
  states.forEach((s, i) => {
    const b = document.createElement("button");
    b.textContent = s.label;
    b.onclick = () => {
      origin = undefined;
      state.take = i;
      openView({ run: true, mode: $("mode").value });
    };
    $("moves").append(b);
  });
  $("costumes").onclick = () => tab(false);
  $("daily").onclick = () => tab(true);
  $("overview").onclick = () => focus("");
  $("pick").onchange = () => {
    origin = undefined;
    state.key = $("pick").value;
    openView({ run: true });
    $("pick").blur();
  };
  $("compare").onclick = () => {
    press("compare", !selected("compare"));
    openView({ frame: state.frame, run: state.playing, mode: $("mode").value });
  };
  $("fx").onclick = () => {
    press("fx", !selected("fx"));
    render();
  };
  $("view").onchange = () => {
    $("stage").classList.toggle("actual", $("view").value === "actual");
    $("view").blur();
    render();
  };
  $("entry").onchange = () => {
    resetEntry();
    $("entry").blur();
    openView({ run: true, mode: $("mode").value });
  };
  $("trigger").onclick = () => {
    if (state.frame >= 0 || state.daily || state.busy) return;
    origin = undefined;
    for (const id of columns) state.starts[id] = Math.max(0, state.starts[id] + state.frame / fps);
    $("entry").append(captured);
    $("entry").value = captured.value;
    openView({ frame: 0, run: true, mode: $("mode").value });
  };
  $("mode").onchange = () => {
    const mode = $("mode").value;
    $("mode").blur();
    if (mode === "reel" && !state.daily && !state.key) state.key = reel[0];
    openView({ mode, run: true });
  };
  $("speed").onchange = () => $("speed").blur();
  $("play").onclick = () => (state.playing ? pause() : play());
  $("prev").onclick = () => seek(state.frame - 1);
  $("next").onclick = () => seek(state.frame + 1);
  $("restart").onclick = () => seek(state.first);
  $("range").oninput = () => seek(Number($("range").value));
  for (const chip of document.querySelectorAll(".palette button")) {
    chip.onclick = () => {
      $("stage").dataset.theme = chip.dataset.theme;
      for (const btn of chip.parentNode.children)
        btn.setAttribute("aria-pressed", String(btn === chip));
    };
  }
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.tagName === "SELECT" || state.busy) return;
    const step = {
      ArrowLeft: state.frame - 1,
      ArrowRight: state.frame + 1,
      Home: state.first,
      End: state.end,
    };
    if (e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) $("play").click();
    } else if (e.key in step) {
      e.preventDefault();
      seek(step[e.key]);
    } else if (e.key === "Escape" && state.key) focus("");
    else if (state.daily && /^[1-8]$/.test(e.key)) $("moves").children[Number(e.key) - 1].click();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  });
  resetEntry();
  await openView();
  $("splash").hidden = true;
  window.gallery = { state, seek, pause, play };
  if (!new URLSearchParams(location.search).has("still")) play();
}
start().catch(fail);
