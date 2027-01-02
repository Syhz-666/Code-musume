import { claudeTimeline } from "../../claude/timeline.mjs";
import { smooth } from "../../codex/garment.mjs";
import { codexTimeline } from "../../codex/timeline.mjs";
import { routes } from "./routes.mjs";

// Close, fully down, release and open on each fitting's playback clock.
// The second Codex dip only goes part way. Read its actual tracks too.
const blinks = {
  default: [
    [3.207, 3.552, 3.748, 4.147],
    [7.178, 7.589, 7.698, 8.102],
  ],
  claude: [[117 / 24, 123 / 24, 137 / 24, 145 / 24]],
  codex: [
    [164 / 60, 168 / 60, 171.8 / 60, 176 / 60],
    [326 / 60, 333 / 60, 334 / 60, 336 / 60],
  ],
};
const lead = { blossom: 0.285, cascade: 0.31, unfold: 0.27, unwind: 0.23 };
const broochClose = 1.1,
  handoff = 0.12;
const eyelid =
  /^(arc-out|arc-crest|arc-in|lid|lower|lash-depth|wing|glint|canthus|fan|flick|crease|crease-glow)\./;
const identity = (t) => t;

export function idleClocks(data, timings) {
  const idle = data.catalog.filter((a) => a.id === "idle");
  return {
    default: { ...idle[0], rigTime: identity, seconds: identity },
    codex: codexTimeline(idle, timings.codex, true)[0],
    claude: claudeTimeline(idle, timings.claude)[0],
  };
}

// Presets exercise the same continuous handoff as an arbitrary live time.
export function triggerTime(id, entry) {
  const { from } = routes[id];
  const [start, closed, release, open] = blinks[from][0];
  switch (entry) {
    case "breath":
      return { default: 2.2, claude: 1.36, codex: 1.55 }[from];
    case "closing":
      return start + (closed - start) * 0.58;
    case "closed":
      return (closed + release) / 2;
    case "opening":
      return release + (open - release) * 0.38;
    default:
      return 0;
  }
}

// A blink belongs to the outgoing idle. Keep only the eyelid, lash and
// highlight channels on that clock while the hands, gaze and spine take over.
// Negative lead-in keys preserve the cubic that straddles the cut.
function continueBlink(action, idle, clock, at, window) {
  const [, closed, release, open] = window;
  const merge = action.name === "unwind" && at < release;
  const arm = lead[action.name];
  // A hand on the brooch already calls for closed eyes. Join the two
  // closed poses instead of opening the eyes briefly between them.
  const lift = merge
    ? broochClose + handoff
    : Math.min(release - at, Math.max(arm, closed - at + 0.13));
  const finish = merge ? broochClose : Math.max(arm, lift + open - release);
  const pivot = Math.max(at, closed);
  // Stretch or shorten only the closed hold. Retain every closing and
  // opening key, including the ones on either side of the cut.
  function elapsed(t) {
    if (t <= pivot || at >= release) return t - at;
    if (t >= release) return lift + t - release;
    const u = (t - pivot) / (release - pivot);
    return (1 - u) * (pivot - at) + u * lift;
  }
  const carried = { ...action };
  // When the trigger falls just before the lids lift, the outgoing half
  // of the blend must also stay closed. Keep breathing on its own clock.
  const source = merge ? { ...idle } : idle;
  for (const group of ["bones", "slots"]) {
    carried[group] = { ...action[group] };
    if (merge) source[group] = { ...idle[group] };
    for (const [key, track] of Object.entries(idle[group])) {
      if (!eyelid.test(key)) continue;
      const shifted = {};
      if (merge) source[group][key] = {};
      for (const [channel, keys] of Object.entries(track)) {
        shifted[channel] = keys.map((k) => ({ ...k, time: elapsed(clock.seconds(k.time)) }));
        if (merge) {
          source[group][key][channel] = shifted[channel].map((k) => ({
            ...k,
            time: clock.rigTime(at + k.time),
          }));
        }
      }
      carried[group][key] = shifted;
    }
  }
  return { carried, source, finish };
}

// Cue an outgoing pose without advancing its clock a second time during
// the mix. Only the private animation reference is borrowed for play().
// The garment fitter samples the same "idle" clock for Codex silk.
function cue(actor, take, name, phase, mix) {
  const list = actor.data.skeleton.animations;
  const index = list.findIndex((a) => a.name === name);
  const normal = list[index];
  const play = phase ? { range: [phase, take.duration] } : undefined;
  list[index] = { ...take, name, play };
  try {
    actor.play(name, { loop: false, speed: phase ? 0 : 1, mix });
  } finally {
    list[index] = normal;
  }
}

export function entryPlayer(actor, clocks) {
  const takes = Object.fromEntries(actor.data.skeleton.animations.map((a) => [a.name, a]));
  const idle = { default: takes.defaultIdle, claude: takes.idle, codex: takes.codexIdle };
  let cut;
  function begin(id, phase) {
    const { from } = routes[id],
      clock = clocks[from];
    const start = clock.seconds(phase);
    const window = blinks[from].find(([a, , , d]) => a <= start && start < d);
    const upcoming = blinks[from].find(([a]) => a > start);
    return {
      id,
      phase,
      start,
      clock,
      idle: idle[from],
      before: (upcoming?.[0] ?? clock.total) - start,
      blink: window && continueBlink(takes[id], idle[from], clock, start, window),
    };
  }
  return (id, t, phase) => {
    const duration = lead[id];
    if (phase && t < broochClose + handoff) {
      if (cut?.id !== id || cut.phase !== phase) cut = begin(id, phase);
      const { start, clock, idle, before, blink } = cut;
      if (t <= 0) {
        cue(actor, idle, "idle", 0, 0);
        actor.update(t === 0 ? phase : clock.rigTime(Math.max(0, start + t)));
        return;
      }
      if (t < duration) {
        // Continue breathing as the weight transfers, braking before a
        // not-yet-started blink or a wrap to the next idle loop.
        const step = before >= duration ? t : t >= 2 * before ? before : t - (t * t) / (4 * before);
        const time = clock.rigTime(start + step);
        cue(actor, blink?.source ?? idle, "idle", time, 0);
        cue(actor, blink?.carried ?? takes[id], id, 0, t / smooth(0, duration, t));
        actor.update(t);
        return;
      }
      if (blink && t < blink.finish + handoff) {
        const w = smooth(blink.finish, blink.finish + handoff, t);
        if (w > 0) {
          cue(actor, blink.carried, id, t, 0);
          actor.play(id, { loop: false, mix: t / w });
        } else cue(actor, blink.carried, id, 0, 0);
        actor.update(t);
        return;
      }
    }
    actor.play(id, { loop: false, mix: 0 });
    actor.update(t);
  };
}
