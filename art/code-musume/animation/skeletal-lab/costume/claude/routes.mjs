// Cues are numbered in the approved 24 Hz cell sheets. Keep the name of
// each direction separate from either garment, especially at a shared stop.
export const outfits = { default: "居家睡衣", claude: "Claude Code", codex: "Codex" };
export const routes = {
  blossom: {
    from: "default",
    to: "claude",
    title: "轻触领花",
    beats: [
      [0, "待机"],
      [9, "抬手"],
      [23, "轻触领口"],
      [39, "微光"],
      [51, "领花"],
      [57, "换袖"],
      [59, "抬腕"],
      [66, "展裙"],
      [69, "换靴"],
      [76, "落掌"],
      [91, "收势"],
    ],
  },
  unwind: {
    from: "claude",
    to: "default",
    title: "闭眼收裙",
    beats: [
      [0, "待机"],
      [8, "抬手"],
      [18, "扶住领花"],
      [26, "闭眼"],
      [36, "绕发"],
      [48, "换袖"],
      [52, "收裙"],
      [59, "脱靴"],
      [67, "轻呼吸"],
      [81, "松手"],
      [92, "收势"],
    ],
  },
  unfold: {
    from: "codex",
    to: "claude",
    title: "拢袖绽放",
    beats: [
      [0, "待机"],
      [10, "拢袖"],
      [19, "合掌"],
      [29, "侧倾"],
      [41, "掌心亮起"],
      [48, "展开"],
      [50, "换靴"],
      [66, "裙摆扬起"],
      [84, "放手"],
      [96, "收势"],
    ],
  },
  cascade: {
    from: "claude",
    to: "codex",
    title: "抬腕展袖",
    beats: [
      [0, "待机"],
      [13, "抬腕"],
      [25, "托掌"],
      [32, "发饰消散"],
      [43, "垂袖展开"],
      [51, "裙裾铺开"],
      [61, "落定"],
      [73, "放手"],
      [91, "收势"],
    ],
  },
};
export const rate = 60;
export const hold = 18;
export const order = ["blossom", "cascade", "unfold", "unwind"];
export const label = (id) => `${outfits[routes[id].from]} → ${outfits[routes[id].to]}`;
export function readings({ forms, changes }) {
  const { columns, cellWidth, cellHeight } = forms[0];
  return Object.fromEntries(
    Object.entries(routes).map(([id, { from, to }]) => {
      const clip = changes[`${from}-to-${to}`];
      if (!clip?.image || clip.fps !== 24) throw Error(`Missing Claude reference for ${id}`);
      const seconds = clip.frames / clip.fps;
      // Include the endpoint. The two 99-frame takes end halfway through a
      // display tick. The last interval is half a tick, not another cel.
      return [
        id,
        { ...clip, columns, cellWidth, cellHeight, seconds, last: Math.ceil(seconds * rate) },
      ];
    }),
  );
}
export const timeAt = (clip, index) => Math.min(clip.seconds, index / rate);

export function nextTake(id, pending, mode) {
  const { from, to } = routes[id];
  const link = (destination) =>
    order.find((key) => routes[key].from === to && routes[key].to === destination);
  if (pending) {
    const start = routes[pending].from;
    return to === start ? pending : (link(start) ?? link("claude"));
  }
  if (mode === "once") return null;
  if (mode === "pair") return link(from);
  return order[(order.indexOf(id) + 1) % order.length];
}
