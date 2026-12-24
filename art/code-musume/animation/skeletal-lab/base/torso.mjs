// Bind the interchangeable-outfit torso to v1.20.0's weighted neck and
// trunk. The two meshes share a row at the base of the neck. Register both
// against the same painting so that row stays continuous when nodding.
const width = 1061,
  height = 1482;
// The v1.20 neck and torso use coordinates from the original body atlas.
// Anchor height to the skeleton, leaving room below the waist for a rounded
// pelvis. The side silhouette comes from the new painting, not shirt folds.
const stations = [
  [242, 111],
  [294, 246],
  [314, 295],
  [326, 314],
  [338, 339],
  [355, 387],
  [440, 574],
  [505, 681],
  [615, 948],
  [680, 1114],
  [745, 1370],
];
function ease(start, end, y) {
  const t = Math.min(1, Math.max(0, (y - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
function torsoUV(x, y) {
  let i = 1;
  while (i < stations.length - 1 && y > stations[i][0]) i++;
  const [y0, v0] = stations[i - 1],
    [y1, v1] = stations[i];
  const v = v0 + ((v1 - v0) * (y - y0)) / (y1 - y0);
  // Smooth across the shoulder joint instead of pinching the surface
  // at each row of the old armhole. The centres differ in each drawing.
  const axis = 448.5 - 7.5 * ease(314, 350, y);
  const mid = 527 - 5 * ease(300, 355, y) - 4 * ease(360, 560, y);
  const scale =
    2.28 -
    0.13 * ease(294, 314, y) +
    0.53 * ease(315, 355, y) -
    0.57 * ease(355, 463, y) -
    0.21 * ease(458, 620, y);
  return [(mid + (x - axis) * scale) / width, v / height];
}

export function installTorso(rig, png) {
  const skin = rig.skeleton.skins[0].attachments;
  rig.images.torso = png;
  for (const id of ["neck", "top"]) {
    const mesh = skin[id][id];
    const uvs = [];
    for (let i = 0; i < mesh.uvs.length; i += 2) {
      const x = mesh.uvs[i] * mesh.width;
      const y = mesh.uvs[i + 1] * mesh.height;
      uvs.push(...torsoUV(x, y));
    }
    skin[id][id] = { ...mesh, path: "torso", width, height, uvs };
  }
  delete rig.images["throat-tone"];
}
