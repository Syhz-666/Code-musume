// Adapt a private copy of the eight shared takes. All garment-specific
// beats stay in the outfit. A pose is always evaluated on a single clock.
export function fitTimeline(base, clips, beats) {
  const duration = (id) => (clips[id] ? clips[id].frames / clips[id].fps : 0);
  return base.map((spec) => {
    const { id } = spec;
    const enter = duration(id + "-enter"),
      hold = duration(id),
      exit = duration(id + "-exit");
    const total = enter + hold + exit;
    if (!hold || Boolean(enter) !== Boolean(spec.enter) || Boolean(exit) !== Boolean(spec.exit))
      throw Error("Incompatible reference " + id);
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

// Monotone keyed accents in seconds, with a common neutral pose at both ends.
export function fitGesture(catalog, rate = 60) {
  return function gesture(take, bone, channel, keys, index = 0) {
    const joint = take.bones[bone];
    const track = joint[channel],
      neutral = track[0].value;
    const { rigTime } = catalog.find((s) => s.id === take.name);
    const points = [
      [0, neutral[index]],
      ...keys.map(([n, v]) => [rigTime(n / rate), v]),
      [take.duration, neutral[index]],
    ];
    // Monotone cubics stop at a reversal, not at every drawing.
    const slopes = points.slice(1).map(([t, v], i) => (v - points[i][1]) / (t - points[i][0]));
    const speed = points.map((_, i) => {
      const a = slopes[i - 1],
        b = slopes[i];
      return a * b > 0 ? (2 * a * b) / (a + b) : 0;
    });
    joint[channel] = points.map(([time, position], i) => {
      const value = [...neutral];
      value[index] = position;
      if (!slopes[i]) return { time, value };
      const curve = value.flatMap((_, j) =>
        j === index
          ? [1 / 3, speed[i] / (3 * slopes[i]), 2 / 3, 1 - speed[i + 1] / (3 * slopes[i])]
          : [1 / 3, 0, 2 / 3, 1],
      );
      return { time, value, curve };
    });
  };
}

// Both agent outfits lift an open palm on the viewer's right for approval,
// and wave with the other hand. Reuse the complete hand and forearm drawings.
export function openPalms(data, sweeps) {
  const { animations, skins } = data.skeleton;
  const skin = skins[0].attachments;
  const clip = (id) => animations.find((a) => a.name === id);
  const wave = clip("notification"),
    ask = clip("waiting-permission");
  const raise = data.catalog.find((s) => s.id === ask.name);
  const { enter, hold, total } = raise;
  const arm =
    /^(clavicle|fold|arm|upperDepth|deltoid|forearm|elbowRim|bend|inside|depth|carpus|wrist|palm|(?:thumb|index|middle|ring|little)[123])\.[lr]$/;
  // Each hand mesh repeats the same few bone names across thousands of
  // vertex weights. Mirror each name only once per fitting.
  const mirrored = new Map();
  function opposite(id) {
    if (!mirrored.has(id))
      mirrored.set(
        id,
        id.replace(/\.[lr](?=-|$)/, (s) => (s === ".l" ? ".r" : ".l")),
      );
    return mirrored.get(id);
  }
  const channels = (obj, fn) =>
    Object.fromEntries(Object.entries(obj).map(([id, keys]) => [id, fn(keys, id)]));
  // Waiting is an open hand beside the shoulder. Use the shared raise through
  // its first crest and unwind it through the same drawings on release.
  // A cut must retrace that stretch as well, including the wrist turn.
  raise.releaseMap = [
    [0, total],
    [enter, enter + hold],
  ];
  const peak = 0.792;
  const reverse = (curve) => curve?.map((_, i) => 1 - curve[i + 2 - 4 * Math.floor((i % 4) / 2)]);
  const stretch = (keys, prop) => {
    const up = keys.filter((k) => k.time <= peak + 1e-7);
    const result = up.map((k) => ({ ...k, time: (k.time * enter) / peak }));
    const discrete = prop === "attachment";
    for (let i = up.length - 1; i >= (discrete ? 1 : 0); i--) {
      const time = total - ((total - enter - hold) * up[i].time) / peak;
      if (discrete) result.push({ time, name: up[i - 1].name });
      else result.push({ ...up[i], time, curve: reverse(up[i - 1]?.curve) });
    }
    return result;
  };
  for (const [id, track] of Object.entries(wave.bones)) {
    if (arm.test(id) && id.endsWith(".l")) ask.bones[id] = channels(track, stretch);
  }
  for (const [id, track] of Object.entries(wave.slots)) {
    if (/^(upper|fore|hand)\.l/.test(id)) ask.slots[id] = channels(track, stretch);
  }
  for (const id of ["upper.l", "fore.l"])
    ask.deform.base[id] = channels(wave.deform.base[id], stretch);
  // Let the palm relax a little between the lift and the next request.
  for (const [name, factor] of [
    ["wrist.l", 1],
    ["carpus.l", 0.5],
  ]) {
    const keys = ask.bones[name].rotate;
    const i = keys.findIndex((p) => p.time >= enter - 1e-6);
    const base = keys[i].value[0];
    keys.splice(
      i + 1,
      0,
      ...[
        [0.23, -3],
        [0.53, -1.5],
        [0.82, -3.4],
      ].map(([u, v]) => ({
        time: enter + u * hold,
        value: [base + factor * v],
        curve: [0.333, 0, 0.667, 1],
      })),
    );
    keys[i].curve = [0.333, 0, 0.667, 1];
  }
  // Mirror arm tracks in local space. Keep the asymmetric dress, hair,
  // face, torso and lower body in their original orientation.
  const mirrorTracks = (block, match, transform) => {
    const entries = Object.entries(block).filter(([id]) => match(id));
    for (const [id] of entries) delete block[id];
    for (const [id, track] of entries) block[opposite(id)] = transform(track, id);
  };
  mirrorTracks(
    wave.bones,
    (id) => arm.test(id),
    (track) =>
      channels(track, (keys, prop) =>
        keys.map((k) => ({
          ...k,
          value: k.value.map((v, i) =>
            prop === "rotate" || (prop === "translate" && i === 1) ? -v : v,
          ),
        })),
      ),
  );
  mirrorTracks(
    wave.slots,
    (id) => /^(upper|fore|hand)\.[lr]/.test(id),
    (track, id) => {
      if (id !== "hand.l") return track;
      return {
        attachment: track.attachment.map(({ time, name }) => {
          const target = opposite(name);
          if (!skin["hand.r"][target]) {
            const source = skin["hand.l"][name];
            skin["hand.r"][target] = {
              ...source,
              name: target,
              weights: source.weights.map((row) =>
                row.map(([bone, x, y, w]) => [opposite(bone), x, -y, w]),
              ),
            };
          }
          return { time, name: target };
        }),
      };
    },
  );
  // The two upper arms have different numbers of influences at the shoulder.
  // Match by vertex and local bone, never by a shared flattened array index.
  const deform = wave.deform.base;
  mirrorTracks(
    deform,
    (id) => /^(upper|fore)\.[lr]$/.test(id),
    (track, id) => {
      const to = opposite(id),
        weights = skin[id][id].weights;
      let offset = 0;
      const map = skin[to][to].weights.flatMap((row, j) => {
        const start = offset;
        offset += 2 * weights[j].length;
        return row.map(([bone]) => {
          const n = weights[j].findIndex(([from]) => opposite(from) === bone);
          return n < 0 ? -1 : start + 2 * n;
        });
      });
      return {
        [to]: track[id].map((k) => {
          const value = new Array(map.length * 2).fill(0);
          for (let j = 0; j < map.length; j++) {
            const index = map[j];
            if (index < 0) continue;
            value[2 * j] = k.value[index];
            value[2 * j + 1] = -k.value[index + 1];
          }
          return { ...k, value };
        }),
      };
    },
  );

  const finish = 1.586;
  const sweep = (keys) => {
    const start = keys.findIndex((k) => k.time === peak);
    const end = keys.findIndex((k) => k.time === finish);
    if (start < 0 || end <= start) return keys;
    const period = (finish - peak) / sweeps;
    const repeat = Array.from({ length: sweeps }, (_, i) =>
      keys.slice(start, end).map((k) => ({
        ...k,
        time: peak + i * period + (k.time - peak) / sweeps,
      })),
    );
    return [...keys.slice(0, start), ...repeat.flat(), ...keys.slice(end)];
  };
  for (const [id, tracks] of Object.entries(wave.bones))
    if (arm.test(id) && id.endsWith(".r")) wave.bones[id] = channels(tracks, sweep);
  for (const id of ["upper.r", "fore.r"]) deform[id] = channels(deform[id], sweep);
  return { clip, wave, ask };
}
