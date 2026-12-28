// One skeleton, eight full takes. A hold loops only its periodic range.
// An interrupted lift keeps its momentum into a matched, authored release.
// One-shots deliver all their beats before switching.
export function makePlayer(actor) {
  const { catalog: items, skeleton } = actor.data;
  const byId = (id) => items.find((s) => s.id === id);
  let current = items[0],
    goal = current,
    release = false,
    cycling = false;
  let showAll = false,
    laps = 0;
  let origin = null,
    turn = null,
    pending = false;
  const endOf = (s) => s.enter + s.hold;
  const eps = 1e-7;
  const neutralThroat = actor.bone("neck").y;
  function cue(s, t, mix, speed) {
    const def = skeleton.animations.find((a) => a.name === s.id);
    const old = def.play;
    if (t > 0) def.play = { loop: false, range: [t, s.total] };
    try {
      actor.play(s.id, { loop: false, mix, speed });
    } finally {
      if (old) def.play = old;
      else delete def.play;
    }
  }
  function read(s, t = 0, mix = 0) {
    cue(s, mix ? t : 0, mix, 1);
    actor.update(mix ? 0 : t);
  }
  // Integral of smoothstep. Accelerating and braking have zero acceleration
  // at both ends, and together cover one half-step of each source take.
  const ramp = (u) => u * u * u * (1 - u / 2);
  const ease = (u) => u * u * u * (10 + u * (6 * u - 15));
  // Use smooth ramps at each end of the mix. A linear blend adds the
  // entire distance between poses to the first frame's velocity.
  function blendAt(t, dt) {
    const { source, time, mix, start } = origin;
    const u = t / mix;
    const edge = 0.28;
    const shoulder = (x) => (edge * ramp(x / edge)) / (1 - edge);
    const weight =
      u < edge ? shoulder(u) : u > 1 - edge ? 1 - shoulder(1 - u) : (u - edge / 2) / (1 - edge);
    const phase = source.enter + ((time - source.enter + t) % source.hold);
    cue(source, phase, 0, 0);
    cue(current, start + t, dt / weight, 0);
    actor.update(dt);
  }
  function planTurn(s, t) {
    // Already at the top of the gesture: land gently, then take the exit.
    if (s.enter - t < 0.08) return { land: true, duration: s.enter - t, elapsed: 0, clock: t };
    // A raised open palm travels farther than the compact chest gesture.
    // Let the wrist turn over several frames before it gathers speed.
    const half =
      t < 0.205
        ? 0.092
        : {
            "waiting-permission": 0.14,
            thinking: 0.115,
            working: 0.115,
            sleeping: 0.104,
            error: 0.11,
          }[s.id];
    const peak = t + half / 2;
    // Contact landmarks live on the authored rig, even when a fitting
    // runs its turn on a longer or shorter reference clock.
    const motionPeak = s.rigTime?.(peak) ?? peak;
    // An early request may still have the previous idle blended into it.
    // Keep the exact visible head, eyes and torso moving into neutral.
    const early =
      origin !== null ||
      t < 0.205 ||
      (s.id === "thinking" && motionPeak < 0.735) ||
      (s.id === "error" && motionPeak < 0.35);
    let drop = 0;
    if (!early) {
      const map = s.releaseMap;
      const i = map.findIndex(([at]) => at >= peak);
      const [a, x] = map[i - 1],
        [b, y] = map[i];
      drop = x + ((y - x) * (peak - a)) / (b - a);
    }
    return { elapsed: 0, duration: 2 * half, half, from: t, clock: t, early, drop };
  }
  function paintTurn(q, dt) {
    const u = q.elapsed / q.duration;
    const a = Math.min(1, 2 * u),
      b = Math.max(0, 2 * u - 1);
    const up = q.from + q.half * (a - ramp(a)),
      down = q.drop + q.half * ramp(b);
    const weight = ease(u);
    q.clock = q.early ? up * (1 - weight) : u < 0.5 ? up : down;
    // Bone 2D picks the attachment of the incoming track. Keep the dominant
    // drawing on that track, changing sides exactly at equal hand aperture.
    // Both tracks are sampled with speed zero; only the mix consumes dt.
    if (q.early) {
      if (origin && up < origin.mix) {
        blendAt(up, dt);
      } else cue(current, up, 0, 0);
      cue(current, 0, dt / weight, 0);
    } else if (u < 0.5) {
      cue(current, down, 0, 0);
      cue(current, up, dt / (1 - weight), 0);
    } else {
      cue(current, up, 0, 0);
      cue(current, down, dt / weight, 0);
    }
    actor.update(dt);
  }
  function begin(s, mix = 0) {
    origin = mix ? { source: current, time: actor.time, start: 0, mix } : null;
    current = goal = s;
    release = pending = false;
    laps = 0;
    turn = null;
    read(s, 0, mix);
  }
  function seek(id, time) {
    const s = byId(id);
    if (!s) throw Error("Invalid clip");
    current = goal = s;
    release = showAll = pending = false;
    laps = 0;
    origin = turn = null;
    read(s, Math.max(0, Math.min(time, s.total)));
    // Clicking the exit marker must play the exit even at the exact loop seam.
    if (s.exit && time >= endOf(s) - eps) release = true;
  }
  function change(id) {
    const next = byId(id);
    if (!next) throw Error("Invalid clip");
    showAll = false;
    goal = next;
    // A request during an authored exit (including a reel or full repeat)
    // changes only the target. Re-starting that exit would raise the arm.
    if (release || (current.exit && actor.time >= endOf(current) - eps)) {
      release = pending = true;
      return;
    }
    if (current.once) return;
    if (next === current) return;
    if (current.id === "idle") {
      // Carry the breathing pose into the preparation instead of pulling
      // the neck upright over the same few frames at every depth. Finish
      // the mix before the wrist turns or the fingers start to open.
      const distance = Math.abs(actor.bone("neck").y - neutralThroat);
      const lead = { notification: 0.2, "waiting-permission": 0.25, working: 0.3 }[id] ?? 0.35;
      begin(next, Math.min(lead, 0.16 + distance * 0.021));
      return;
    }
    release = true;
    if (actor.time < current.enter - eps) {
      turn = planTurn(current, actor.time);
      return;
    }
    // Range playback starts at the hold boundary. The two poses use
    // identical attachments, so Bone 2D can interpolate their deformation.
    // During sleep there is no hand change. Blend through the big inhale
    // toward the end of the release instead of lunging to the exhale first.
    const blend =
      current.id === "sleeping" ? 0.275 : current.id === "waiting-permission" ? 0.163 : 0.1;
    origin = { source: current, time: actor.time, start: endOf(current), mix: blend };
    read(current, endOf(current), blend);
  }
  function next() {
    if (goal !== current || pending) {
      begin(goal);
      return;
    }
    if (showAll) {
      const i = items.indexOf(current) + 1;
      if (i === items.length) showAll = false;
      begin(items[i % items.length]);
      return;
    }
    if (cycling) begin(current);
    else begin(items[0]);
  }
  function advance(seconds, holdOnce = false) {
    let dt = Math.max(0, seconds);
    while (dt > eps) {
      const tail = current.total;
      if (turn) {
        const step = Math.min(dt, turn.duration - turn.elapsed);
        turn.elapsed += step;
        dt -= step;
        if (turn.duration - turn.elapsed > eps) {
          if (turn.land) {
            actor.update(step);
            turn.clock = actor.time;
          } else paintTurn(turn, step);
          return;
        }
        if (turn.early) next();
        else {
          const t = turn.land ? endOf(current) : turn.drop + turn.half / 2;
          origin = turn = null;
          read(current, t);
        }
        continue;
      }
      if (origin) {
        const t = actor.time - origin.start;
        if (t + dt < origin.mix - eps) {
          blendAt(t + dt, dt);
          return;
        }
        dt -= origin.mix - t;
        read(current, origin.start + origin.mix);
        origin = null;
        continue;
      }
      const persist = !release && !current.once && !showAll && !cycling;
      const cap = persist ? endOf(current) : tail;
      const left = Math.max(0, cap - actor.time);
      const step = Math.min(left, dt);
      if (step > 0) actor.update(step);
      dt -= step;
      if (step < left - eps) break;
      if (persist) {
        read(current, current.enter);
        laps++;
      } else if (holdOnce && current.once && goal === current) {
        // A real completion can outlive its gesture. Wait for the next event.
        break;
      } else next();
    }
  }
  function phase() {
    if (turn) return turn.elapsed < turn.duration / 2 ? "减速" : "自然收势";
    if (current.once) return "完整动作";
    if (release || actor.time > endOf(current) + eps) return "收势";
    return actor.time < current.enter - eps ? "进入" : "持续";
  }
  begin(current);
  return {
    change,
    seek,
    advance,
    phase,
    reel() {
      showAll = true;
      begin(items[0]);
    },
    repeat(v) {
      cycling = v;
      showAll = false;
    },
    get state() {
      return current;
    },
    get target() {
      return goal;
    },
    get transitioning() {
      return Boolean(turn || origin || release || current !== goal);
    },
    get laps() {
      return laps;
    },
    get reelMode() {
      return showAll;
    },
    get clock() {
      return turn ? turn.clock : actor.time;
    },
  };
}
