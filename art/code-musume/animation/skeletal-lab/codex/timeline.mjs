// The studio, fallback sheet and live rig share the recorded change clips' framing.
export function codexCamera(height) {
  return { x: 0, y: 365, zoom: height / 790 };
}

// Keep the approved atlas clock even when no sequence images are packaged.
export function codexTimeline(base, clips, full = false) {
  const duration = (id) => (clips[id] ? clips[id].frames / clips[id].fps : 0);
  return base.map((spec) => {
    const { id } = spec;
    const enter = duration(id + "-enter"),
      hold = duration(id),
      exit = duration(id + "-exit");
    const total = enter + hold + exit;
    if (!hold || Boolean(enter) !== Boolean(spec.enter) || Boolean(exit) !== Boolean(spec.exit))
      throw Error("Incompatible reference " + id);
    // Landmarks in seconds: physical time on the left, motion time on the right.
    // These are beats within a phase; the phase boundaries remain exact.
    const beats = {
      idle: [
        [2.83, 2.83],
        [5.53, 5.42],
        [5.74, 5.72],
      ],
      thinking: [
        // Start folding in at the waist before lifting towards the chin.
        [0.36, 0.745],
        [0.54, 0.852],
        [0.71, 0.931],
        [0.84, 0.985],
        [1.04, 1.05],
        [1.3, 1.13],
        [1.75, 1.218],
        // Release after the blink, then settle at the hip well before the cut.
        [5.76, 6.305],
        [5.84, 6.398],
        [5.96, 6.49],
        [6.13, 6.608],
        [6.29, 6.689],
      ],
      working: [
        [0.26, 0.331],
        [0.54, 0.423],
        [0.84, 0.513],
        // Finish lifting the wrists over the approach to the blink.
        // Leaving the last part for the closed lids made both hands pop up.
        [1.08, 0.562],
        [1.25, 0.627],
        [4.76, 4.493],
        [4.89, 4.551],
        [5.04, 4.655],
        [5.16, 4.746],
      ],
      "waiting-permission": [
        [0.26, 0.056],
        [0.38, 0.15],
        [0.54, 0.398],
        [0.67, 0.528],
        [0.91, 0.726],
        [4.81, 4.454],
        [4.93, 4.555],
        [5.04, 4.719],
        [5.13, 4.807],
      ],
      notification: [
        // Leave the previous fitting on its original lift. Catch the
        // earlier elbow turn in the atlas before the first palm reversal.
        ...(full
          ? [
              [0.19, 0.204],
              [0.37, 0.433],
              [0.51, 0.597],
            ]
          : [
              [0.24, 0.204],
              [0.4, 0.433],
            ]),
        // Palm reversals in the 25 fps atlas. Pin each beat so the faster
        // lift and release cannot shorten the first and last waves.
        [0.68, 0.792],
        [1, 0.89125],
        [1.32, 0.9905],
        [1.68, 1.08975],
        [1.92, 1.189],
        [2.28, 1.28825],
        [2.52, 1.3875],
        [2.88, 1.48675],
        [3.18, 1.586],
        [3.36, 1.76],
        [3.6, 2.109],
        [3.78, 2.389],
      ],
      done: [
        [0.29, 0.431],
        [0.5, 0.742],
        [0.73, 0.885],
        [2.45, 1.987],
        [2.65, 2.127],
        [2.8, 2.425],
      ],
      error: [
        // The reference pauses for over a second before the hand moves.
        [1.18, 0.347],
        [1.33, 0.48],
        [1.51, 0.583],
        [1.68, 0.748],
        [1.83, 1.013],
        [4.361, 5.027],
        [4.426, 5.138],
        [4.537, 5.247],
        [4.633, 5.32],
      ],
      sleeping: [
        [0.57, 0.305],
        [0.88, 0.411],
        [4.71, 4.641],
        [4.92, 4.703],
      ],
    };
    const anchors = [[0, 0], ...(beats[id] ?? []), [total, spec.total]];
    if (enter) anchors.push([enter, spec.enter], [enter + hold, spec.enter + spec.hold]);
    anchors.sort((a, b) => a[0] - b[0]);
    // Harmonic mean of adjacent slopes keeps each curve monotone and
    // avoids visible speed steps at a contact or the peak of a gesture.
    const slopes = anchors.slice(1).map(([x, y], i) => (y - anchors[i][1]) / (x - anchors[i][0]));
    if (!slopes.every((m) => m > 0 && Number.isFinite(m))) throw Error("Time reversal " + id);
    const tangent = anchors.map((_, i) => {
      const a = slopes[i - 1] ?? slopes[0],
        b = slopes[i] ?? slopes.at(-1);
      return (2 * a * b) / (a + b);
    });
    if (enter) {
      const start = anchors.findIndex((k) => k[0] === enter),
        end = anchors.findIndex((k) => k[0] === enter + hold);
      tangent[start] = tangent[end] = Math.min(tangent[start], tangent[end]);
    }
    function rigTime(t) {
      if (t <= 0) return 0;
      if (t >= total - 1e-10) return spec.total;
      const i = anchors.findIndex((row) => row[0] >= t);
      const [x0, y0] = anchors[i - 1],
        [x1, y1] = anchors[i];
      const h = x1 - x0,
        u = (t - x0) / h;
      return (
        y0 +
        (y1 - y0) * u * u * (3 - 2 * u) +
        h * u * (1 - u) * ((1 - u) * tangent[i - 1] - u * tangent[i])
      );
    }
    function seconds(t) {
      if (t <= 0) return 0;
      if (t >= spec.total) return total;
      let lo = 0,
        hi = total;
      for (let n = 0; n < 39; n++) {
        const m = (hi + lo) / 2;
        if (rigTime(m) < t) lo = m;
        else hi = m;
      }
      return (hi + lo) / 2;
    }
    return { ...spec, enter, hold, exit, total, rigTime, seconds, poster: seconds(spec.poster) };
  });
}
// In the fitting, give the common player's brake, match and release the
// same clock as the rest of the performance. Convert only on the boundary
// to the rig. In particular, a zero-speed pose still consumes real mix time.
export function fittingPlayer(actor, catalog, makePlayer) {
  const byId = (id) => catalog.find((take) => take.id === id);
  const clips = catalog.map((take) => {
    // Read the private costume copy after its palm has been retargeted.
    const authored = actor.data.catalog.find((s) => s.id === take.id).releaseMap;
    if (!authored) return take;
    // Map the authored match in motion time first. Transforming just its
    // endpoints cuts across two nonlinear speed changes at the wrist.
    const releaseMap = [];
    for (const [i, [u, d]] of authored.entries()) {
      if (i) {
        const [a, b] = authored[i - 1];
        const steps = Math.ceil((u - a) * 32);
        for (let j = 1; j < steps; j++)
          releaseMap.push([
            take.seconds(a + ((u - a) * j) / steps),
            take.seconds(b + ((d - b) * j) / steps),
          ]);
      }
      releaseMap.push([take.seconds(u), take.seconds(d)]);
    }
    return { ...take, releaseMap };
  });
  let clip, time, speed, cut;
  const player = makePlayer({
    data: { catalog: clips, skeleton: actor.data.skeleton },
    bone: (name) => actor.bone(name),
    get time() {
      return time;
    },
    play(id, options) {
      const { animations } = actor.data.skeleton;
      const index = animations.findIndex((a) => a.name === id);
      const definition = animations[index];
      const before = definition.play;
      clip = byId(id);
      speed = options.speed;
      time = before?.range?.[0] ?? 0;
      // Mix out of the hand and eye pose visible at the request. Starting
      // a new blink on that outgoing layer can cause two blinks in a row.
      const held =
        cut?.from === clip &&
        cut.held &&
        !speed &&
        time >= clip.enter &&
        time < clip.enter + clip.hold;
      const from = held ? cut.at : time;
      const take = (cut?.from === clip && cut.recovery) || definition;
      const play =
        from > 0 ? { loop: false, range: [clip.rigTime(from), clip.rigTime(clip.total)] } : before;
      // The runtime holds the definition it started. Keep a cut-specific
      // range and eye pose local to that playback, even after seeking.
      animations[index] = { ...take, play };
      try {
        actor.play(id, options);
      } finally {
        animations[index] = definition;
      }
    },
    update(dt) {
      const start = time;
      time += speed * dt;
      actor.update(speed ? Math.max(0, clip.rigTime(time) - clip.rigTime(start)) : dt);
    },
  });
  return {
    phase: player.phase,
    repeat: player.repeat,
    get state() {
      return byId(player.state.id);
    },
    get target() {
      return byId(player.target.id);
    },
    get transitioning() {
      return player.transitioning;
    },
    get laps() {
      return player.laps;
    },
    get clock() {
      return player.clock;
    },
    seek(id, seconds) {
      cut = null;
      player.seek(id, seconds);
    },
    change(id) {
      const from = byId(player.state.id);
      if (!cut && id !== from.id && from.enter && player.clock < from.enter + from.hold) {
        const held = player.clock >= from.enter;
        const recovery = from.finishBlink?.(player.clock);
        cut = { from, at: player.clock, held, elapsed: 0, lead: held ? 0.08 : 0, recovery };
      }
      player.change(id);
    },
    advance(dt, holdOnce = false) {
      if (cut) {
        if (cut.held) {
          // The atlas player also allows 80 ms to join a held pose.
          // Ease through the join without holding an identical frame.
          const lead = cut.lead;
          const ramp = (t) => (t < lead * 2 ? (t * t) / (4 * lead) : t - lead);
          const before = cut.elapsed;
          cut.elapsed += dt;
          dt = ramp(cut.elapsed) - ramp(before);
        } else {
          // A single gentle acceleration through the turn and the release.
          // Recomputing a deadline at the join used to snap the cuff down.
          const gain = 0.45 * Math.max(0, Math.min(1, (cut.at - 0.52) / 0.38));
          const rise = 0.12;
          const ramp = (t) => {
            const u = t / rise;
            return u < 1 ? rise * u ** 3 * (1 - u / 2) : t - rise / 2;
          };
          const before = cut.elapsed;
          cut.elapsed += dt;
          // Only the outgoing take gets the extra time.
          const left =
            speed && player.clock >= cut.from.enter + cut.from.hold
              ? Math.max(0, cut.from.total - player.clock)
              : Infinity;
          dt += gain * Math.min(ramp(cut.elapsed) - ramp(before), left / (1 + gain));
        }
      }
      player.advance(dt, holdOnce);
      if (cut && (player.state.id !== cut.from.id || !player.transitioning)) cut = null;
    },
  };
}

export function timedPlayer(raw, catalog) {
  const lookup = new Map(catalog.map((item) => [item.id, item]));
  const current = () => lookup.get(raw.state.id);
  return {
    change: raw.change,
    phase: raw.phase,
    get state() {
      return current();
    },
    get target() {
      return lookup.get(raw.target.id);
    },
    get transitioning() {
      return raw.transitioning;
    },
    get laps() {
      return raw.laps;
    },
    get clock() {
      return current().seconds(raw.clock);
    },
    seek(id, t) {
      raw.seek(id, lookup.get(id).rigTime(t));
    },
    advance(dt) {
      // Use the common player's own acceleration for a mid-lift interruption.
      // A one-shot requested to finish still runs on the reference clock.
      if (raw.transitioning && !raw.state.once) {
        raw.advance(dt);
        return;
      }
      const state = current(),
        t = state.seconds(raw.clock);
      const cap = state.once ? state.total : state.enter + state.hold;
      raw.advance(Math.max(0, state.rigTime(Math.min(cap, t + dt)) - raw.clock));
      const rest = t + dt - cap;
      if (rest > 1e-8) {
        // A loop resumes at the hold boundary, not at the start of the
        // lift. Account for the different rates on either side of the join.
        const next = current(),
          start = state.once ? 0 : next.enter;
        const laps = state.once ? 0 : Math.floor(rest / next.hold);
        raw.advance(
          laps * raw.state.hold +
            next.rigTime(start + rest - laps * next.hold) -
            next.rigTime(start),
        );
      }
    },
  };
}
