import { fitTimeline } from "../base/retarget.mjs";

export { fittingPlayer } from "../base/retarget.mjs";

// The studio, fallback sheet and live rig share the recorded change clips' framing.
export function codexCamera(height) {
  return { x: 0, y: 365, zoom: height / 790 };
}

// Keep the approved atlas clock even when no sequence images are packaged.
export function codexTimeline(base, clips, full = false) {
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
  return fitTimeline(base, clips, beats);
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
