/*! MIT License

Copyright (c) 2026 iamgatz and Bone 2D contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
 */
//#region vendor/bone-2d/src/core/ids.ts
var ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
/** Short random id. Unique enough for a single document; not cryptographically meaningful. */
function uid() {
	const bytes = /* @__PURE__ */ new Uint8Array(9);
	if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
	else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
	let s = "";
	for (let i = 0; i < bytes.length; i++) s += ALPHABET[bytes[i] % 36];
	return s;
}
/** "bone" -> "bone2" -> "bone3" ... avoiding every name in `taken`. */
function uniqueName(base, taken) {
	const set = taken instanceof Set ? taken : new Set(taken);
	if (!set.has(base)) return base;
	const m = /^(.*?)(\d+)$/.exec(base);
	const stem = m ? m[1] : base;
	let n = m ? parseInt(m[2], 10) + 1 : 2;
	while (set.has(stem + n)) n++;
	return stem + n;
}
//#endregion
//#region vendor/bone-2d/src/core/model.ts
var INHERIT_MODES = [
	"normal",
	"onlyTranslation",
	"noRotationOrReflection",
	"noScale",
	"noScaleOrReflection"
];
var BLEND_MODES = [
	"normal",
	"additive",
	"multiply",
	"screen"
];
var SEQUENCE_MODES = [
	"hold",
	"once",
	"loop",
	"pingpong",
	"onceReverse",
	"loopReverse",
	"pingpongReverse"
];
/** Number of vertices of a polygon (or number of points of a path) attachment. */
function polygonVertexCount(p) {
	return p.weights ? p.weights.length : p.vertices.length >> 1;
}
var DEFAULT_CLIPPING_COLOR = [
	.808,
	.227,
	.227,
	1
];
var DEFAULT_BOUNDING_BOX_COLOR = [
	.38,
	.94,
	0,
	1
];
var DEFAULT_POINT_COLOR = [
	.945,
	.945,
	0,
	1
];
var DEFAULT_PATH_COLOR = [
	1,
	.5,
	0,
	1
];
var TRANSFORM_PROPS = [
	"rotate",
	"x",
	"y",
	"scaleX",
	"scaleY",
	"shearY"
];
var PATH_POSITION_MODES = ["fixed", "percent"];
var PATH_SPACING_MODES = [
	"length",
	"fixed",
	"percent",
	"proportional"
];
var PATH_ROTATE_MODES = [
	"tangent",
	"chain",
	"chainScale"
];
var PHYSICS_PARAMS = [
	"inertia",
	"strength",
	"damping",
	"mass",
	"wind",
	"gravity",
	"mix"
];
var BONE_PROPS = [
	"rotate",
	"translate",
	"translatex",
	"translatey",
	"scale",
	"scalex",
	"scaley",
	"shear",
	"shearx",
	"sheary"
];
function newBone(partial) {
	return {
		id: uid(),
		parent: null,
		length: 0,
		x: 0,
		y: 0,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		shearX: 0,
		shearY: 0,
		inherit: "normal",
		color: [
			.6,
			.6,
			.6,
			1
		],
		skinRequired: false,
		hidden: false,
		locked: false,
		...partial
	};
}
function newSlot(partial) {
	return {
		id: uid(),
		color: [
			1,
			1,
			1,
			1
		],
		dark: null,
		attachment: null,
		blend: "normal",
		hidden: false,
		...partial
	};
}
function newSkin(name) {
	return {
		id: uid(),
		name,
		attachments: {},
		bones: [],
		constraints: []
	};
}
function newAnimation(name, duration = 1) {
	return {
		id: uid(),
		name,
		duration,
		bones: {},
		slots: {},
		ik: {},
		transform: {},
		slider: {},
		path: {},
		physics: {},
		deform: {},
		drawOrder: [],
		events: []
	};
}
/** Fills fields that older project files lack. Safe to call repeatedly. */
function migrateProject(p) {
	p.format = "bone2d";
	for (const doc of [p.skeleton, ...p.others ?? []]) for (const a of doc.animations) {
		if (!a.transform) a.transform = {};
		if (!a.slider) a.slider = {};
		if (!a.path) a.path = {};
		if (!a.physics) a.physics = {};
	}
	return p;
}
//#endregion
//#region vendor/bone-2d/src/core/curve.ts
/** Cached polylines: curve array -> per channel Float64Array(2 * (BEZIER_SEGMENTS + 1)) of (x,y) pairs in 0..1. */
var polyCache = /* @__PURE__ */ new WeakMap();
/** Builds the polyline for one normalized bezier (x1,y1,x2,y2) the way Spine's CurveTimeline.setBezier does. */
function buildBezierPolyline(cx1, cy1, cx2, cy2) {
	const out = /* @__PURE__ */ new Float64Array(22);
	const tmpx = (-cx1 * 2 + cx2) * .03;
	const tmpy = (-cy1 * 2 + cy2) * .03;
	const dddx = ((cx1 - cx2) * 3 + 1) * .006;
	const dddy = ((cy1 - cy2) * 3 + 1) * .006;
	let ddx = tmpx * 2 + dddx;
	let ddy = tmpy * 2 + dddy;
	let dx = cx1 * .3 + tmpx + dddx * .16666667;
	let dy = cy1 * .3 + tmpy + dddy * .16666667;
	let x = dx;
	let y = dy;
	out[0] = 0;
	out[1] = 0;
	for (let i = 2; i < 20; i += 2) {
		out[i] = x;
		out[i + 1] = y;
		dx += ddx;
		dy += ddy;
		ddx += dddx;
		ddy += dddy;
		x += dx;
		y += dy;
	}
	out[20] = 1;
	out[21] = 1;
	return out;
}
function polylineFor(curve, channel) {
	let list = polyCache.get(curve);
	if (!list) {
		list = [];
		polyCache.set(curve, list);
	}
	let p = list[channel];
	if (!p) {
		const i = channel * 4;
		p = buildBezierPolyline(curve[i], curve[i + 1], curve[i + 2], curve[i + 3]);
		list[channel] = p;
	}
	return p;
}
/** Evaluates a normalized polyline: returns y for the given x in 0..1. */
function evalPolyline(poly, x) {
	const n = poly.length;
	for (let i = 2; i < n; i += 2) if (poly[i] >= x) {
		const x0 = poly[i - 2];
		const y0 = poly[i - 1];
		const dx = poly[i] - x0;
		return dx > 0 ? y0 + (x - x0) / dx * (poly[i + 1] - y0) : poly[i + 1];
	}
	return poly[n - 1];
}
/** y (0..1 progress) for a normalized bezier channel at time progress u. */
function evalBezierChannel(curve, channel, u) {
	return evalPolyline(polylineFor(curve, channel), u);
}
function findKeyIndex(keys, time) {
	let lo = 0;
	let hi = keys.length - 1;
	let idx = -1;
	while (lo <= hi) {
		const mid = lo + hi >> 1;
		if (keys[mid].time <= time) {
			idx = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return idx;
}
/** Progress (0..1) of `time` between keys i and i+1 after applying the key's curve for `channel`. */
function segmentProgress(curve, channel, u) {
	if (curve === void 0) return u;
	if (curve === "stepped") return 0;
	return evalBezierChannel(curve, channel, u);
}
/**
* Samples a keyframe timeline. Returns false when `time` is before the first key (the caller then keeps the setup value).
* `out` receives one number per channel.
*/
function sampleKeys(keys, time, out) {
	const i = findKeyIndex(keys, time);
	if (i < 0) return false;
	const k = keys[i];
	const n = k.value.length;
	if (i === keys.length - 1 || k.curve === "stepped") {
		for (let c = 0; c < n; c++) out[c] = k.value[c];
		return true;
	}
	const k2 = keys[i + 1];
	const dt = k2.time - k.time;
	const u = dt > 0 ? (time - k.time) / dt : 0;
	for (let c = 0; c < n; c++) {
		const p = segmentProgress(k.curve, c, u);
		out[c] = k.value[c] + (k2.value[c] - k.value[c]) * p;
	}
	return true;
}
/** Linear progress between two scalar keys for deform-style timelines (single shared curve = channel 0). */
function deformProgress(k, u) {
	return segmentProgress(k.curve, 0, u);
}
//#endregion
//#region vendor/bone-2d/src/core/folders.ts
/** An order of a folder's slots made complete: only slots of the folder, each once, the ones left out after the rest in setup order. */
function completeFolderOrder(setup, order) {
	const members = new Set(setup);
	const out = [];
	const seen = /* @__PURE__ */ new Set();
	for (const id of order) if (members.has(id) && !seen.has(id)) {
		out.push(id);
		seen.add(id);
	}
	for (const id of setup) if (!seen.has(id)) out.push(id);
	return out;
}
/** Removes the slots that no longer exist from the folders and drops the folders left empty; returns the ids of the folders dropped. */
function pruneFolders(doc) {
	const gone = [];
	if (!doc.drawOrderFolders) return gone;
	const slots = new Set(doc.slots.map((s) => s.id));
	const claimed = /* @__PURE__ */ new Set();
	doc.drawOrderFolders = doc.drawOrderFolders.filter((f) => {
		f.slots = f.slots.filter((s) => slots.has(s) && !claimed.has(s) && !!claimed.add(s));
		if (f.slots.length) return true;
		gone.push(f.id);
		return false;
	});
	if (!doc.drawOrderFolders.length) delete doc.drawOrderFolders;
	for (const a of doc.animations) {
		if (!a.drawOrderFolder) continue;
		for (const id of gone) delete a.drawOrderFolder[id];
		if (!Object.keys(a.drawOrderFolder).length) delete a.drawOrderFolder;
	}
	return gone;
}
//#endregion
//#region vendor/bone-2d/src/core/sequence.ts
/**
* The sequence index at `time` for the keys of a timeline (the official SequenceTimeline): -1 before the first key, else the key's
* index moved on by the time since the key (one step per `delay` seconds) in the key's mode.
*/
function sequenceIndexAt(keys, time, count) {
	if (!keys.length || time < keys[0].time) return -1;
	let at = 0;
	for (let i = 0; i < keys.length; i++) if (keys[i].time <= time) at = i;
	const key = keys[at];
	let index = key.index;
	if (key.mode === "hold") return index;
	index += (time - key.time) / key.delay + 1e-5 | 0;
	switch (key.mode) {
		case "once": return Math.min(count - 1, index);
		case "loop": return index % count;
		case "pingpong": {
			const n = (count << 1) - 2;
			index = n === 0 ? 0 : index % n;
			return index >= count ? n - index : index;
		}
		case "onceReverse": return Math.max(count - 1 - index, 0);
		case "loopReverse": return count - 1 - index % count;
		case "pingpongReverse": {
			const n = (count << 1) - 2;
			index = n === 0 ? 0 : (index + count - 1) % n;
			return index >= count ? n - index : index;
		}
	}
}
var isSequenceMode = (v) => SEQUENCE_MODES.includes(v);
/** A sequence key from anything: a mode that is not known is hold, a negative or fractional index is made whole, a delay is never negative. */
function cleanSequenceKey(k) {
	const num = (v, fallback) => typeof v === "number" && Number.isFinite(v) ? v : fallback;
	return {
		time: Math.max(0, num(k.time, 0)),
		mode: isSequenceMode(k.mode) ? k.mode : "hold",
		index: Math.max(0, Math.trunc(num(k.index, 0))),
		delay: Math.max(0, num(k.delay, 0))
	};
}
/** A whole, in-range sequence from anything (a count of at least 1, a setup frame inside it). */
function cleanSequence(s) {
	const int = (v, fallback, min, max) => typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.trunc(v))) : fallback;
	const count = int(s?.count, 1, 1, 1e4);
	return {
		count,
		start: int(s?.start, 1, 0, 1e6),
		digits: int(s?.digits, 0, 0, 9),
		setupIndex: int(s?.setupIndex, 0, 0, count - 1)
	};
}
//#endregion
//#region vendor/bone-2d/src/core/animate.ts
/** Applies an animation (bone, slot, IK, deform, draw order timelines) to a skeleton pose at a given time. */
var tmp = [
	0,
	0,
	0,
	0,
	0,
	0,
	0
];
var clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
/** The attachment whose deform timelines move an attachment: itself, or the source of a linked mesh that shares it. */
function deformOwner(skeleton, att) {
	return skeleton.data.deformSource.get(att) ?? att;
}
/**
* The slots a deform timeline of `att` (which belongs to `slot`) moves: the slot while it shows `att` or a linked mesh that follows
* its deform, and the slots that show such a linked mesh while the source sits in another slot (Spine's `timelineSlots`).
*/
function deformSlots(skeleton, slot, att) {
	const out = [];
	const shows = (s) => {
		const cur = skeleton.slotAttachment(s);
		return !!cur && deformOwner(skeleton, cur) === att;
	};
	if (shows(slot)) out.push(slot);
	for (const index of skeleton.data.deformFollowers.get(att) ?? []) {
		const other = skeleton.slots[index];
		if (other && other !== slot && other.bone.active && shows(other)) out.push(other);
	}
	return out;
}
/**
* Spine's RGBA / RGBA2 timeline applied on top of the current pose (sliders): the light color (and the dark one for two-color
* keys) moves towards the sampled value by `alpha`. Spine clamps colors to 0..1 (Color.set / Color.add).
*/
function mixColor(slot, v, alpha, dark) {
	if (alpha === 1) slot.color = [
		clamp01(v[0]),
		clamp01(v[1]),
		clamp01(v[2]),
		clamp01(v[3])
	];
	else for (let j = 0; j < 4; j++) slot.color[j] = clamp01(slot.color[j] + (v[j] - slot.color[j]) * alpha);
	if (!dark || !slot.dark) return;
	if (alpha === 1) slot.dark = [
		clamp01(v[4]),
		clamp01(v[5]),
		clamp01(v[6])
	];
	else for (let j = 0; j < 3; j++) slot.dark[j] = clamp01(slot.dark[j] + (v[4 + j] - slot.dark[j]) * alpha);
}
/** The constraints a physics timeline writes to: its own constraint, or every one that is driven globally for this parameter. */
function physicsTargets(skeleton, id, param) {
	if (id === "*") return skeleton.physicsConstraints.filter((c) => c.active && c.data.global[param]);
	const c = skeleton.physicsById(id);
	return c && c.active ? [c] : [];
}
/**
* Spine's physics reset timeline: restarts the simulation of the constraints that have a reset key in (lastTime, time]. The
* caller owns the time (a looping animation passes the two parts of a wrap separately). A key at the very start of an animation
* counts when `lastTime` is before it, which is what Spine does when an animation starts (it begins at -1).
*/
function applyPhysicsResets(skeleton, anim, lastTime, time) {
	for (const cid in anim.physics ?? {}) {
		if (!anim.physics[cid].reset?.some((k) => k.time > lastTime && k.time <= time)) continue;
		if (cid === "*") for (const c of skeleton.physicsConstraints) c.active && c.reset();
		else {
			const c = skeleton.physicsById(cid);
			if (c && c.active) c.reset();
		}
	}
}
/** Last key time of an animation (or 0). */
function animationEndTime(anim) {
	let end = 0;
	const scan = (keys) => {
		if (keys && keys.length) end = Math.max(end, keys[keys.length - 1].time);
	};
	for (const id in anim.bones) {
		const t = anim.bones[id];
		for (const p of BONE_PROPS) scan(t[p]);
	}
	for (const id in anim.slots) {
		const t = anim.slots[id];
		scan(t.attachment);
		scan(t.rgba);
		scan(t.rgba2);
	}
	for (const skin of Object.values(anim.sequence ?? {})) for (const slot of Object.values(skin)) for (const keys of Object.values(slot)) scan(keys);
	for (const id in anim.ik) scan(anim.ik[id]);
	for (const id in anim.transform ?? {}) scan(anim.transform[id]);
	for (const id in anim.slider ?? {}) {
		scan(anim.slider[id].time);
		scan(anim.slider[id].mix);
	}
	for (const id in anim.path ?? {}) {
		scan(anim.path[id].position);
		scan(anim.path[id].spacing);
		scan(anim.path[id].mix);
	}
	for (const id in anim.physics ?? {}) for (const p of [...PHYSICS_PARAMS, "reset"]) scan(anim.physics[id][p]);
	for (const skin in anim.deform) for (const slot in anim.deform[skin]) for (const att in anim.deform[skin][slot]) scan(anim.deform[skin][slot][att]);
	scan(anim.drawOrder);
	for (const id in anim.drawOrderFolder ?? {}) scan(anim.drawOrderFolder[id]);
	scan(anim.events);
	return end;
}
/**
* The draw order folder timelines: the slots of each folder with keys take the order of the key in force, among the seats they hold in the
* draw order the full timeline left (before the first key, setup order). What Spine's DrawOrderFolderTimeline does.
*/
function applyDrawOrderFolders(skeleton, anim, time) {
	const timelines = anim.drawOrderFolder;
	if (!timelines) return;
	for (const f of skeleton.data.folders ?? []) {
		const keys = timelines[f.id];
		if (!keys?.length) continue;
		const members = f.slots.map((i) => skeleton.slots[i]);
		const i = findKeyIndex(keys, time);
		const arrangement = i < 0 ? members : completeFolderOrder(members.map((m) => m.data.id), keys[i].order).map((id) => skeleton.slotById(id));
		const seats = new Set(members);
		let next = 0;
		const out = skeleton.drawOrder.slice();
		for (let seat = 0; seat < out.length && next < arrangement.length; seat++) if (seats.has(out[seat])) out[seat] = arrangement[next++];
		skeleton.drawOrder = out;
	}
}
/** The draw order of the last draw-order key at or before `time`, then the order inside the draw-order folders. */
function applyDrawOrder(skeleton, anim, time) {
	const i = anim.drawOrder.length ? findKeyIndex(anim.drawOrder, time) : -1;
	if (i >= 0) {
		const order = [];
		const seen = /* @__PURE__ */ new Set();
		for (const sid of anim.drawOrder[i].order) {
			const s = skeleton.slotById(sid);
			if (s && !seen.has(s)) {
				order.push(s);
				seen.add(s);
			}
		}
		for (const s of skeleton.slots) if (!seen.has(s)) order.push(s);
		skeleton.drawOrder = order;
	}
	applyDrawOrderFolders(skeleton, anim, time);
}
/** Poses `skeleton` for `anim` at `time` starting from the setup pose. Does not compute world transforms. */
function applyAnimation(skeleton, anim, time) {
	skeleton.setToSetupPose();
	if (!anim) return;
	for (const boneId in anim.bones) {
		const bone = skeleton.boneById(boneId);
		if (!bone || !bone.active) continue;
		const tl = anim.bones[boneId];
		const d = bone.data;
		if (tl.rotate && tl.rotate.length && sampleKeys(tl.rotate, time, tmp)) bone.rotation = d.rotation + tmp[0];
		if (tl.translate && tl.translate.length && sampleKeys(tl.translate, time, tmp)) {
			bone.x = d.x + tmp[0];
			bone.y = d.y + tmp[1];
		}
		if (tl.scale && tl.scale.length && sampleKeys(tl.scale, time, tmp)) {
			bone.scaleX = d.scaleX * tmp[0];
			bone.scaleY = d.scaleY * tmp[1];
		}
		if (tl.shear && tl.shear.length && sampleKeys(tl.shear, time, tmp)) {
			bone.shearX = d.shearX + tmp[0];
			bone.shearY = d.shearY + tmp[1];
		}
		if (tl.translatex?.length && sampleKeys(tl.translatex, time, tmp)) bone.x = d.x + tmp[0];
		if (tl.translatey?.length && sampleKeys(tl.translatey, time, tmp)) bone.y = d.y + tmp[0];
		if (tl.scalex?.length && sampleKeys(tl.scalex, time, tmp)) bone.scaleX = d.scaleX * tmp[0];
		if (tl.scaley?.length && sampleKeys(tl.scaley, time, tmp)) bone.scaleY = d.scaleY * tmp[0];
		if (tl.shearx?.length && sampleKeys(tl.shearx, time, tmp)) bone.shearX = d.shearX + tmp[0];
		if (tl.sheary?.length && sampleKeys(tl.sheary, time, tmp)) bone.shearY = d.shearY + tmp[0];
	}
	for (const slotId in anim.slots) {
		const slot = skeleton.slotById(slotId);
		if (!slot || !slot.bone.active) continue;
		const tl = anim.slots[slotId];
		if (tl.attachment && tl.attachment.length) {
			const i = findKeyIndex(tl.attachment, time);
			if (i >= 0) slot.attachmentName = tl.attachment[i].name;
		}
		if (tl.rgba && tl.rgba.length && sampleKeys(tl.rgba, time, tmp)) slot.color = [
			clamp01(tmp[0]),
			clamp01(tmp[1]),
			clamp01(tmp[2]),
			clamp01(tmp[3])
		];
		if (tl.rgba2 && tl.rgba2.length && sampleKeys(tl.rgba2, time, tmp)) {
			slot.color = [
				clamp01(tmp[0]),
				clamp01(tmp[1]),
				clamp01(tmp[2]),
				clamp01(tmp[3])
			];
			if (slot.dark) slot.dark = [
				clamp01(tmp[4]),
				clamp01(tmp[5]),
				clamp01(tmp[6])
			];
		}
	}
	for (const cid in anim.ik) {
		const c = skeleton.ikById(cid);
		const keys = anim.ik[cid];
		if (!c || !c.active || !keys.length) continue;
		if (sampleKeys(keys, time, tmp)) {
			c.mix = tmp[0];
			c.softness = tmp[1];
			const k = keys[findKeyIndex(keys, time)];
			c.bendDirection = k.bendPositive ? 1 : -1;
			c.compress = k.compress;
			c.stretch = k.stretch;
		}
	}
	for (const cid in anim.transform ?? {}) {
		const c = skeleton.transformById(cid);
		const keys = anim.transform[cid];
		if (!c || !c.active || !keys.length) continue;
		if (sampleKeys(keys, time, tmp)) c.mix = [
			tmp[0],
			tmp[1],
			tmp[2],
			tmp[3],
			tmp[4],
			tmp[5]
		];
	}
	for (const cid in anim.slider ?? {}) {
		const c = skeleton.sliderById(cid);
		if (!c || !c.active) continue;
		const tl = anim.slider[cid];
		if (tl.time?.length && sampleKeys(tl.time, time, tmp)) c.time = tmp[0];
		if (tl.mix?.length && sampleKeys(tl.mix, time, tmp)) c.mix = tmp[0];
	}
	for (const cid in anim.path ?? {}) {
		const c = skeleton.pathById(cid);
		if (!c || !c.active) continue;
		const tl = anim.path[cid];
		if (tl.position?.length && sampleKeys(tl.position, time, tmp)) c.position = tmp[0];
		if (tl.spacing?.length && sampleKeys(tl.spacing, time, tmp)) c.spacing = tmp[0];
		if (tl.mix?.length && sampleKeys(tl.mix, time, tmp)) c.mix = [
			tmp[0],
			tmp[1],
			tmp[2]
		];
	}
	for (const cid in anim.physics ?? {}) {
		const tl = anim.physics[cid];
		for (const p of PHYSICS_PARAMS) {
			const keys = tl[p];
			if (!keys?.length || !sampleKeys(keys, time, tmp)) continue;
			for (const c of physicsTargets(skeleton, cid, p)) c.setParam(p, tmp[0]);
		}
	}
	applyDrawOrder(skeleton, anim, time);
	for (const skinId in anim.deform) {
		const skin = skeleton.data.skinById.get(skinId);
		if (!skin) continue;
		for (const slotId in anim.deform[skinId]) {
			const slot = skeleton.slotById(slotId);
			if (!slot || !slot.bone.active) continue;
			const perAtt = anim.deform[skinId][slotId];
			for (const attName in perAtt) {
				const keys = perAtt[attName];
				if (!keys.length) continue;
				const att = skin.attachments[slot.data.index]?.get(attName);
				if (!att || skeleton.data.deformSource.has(att)) continue;
				const out = sampleDeform(keys, time);
				if (!out) continue;
				for (const target of deformSlots(skeleton, slot, att)) target.deform = out;
			}
		}
	}
	applySequences(skeleton, anim, time, false);
}
/**
* The sequence timelines of an animation: the frame of the slot's current picture sequence. `onto` is a slider applying the animation over
* the current pose: before the first key it leaves the frame as it is, otherwise it is the setup frame (-1).
*/
function applySequences(skeleton, anim, time, onto) {
	for (const skinId in anim.sequence ?? {}) {
		const skin = skeleton.data.skinById.get(skinId);
		if (!skin) continue;
		for (const slotId in anim.sequence[skinId]) {
			const slot = skeleton.slotById(slotId);
			if (!slot || !slot.bone.active) continue;
			const perAtt = anim.sequence[skinId][slotId];
			for (const attName in perAtt) {
				const keys = perAtt[attName];
				const att = skin.attachments[slot.data.index]?.get(attName);
				if (!keys.length || !att || att !== skeleton.slotAttachment(slot) || att.kind !== "region" && att.kind !== "mesh" || !att.src.sequence) continue;
				const i = sequenceIndexAt(keys, time, att.src.sequence.count);
				if (i >= 0 || !onto) slot.sequenceIndex = i;
			}
		}
	}
}
/**
* Applies `anim` on top of the CURRENT pose (Spine's `MixFrom.current`), the way a slider does: values blend from where
* they are towards the animation by `alpha`, or are added when `additive`. Bones are edited through their applied local
* transform, so `bone.modifyLocal()` has to be called first (the slider does). Events are ignored.
*/
function applyAnimationOnto(skeleton, anim, time, alpha, additive, loop) {
	if (loop && anim.duration !== 0) time %= anim.duration;
	for (const boneId in anim.bones) {
		const bone = skeleton.boneById(boneId);
		if (!bone || !bone.active) continue;
		const tl = anim.bones[boneId];
		const d = bone.data;
		if (tl.rotate?.length && sampleKeys(tl.rotate, time, tmp)) bone.arotation += (additive ? tmp[0] : tmp[0] + d.rotation - bone.arotation) * alpha;
		if (tl.translate?.length && sampleKeys(tl.translate, time, tmp)) {
			bone.ax += (additive ? tmp[0] : d.x + tmp[0] - bone.ax) * alpha;
			bone.ay += (additive ? tmp[1] : d.y + tmp[1] - bone.ay) * alpha;
		}
		const scaled = (cur, setup, v) => {
			if (alpha === 1 && !additive) return v;
			if (additive) return cur + (v - setup) * alpha;
			const b = Math.abs(cur) * Math.sign(v);
			return b + (v - b) * alpha;
		};
		if (tl.scale?.length && sampleKeys(tl.scale, time, tmp)) {
			bone.ascaleX = scaled(bone.ascaleX, d.scaleX, tmp[0] * d.scaleX);
			bone.ascaleY = scaled(bone.ascaleY, d.scaleY, tmp[1] * d.scaleY);
		}
		if (tl.shear?.length && sampleKeys(tl.shear, time, tmp)) {
			bone.ashearX += (additive ? tmp[0] : d.shearX + tmp[0] - bone.ashearX) * alpha;
			bone.ashearY += (additive ? tmp[1] : d.shearY + tmp[1] - bone.ashearY) * alpha;
		}
		if (tl.translatex?.length && sampleKeys(tl.translatex, time, tmp)) bone.ax += (additive ? tmp[0] : d.x + tmp[0] - bone.ax) * alpha;
		if (tl.translatey?.length && sampleKeys(tl.translatey, time, tmp)) bone.ay += (additive ? tmp[0] : d.y + tmp[0] - bone.ay) * alpha;
		if (tl.scalex?.length && sampleKeys(tl.scalex, time, tmp)) bone.ascaleX = scaled(bone.ascaleX, d.scaleX, tmp[0] * d.scaleX);
		if (tl.scaley?.length && sampleKeys(tl.scaley, time, tmp)) bone.ascaleY = scaled(bone.ascaleY, d.scaleY, tmp[0] * d.scaleY);
		if (tl.shearx?.length && sampleKeys(tl.shearx, time, tmp)) bone.ashearX += (additive ? tmp[0] : d.shearX + tmp[0] - bone.ashearX) * alpha;
		if (tl.sheary?.length && sampleKeys(tl.sheary, time, tmp)) bone.ashearY += (additive ? tmp[0] : d.shearY + tmp[0] - bone.ashearY) * alpha;
	}
	for (const slotId in anim.slots) {
		const slot = skeleton.slotById(slotId);
		if (!slot || !slot.bone.active) continue;
		const tl = anim.slots[slotId];
		if (tl.attachment?.length) {
			const i = findKeyIndex(tl.attachment, time);
			if (i >= 0 && tl.attachment[i].name !== slot.attachmentName) {
				const before = skeleton.slotAttachment(slot);
				slot.attachmentName = tl.attachment[i].name;
				const after = skeleton.slotAttachment(slot);
				if (!(!!before && !!after && before !== after && deformOwner(skeleton, before) === deformOwner(skeleton, after))) slot.deform = [];
				slot.sequenceIndex = -1;
			}
		}
		if (tl.rgba?.length && sampleKeys(tl.rgba, time, tmp)) mixColor(slot, tmp, alpha, false);
		if (tl.rgba2?.length && sampleKeys(tl.rgba2, time, tmp)) mixColor(slot, tmp, alpha, true);
	}
	for (const cid in anim.ik) {
		const c = skeleton.ikById(cid);
		const keys = anim.ik[cid];
		if (!c || !c.active || !keys.length) continue;
		if (sampleKeys(keys, time, tmp)) {
			c.mix += (tmp[0] - c.mix) * alpha;
			c.softness += (tmp[1] - c.softness) * alpha;
			const k = keys[findKeyIndex(keys, time)];
			c.bendDirection = k.bendPositive ? 1 : -1;
			c.compress = k.compress;
			c.stretch = k.stretch;
		}
	}
	for (const cid in anim.transform ?? {}) {
		const c = skeleton.transformById(cid);
		const keys = anim.transform[cid];
		if (!c || !c.active || !keys.length) continue;
		if (sampleKeys(keys, time, tmp)) for (let j = 0; j < 6; j++) c.mix[j] += (additive ? tmp[j] : tmp[j] - c.mix[j]) * alpha;
	}
	for (const cid in anim.slider ?? {}) {
		const c = skeleton.sliderById(cid);
		if (!c || !c.active) continue;
		const tl = anim.slider[cid];
		if (tl.time?.length && sampleKeys(tl.time, time, tmp)) c.time += (additive ? tmp[0] : tmp[0] - c.time) * alpha;
		if (tl.mix?.length && sampleKeys(tl.mix, time, tmp)) c.mix += (additive ? tmp[0] : tmp[0] - c.mix) * alpha;
	}
	for (const cid in anim.path ?? {}) {
		const c = skeleton.pathById(cid);
		if (!c || !c.active) continue;
		const tl = anim.path[cid];
		if (tl.position?.length && sampleKeys(tl.position, time, tmp)) c.position += (additive ? tmp[0] : tmp[0] - c.position) * alpha;
		if (tl.spacing?.length && sampleKeys(tl.spacing, time, tmp)) c.spacing += (tmp[0] - c.spacing) * alpha;
		if (tl.mix?.length && sampleKeys(tl.mix, time, tmp)) for (let j = 0; j < 3; j++) c.mix[j] += (additive ? tmp[j] : tmp[j] - c.mix[j]) * alpha;
	}
	for (const cid in anim.physics ?? {}) {
		const tl = anim.physics[cid];
		for (const p of PHYSICS_PARAMS) {
			const keys = tl[p];
			if (!keys?.length || !sampleKeys(keys, time, tmp)) continue;
			const add = additive && (p === "wind" || p === "gravity");
			for (const c of physicsTargets(skeleton, cid, p)) {
				const cur = c.getParam(p);
				c.setParam(p, cur + (add ? tmp[0] : tmp[0] - cur) * alpha);
			}
		}
	}
	applyDrawOrder(skeleton, anim, time);
	for (const skinId in anim.deform) {
		const skin = skeleton.data.skinById.get(skinId);
		if (!skin) continue;
		for (const slotId in anim.deform[skinId]) {
			const slot = skeleton.slotById(slotId);
			if (!slot || !slot.bone.active) continue;
			const perAtt = anim.deform[skinId][slotId];
			for (const attName in perAtt) {
				const keys = perAtt[attName];
				if (!keys.length) continue;
				const att = skin.attachments[slot.data.index]?.get(attName);
				if (!att || att.kind !== "mesh" && att.kind !== "path" || skeleton.data.deformSource.has(att)) continue;
				const out = sampleDeform(keys, time);
				if (!out || out.length !== att.deformLength) continue;
				for (const target of deformSlots(skeleton, slot, att)) target.deform = (target.deform.length === att.deformLength ? target.deform : new Array(att.deformLength).fill(0)).map((c, i) => c + (additive ? out[i] : out[i] - c) * alpha);
			}
		}
	}
	applySequences(skeleton, anim, time, true);
}
/** Interpolates per vertex deform deltas. Returns null before the first key. */
function sampleDeform(keys, time) {
	const i = findKeyIndex(keys, time);
	if (i < 0) return null;
	const k = keys[i];
	if (i === keys.length - 1 || k.curve === "stepped") return k.value.slice();
	const k2 = keys[i + 1];
	const dt = k2.time - k.time;
	const p = deformProgress(k, dt > 0 ? (time - k.time) / dt : 0);
	const n = Math.max(k.value.length, k2.value.length);
	const out = new Array(n);
	for (let j = 0; j < n; j++) {
		const a = k.value[j] ?? 0;
		const b = k2.value[j] ?? 0;
		out[j] = a + (b - a) * p;
	}
	return out;
}
/** Events whose time lies in (from, to]. Handles looping by the caller. */
function eventsBetween(anim, from, to) {
	return anim.events.filter((e) => e.time > from && e.time <= to);
}
//#endregion
//#region vendor/bone-2d/src/core/boneorder.ts
/** The bones with every parent before its children; otherwise the order they came in. */
function parentFirst(bones) {
	const out = [];
	const placed = /* @__PURE__ */ new Set();
	const byId = new Map(bones.map((b) => [b.id, b]));
	const visit = (b, depth) => {
		if (placed.has(b.id) || depth > bones.length) return;
		const parent = b.parent ? byId.get(b.parent) : void 0;
		if (parent) visit(parent, depth + 1);
		placed.add(b.id);
		out.push(b);
	};
	for (const b of bones) visit(b, 0);
	return out;
}
//#endregion
//#region node_modules/robust-predicates/esm/util.js
var epsilon = 11102230246251565e-32;
var splitter = 134217729;
var resulterrbound = 3.000000000000001 * epsilon;
function sum(elen, e, flen, f, h) {
	let Q, Qnew, hh, bvirt;
	let enow = e[0];
	let fnow = f[0];
	let eindex = 0;
	let findex = 0;
	if (fnow > enow === fnow > -enow) {
		Q = enow;
		enow = e[++eindex];
	} else {
		Q = fnow;
		fnow = f[++findex];
	}
	let hindex = 0;
	if (eindex < elen && findex < flen) {
		if (fnow > enow === fnow > -enow) {
			Qnew = enow + Q;
			hh = Q - (Qnew - enow);
			enow = e[++eindex];
		} else {
			Qnew = fnow + Q;
			hh = Q - (Qnew - fnow);
			fnow = f[++findex];
		}
		Q = Qnew;
		if (hh !== 0) h[hindex++] = hh;
		while (eindex < elen && findex < flen) {
			if (fnow > enow === fnow > -enow) {
				Qnew = Q + enow;
				bvirt = Qnew - Q;
				hh = Q - (Qnew - bvirt) + (enow - bvirt);
				enow = e[++eindex];
			} else {
				Qnew = Q + fnow;
				bvirt = Qnew - Q;
				hh = Q - (Qnew - bvirt) + (fnow - bvirt);
				fnow = f[++findex];
			}
			Q = Qnew;
			if (hh !== 0) h[hindex++] = hh;
		}
	}
	while (eindex < elen) {
		Qnew = Q + enow;
		bvirt = Qnew - Q;
		hh = Q - (Qnew - bvirt) + (enow - bvirt);
		enow = e[++eindex];
		Q = Qnew;
		if (hh !== 0) h[hindex++] = hh;
	}
	while (findex < flen) {
		Qnew = Q + fnow;
		bvirt = Qnew - Q;
		hh = Q - (Qnew - bvirt) + (fnow - bvirt);
		fnow = f[++findex];
		Q = Qnew;
		if (hh !== 0) h[hindex++] = hh;
	}
	if (Q !== 0 || hindex === 0) h[hindex++] = Q;
	return hindex;
}
function estimate(elen, e) {
	let Q = e[0];
	for (let i = 1; i < elen; i++) Q += e[i];
	return Q;
}
function vec(n) {
	return new Float64Array(n);
}
//#endregion
//#region node_modules/robust-predicates/esm/orient2d.js
var ccwerrboundA = (3 + 16 * epsilon) * epsilon;
var ccwerrboundB = (2 + 12 * epsilon) * epsilon;
var ccwerrboundC = (9 + 64 * epsilon) * epsilon * epsilon;
var B = vec(4);
var C1 = vec(8);
var C2 = vec(12);
var D = vec(16);
var u$2 = vec(4);
function orient2dadapt(ax, ay, bx, by, cx, cy, detsum) {
	let acxtail, acytail, bcxtail, bcytail;
	let bvirt, c, ahi, alo, bhi, blo, _i, _j, _0, s1, s0, t1, t0, u3;
	const acx = ax - cx;
	const bcx = bx - cx;
	const acy = ay - cy;
	const bcy = by - cy;
	s1 = acx * bcy;
	c = splitter * acx;
	ahi = c - (c - acx);
	alo = acx - ahi;
	c = splitter * bcy;
	bhi = c - (c - bcy);
	blo = bcy - bhi;
	s0 = alo * blo - (s1 - ahi * bhi - alo * bhi - ahi * blo);
	t1 = acy * bcx;
	c = splitter * acy;
	ahi = c - (c - acy);
	alo = acy - ahi;
	c = splitter * bcx;
	bhi = c - (c - bcx);
	blo = bcx - bhi;
	t0 = alo * blo - (t1 - ahi * bhi - alo * bhi - ahi * blo);
	_i = s0 - t0;
	bvirt = s0 - _i;
	B[0] = s0 - (_i + bvirt) + (bvirt - t0);
	_j = s1 + _i;
	bvirt = _j - s1;
	_0 = s1 - (_j - bvirt) + (_i - bvirt);
	_i = _0 - t1;
	bvirt = _0 - _i;
	B[1] = _0 - (_i + bvirt) + (bvirt - t1);
	u3 = _j + _i;
	bvirt = u3 - _j;
	B[2] = _j - (u3 - bvirt) + (_i - bvirt);
	B[3] = u3;
	let det = estimate(4, B);
	let errbound = ccwerrboundB * detsum;
	if (det >= errbound || -det >= errbound) return det;
	bvirt = ax - acx;
	acxtail = ax - (acx + bvirt) + (bvirt - cx);
	bvirt = bx - bcx;
	bcxtail = bx - (bcx + bvirt) + (bvirt - cx);
	bvirt = ay - acy;
	acytail = ay - (acy + bvirt) + (bvirt - cy);
	bvirt = by - bcy;
	bcytail = by - (bcy + bvirt) + (bvirt - cy);
	if (acxtail === 0 && acytail === 0 && bcxtail === 0 && bcytail === 0) return det;
	errbound = ccwerrboundC * detsum + resulterrbound * Math.abs(det);
	det += acx * bcytail + bcy * acxtail - (acy * bcxtail + bcx * acytail);
	if (det >= errbound || -det >= errbound) return det;
	s1 = acxtail * bcy;
	c = splitter * acxtail;
	ahi = c - (c - acxtail);
	alo = acxtail - ahi;
	c = splitter * bcy;
	bhi = c - (c - bcy);
	blo = bcy - bhi;
	s0 = alo * blo - (s1 - ahi * bhi - alo * bhi - ahi * blo);
	t1 = acytail * bcx;
	c = splitter * acytail;
	ahi = c - (c - acytail);
	alo = acytail - ahi;
	c = splitter * bcx;
	bhi = c - (c - bcx);
	blo = bcx - bhi;
	t0 = alo * blo - (t1 - ahi * bhi - alo * bhi - ahi * blo);
	_i = s0 - t0;
	bvirt = s0 - _i;
	u$2[0] = s0 - (_i + bvirt) + (bvirt - t0);
	_j = s1 + _i;
	bvirt = _j - s1;
	_0 = s1 - (_j - bvirt) + (_i - bvirt);
	_i = _0 - t1;
	bvirt = _0 - _i;
	u$2[1] = _0 - (_i + bvirt) + (bvirt - t1);
	u3 = _j + _i;
	bvirt = u3 - _j;
	u$2[2] = _j - (u3 - bvirt) + (_i - bvirt);
	u$2[3] = u3;
	const C1len = sum(4, B, 4, u$2, C1);
	s1 = acx * bcytail;
	c = splitter * acx;
	ahi = c - (c - acx);
	alo = acx - ahi;
	c = splitter * bcytail;
	bhi = c - (c - bcytail);
	blo = bcytail - bhi;
	s0 = alo * blo - (s1 - ahi * bhi - alo * bhi - ahi * blo);
	t1 = acy * bcxtail;
	c = splitter * acy;
	ahi = c - (c - acy);
	alo = acy - ahi;
	c = splitter * bcxtail;
	bhi = c - (c - bcxtail);
	blo = bcxtail - bhi;
	t0 = alo * blo - (t1 - ahi * bhi - alo * bhi - ahi * blo);
	_i = s0 - t0;
	bvirt = s0 - _i;
	u$2[0] = s0 - (_i + bvirt) + (bvirt - t0);
	_j = s1 + _i;
	bvirt = _j - s1;
	_0 = s1 - (_j - bvirt) + (_i - bvirt);
	_i = _0 - t1;
	bvirt = _0 - _i;
	u$2[1] = _0 - (_i + bvirt) + (bvirt - t1);
	u3 = _j + _i;
	bvirt = u3 - _j;
	u$2[2] = _j - (u3 - bvirt) + (_i - bvirt);
	u$2[3] = u3;
	const C2len = sum(C1len, C1, 4, u$2, C2);
	s1 = acxtail * bcytail;
	c = splitter * acxtail;
	ahi = c - (c - acxtail);
	alo = acxtail - ahi;
	c = splitter * bcytail;
	bhi = c - (c - bcytail);
	blo = bcytail - bhi;
	s0 = alo * blo - (s1 - ahi * bhi - alo * bhi - ahi * blo);
	t1 = acytail * bcxtail;
	c = splitter * acytail;
	ahi = c - (c - acytail);
	alo = acytail - ahi;
	c = splitter * bcxtail;
	bhi = c - (c - bcxtail);
	blo = bcxtail - bhi;
	t0 = alo * blo - (t1 - ahi * bhi - alo * bhi - ahi * blo);
	_i = s0 - t0;
	bvirt = s0 - _i;
	u$2[0] = s0 - (_i + bvirt) + (bvirt - t0);
	_j = s1 + _i;
	bvirt = _j - s1;
	_0 = s1 - (_j - bvirt) + (_i - bvirt);
	_i = _0 - t1;
	bvirt = _0 - _i;
	u$2[1] = _0 - (_i + bvirt) + (bvirt - t1);
	u3 = _j + _i;
	bvirt = u3 - _j;
	u$2[2] = _j - (u3 - bvirt) + (_i - bvirt);
	u$2[3] = u3;
	return D[sum(C2len, C2, 4, u$2, D) - 1];
}
function orient2d(ax, ay, bx, by, cx, cy) {
	const detleft = (ay - cy) * (bx - cx);
	const detright = (ax - cx) * (by - cy);
	const det = detleft - detright;
	const detsum = Math.abs(detleft + detright);
	if (Math.abs(det) >= ccwerrboundA * detsum) return det;
	return -orient2dadapt(ax, ay, bx, by, cx, cy, detsum);
}
(7 + 56 * epsilon) * epsilon;
(3 + 28 * epsilon) * epsilon;
(26 + 288 * epsilon) * epsilon * epsilon;
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(8);
vec(8);
vec(8);
vec(4);
vec(8);
vec(8);
vec(16);
vec(12);
vec(192);
vec(192);
(10 + 96 * epsilon) * epsilon;
(4 + 48 * epsilon) * epsilon;
(44 + 576 * epsilon) * epsilon * epsilon;
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(8);
vec(8);
vec(8);
vec(8);
vec(8);
vec(8);
vec(8);
vec(8);
vec(8);
vec(4);
vec(4);
vec(4);
vec(8);
vec(16);
vec(16);
vec(16);
vec(32);
vec(32);
vec(48);
vec(64);
vec(1152);
vec(1152);
(16 + 224 * epsilon) * epsilon;
(5 + 72 * epsilon) * epsilon;
(71 + 1408 * epsilon) * epsilon * epsilon;
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(4);
vec(24);
vec(24);
vec(24);
vec(24);
vec(24);
vec(24);
vec(24);
vec(24);
vec(24);
vec(24);
vec(1152);
vec(1152);
vec(1152);
vec(1152);
vec(1152);
vec(2304);
vec(2304);
vec(3456);
vec(5760);
vec(8);
vec(8);
vec(8);
vec(16);
vec(24);
vec(48);
vec(48);
vec(96);
vec(192);
vec(384);
vec(384);
vec(384);
vec(768);
vec(96);
vec(96);
vec(96);
vec(1152);
//#endregion
//#region node_modules/delaunator/index.js
var EPSILON = Math.pow(2, -52);
var EDGE_STACK = /* @__PURE__ */ new Uint32Array(512);
/** @template {ArrayLike<number>} T */
var Delaunator = class Delaunator {
	/**
	* Constructs a delaunay triangulation object given an array of points (`[x, y]` by default).
	* `getX` and `getY` are optional functions of the form `(point) => value` for custom point formats.
	*
	* @template P
	* @param {P[]} points
	* @param {(p: P) => number} [getX]
	* @param {(p: P) => number} [getY]
	*/
	static from(points, getX = defaultGetX, getY = defaultGetY) {
		const n = points.length;
		const coords = new Float64Array(n * 2);
		for (let i = 0; i < n; i++) {
			const p = points[i];
			coords[2 * i] = getX(p);
			coords[2 * i + 1] = getY(p);
		}
		return new Delaunator(coords);
	}
	/**
	* Constructs a delaunay triangulation object given an array of point coordinates of the form:
	* `[x0, y0, x1, y1, ...]` (use a typed array for best performance). Duplicate points are skipped.
	*
	* @param {T} coords
	*/
	constructor(coords) {
		const n = coords.length >> 1;
		if (n > 0 && typeof coords[0] !== "number") throw new Error("Expected coords to contain numbers.");
		this.coords = coords;
		const maxTriangles = Math.max(2 * n - 5, 0);
		/** @private */ this._triangles = new Uint32Array(maxTriangles * 3);
		/** @private */ this._halfedges = new Int32Array(maxTriangles * 3);
		/** @private */ this._hashSize = Math.ceil(Math.sqrt(n));
		/** @private */ this._hullPrev = new Uint32Array(n);
		/** @private */ this._hullNext = new Uint32Array(n);
		/** @private */ this._hullTri = new Uint32Array(n);
		/** @private */ this._hullHash = new Int32Array(this._hashSize);
		/** @private */ this._ids = new Uint32Array(n);
		/** @private */ this._dists = new Float64Array(n);
		/** @private */ this.trianglesLen = 0;
		/** @private */ this._cx = 0;
		/** @private */ this._cy = 0;
		/** @private */ this._hullStart = 0;
		/** A `Uint32Array` array of indices that reference points on the convex hull of the input data, counter-clockwise. */
		this.hull = this._triangles;
		/** A `Uint32Array` array of triangle vertex indices (each group of three numbers forms a triangle). All triangles are directed counterclockwise. */
		this.triangles = this._triangles;
		/**
		* A `Int32Array` array of triangle half-edge indices that allows you to traverse the triangulation.
		* `i`-th half-edge in the array corresponds to vertex `triangles[i]` the half-edge is coming from.
		* `halfedges[i]` is the index of a twin half-edge in an adjacent triangle (or `-1` for outer half-edges on the convex hull).
		*/
		this.halfedges = this._halfedges;
		this.update();
	}
	/**
	* Updates the triangulation if you modified `delaunay.coords` values in place, avoiding expensive memory allocations.
	* Useful for iterative relaxation algorithms such as Lloyd's.
	*/
	update() {
		const { coords, _hullPrev: hullPrev, _hullNext: hullNext, _hullTri: hullTri, _hullHash: hullHash } = this;
		const n = coords.length >> 1;
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		for (let i = 0; i < n; i++) {
			const x = coords[2 * i];
			const y = coords[2 * i + 1];
			if (x < minX) minX = x;
			if (y < minY) minY = y;
			if (x > maxX) maxX = x;
			if (y > maxY) maxY = y;
			this._ids[i] = i;
		}
		const cx = (minX + maxX) / 2;
		const cy = (minY + maxY) / 2;
		let i0 = 0, i1 = 0, i2 = 0;
		for (let i = 0, minDist = Infinity; i < n; i++) {
			const d = dist(cx, cy, coords[2 * i], coords[2 * i + 1]);
			if (d < minDist) {
				i0 = i;
				minDist = d;
			}
		}
		const i0x = coords[2 * i0];
		const i0y = coords[2 * i0 + 1];
		for (let i = 0, minDist = Infinity; i < n; i++) {
			if (i === i0) continue;
			const d = dist(i0x, i0y, coords[2 * i], coords[2 * i + 1]);
			if (d < minDist && d > 0) {
				i1 = i;
				minDist = d;
			}
		}
		let i1x = coords[2 * i1];
		let i1y = coords[2 * i1 + 1];
		let minRadius = Infinity;
		for (let i = 0; i < n; i++) {
			if (i === i0 || i === i1) continue;
			const r = circumradius(i0x, i0y, i1x, i1y, coords[2 * i], coords[2 * i + 1]);
			if (r < minRadius) {
				i2 = i;
				minRadius = r;
			}
		}
		let i2x = coords[2 * i2];
		let i2y = coords[2 * i2 + 1];
		if (minRadius === Infinity) {
			for (let i = 0; i < n; i++) this._dists[i] = coords[2 * i] - coords[0] || coords[2 * i + 1] - coords[1];
			quicksort(this._ids, this._dists, 0, n - 1);
			const hull = new Uint32Array(n);
			let j = 0;
			for (let i = 0, d0 = -Infinity; i < n; i++) {
				const id = this._ids[i];
				const d = this._dists[id];
				if (d > d0) {
					hull[j++] = id;
					d0 = d;
				}
			}
			this.hull = hull.subarray(0, j);
			this.triangles = /* @__PURE__ */ new Uint32Array(0);
			this.halfedges = /* @__PURE__ */ new Int32Array(0);
			return;
		}
		if (orient2d(i0x, i0y, i1x, i1y, i2x, i2y) < 0) {
			const i = i1;
			const x = i1x;
			const y = i1y;
			i1 = i2;
			i1x = i2x;
			i1y = i2y;
			i2 = i;
			i2x = x;
			i2y = y;
		}
		const center = circumcenter(i0x, i0y, i1x, i1y, i2x, i2y);
		this._cx = center.x;
		this._cy = center.y;
		for (let i = 0; i < n; i++) this._dists[i] = dist(coords[2 * i], coords[2 * i + 1], center.x, center.y);
		quicksort(this._ids, this._dists, 0, n - 1);
		this._hullStart = i0;
		let hullSize = 3;
		hullNext[i0] = hullPrev[i2] = i1;
		hullNext[i1] = hullPrev[i0] = i2;
		hullNext[i2] = hullPrev[i1] = i0;
		hullTri[i0] = 0;
		hullTri[i1] = 1;
		hullTri[i2] = 2;
		hullHash.fill(-1);
		hullHash[this._hashKey(i0x, i0y)] = i0;
		hullHash[this._hashKey(i1x, i1y)] = i1;
		hullHash[this._hashKey(i2x, i2y)] = i2;
		this.trianglesLen = 0;
		this._addTriangle(i0, i1, i2, -1, -1, -1);
		for (let k = 0, xp = 0, yp = 0; k < this._ids.length; k++) {
			const i = this._ids[k];
			const x = coords[2 * i];
			const y = coords[2 * i + 1];
			if (k > 0 && Math.abs(x - xp) <= EPSILON && Math.abs(y - yp) <= EPSILON) continue;
			xp = x;
			yp = y;
			if (i === i0 || i === i1 || i === i2) continue;
			let start = 0;
			for (let j = 0, key = this._hashKey(x, y); j < this._hashSize; j++) {
				start = hullHash[(key + j) % this._hashSize];
				if (start !== -1 && start !== hullNext[start]) break;
			}
			start = hullPrev[start];
			let e = start, q;
			while (q = hullNext[e], orient2d(x, y, coords[2 * e], coords[2 * e + 1], coords[2 * q], coords[2 * q + 1]) >= 0) {
				e = q;
				if (e === start) {
					e = -1;
					break;
				}
			}
			if (e === -1) continue;
			let t = this._addTriangle(e, i, hullNext[e], -1, -1, hullTri[e]);
			hullTri[i] = this._legalize(t + 2);
			hullTri[e] = t;
			hullSize++;
			let n = hullNext[e];
			while (q = hullNext[n], orient2d(x, y, coords[2 * n], coords[2 * n + 1], coords[2 * q], coords[2 * q + 1]) < 0) {
				t = this._addTriangle(n, i, q, hullTri[i], -1, hullTri[n]);
				hullTri[i] = this._legalize(t + 2);
				hullNext[n] = n;
				hullSize--;
				n = q;
			}
			if (e === start) while (q = hullPrev[e], orient2d(x, y, coords[2 * q], coords[2 * q + 1], coords[2 * e], coords[2 * e + 1]) < 0) {
				t = this._addTriangle(q, i, e, -1, hullTri[e], hullTri[q]);
				this._legalize(t + 2);
				hullTri[q] = t;
				hullNext[e] = e;
				hullSize--;
				e = q;
			}
			this._hullStart = hullPrev[i] = e;
			hullNext[e] = hullPrev[n] = i;
			hullNext[i] = n;
			hullHash[this._hashKey(x, y)] = i;
			hullHash[this._hashKey(coords[2 * e], coords[2 * e + 1])] = e;
		}
		this.hull = new Uint32Array(hullSize);
		for (let i = 0, e = this._hullStart; i < hullSize; i++) {
			this.hull[i] = e;
			e = hullNext[e];
		}
		this.triangles = this._triangles.subarray(0, this.trianglesLen);
		this.halfedges = this._halfedges.subarray(0, this.trianglesLen);
	}
	/**
	* Calculate an angle-based key for the edge hash used for advancing convex hull.
	*
	* @param {number} x
	* @param {number} y
	* @private
	*/
	_hashKey(x, y) {
		return Math.floor(pseudoAngle(x - this._cx, y - this._cy) * this._hashSize) % this._hashSize;
	}
	/**
	* Flip an edge in a pair of triangles if it doesn't satisfy the Delaunay condition.
	*
	* @param {number} a
	* @private
	*/
	_legalize(a) {
		const { _triangles: triangles, _halfedges: halfedges, coords } = this;
		let i = 0;
		let ar = 0;
		while (true) {
			const b = halfedges[a];
			const a0 = a - a % 3;
			ar = a0 + (a + 2) % 3;
			if (b === -1) {
				if (i === 0) break;
				a = EDGE_STACK[--i];
				continue;
			}
			const b0 = b - b % 3;
			const al = a0 + (a + 1) % 3;
			const bl = b0 + (b + 2) % 3;
			const p0 = triangles[ar];
			const pr = triangles[a];
			const pl = triangles[al];
			const p1 = triangles[bl];
			if (inCircle(coords[2 * p0], coords[2 * p0 + 1], coords[2 * pr], coords[2 * pr + 1], coords[2 * pl], coords[2 * pl + 1], coords[2 * p1], coords[2 * p1 + 1])) {
				triangles[a] = p1;
				triangles[b] = p0;
				const hbl = halfedges[bl];
				if (hbl === -1) {
					let e = this._hullStart;
					do {
						if (this._hullTri[e] === bl) {
							this._hullTri[e] = a;
							break;
						}
						e = this._hullPrev[e];
					} while (e !== this._hullStart);
				}
				this._link(a, hbl);
				this._link(b, halfedges[ar]);
				this._link(ar, bl);
				const br = b0 + (b + 1) % 3;
				if (i < EDGE_STACK.length) EDGE_STACK[i++] = br;
			} else {
				if (i === 0) break;
				a = EDGE_STACK[--i];
			}
		}
		return ar;
	}
	/**
	* Link two half-edges to each other.
	* @param {number} a
	* @param {number} b
	* @private
	*/
	_link(a, b) {
		this._halfedges[a] = b;
		if (b !== -1) this._halfedges[b] = a;
	}
	/**
	* Add a new triangle given vertex indices and adjacent half-edge ids.
	*
	* @param {number} i0
	* @param {number} i1
	* @param {number} i2
	* @param {number} a
	* @param {number} b
	* @param {number} c
	* @private
	*/
	_addTriangle(i0, i1, i2, a, b, c) {
		const t = this.trianglesLen;
		this._triangles[t] = i0;
		this._triangles[t + 1] = i1;
		this._triangles[t + 2] = i2;
		this._link(t, a);
		this._link(t + 1, b);
		this._link(t + 2, c);
		this.trianglesLen += 3;
		return t;
	}
};
/**
* Monotonically increases with real angle, but doesn't need expensive trigonometry.
*
* @param {number} dx
* @param {number} dy
*/
function pseudoAngle(dx, dy) {
	const p = dx / (Math.abs(dx) + Math.abs(dy));
	return (dy > 0 ? 3 - p : 1 + p) / 4;
}
/**
* Squared distance between two points.
*
* @param {number} ax
* @param {number} ay
* @param {number} bx
* @param {number} by
*/
function dist(ax, ay, bx, by) {
	const dx = ax - bx;
	const dy = ay - by;
	return dx * dx + dy * dy;
}
/**
* Check whether point P is inside a circle formed by points A, B, C.
*
* @param {number} ax
* @param {number} ay
* @param {number} bx
* @param {number} by
* @param {number} cx
* @param {number} cy
* @param {number} px
* @param {number} py
*/
function inCircle(ax, ay, bx, by, cx, cy, px, py) {
	const dx = ax - px;
	const dy = ay - py;
	const ex = bx - px;
	const ey = by - py;
	const fx = cx - px;
	const fy = cy - py;
	const ap = dx * dx + dy * dy;
	const bp = ex * ex + ey * ey;
	const cp = fx * fx + fy * fy;
	return dx * (ey * cp - bp * fy) - dy * (ex * cp - bp * fx) + ap * (ex * fy - ey * fx) < 0;
}
/**
* Squared radius of the circle formed by points A, B, C.
*
* @param {number} ax
* @param {number} ay
* @param {number} bx
* @param {number} by
* @param {number} cx
* @param {number} cy
*/
function circumradius(ax, ay, bx, by, cx, cy) {
	const dx = bx - ax;
	const dy = by - ay;
	const ex = cx - ax;
	const ey = cy - ay;
	const bl = dx * dx + dy * dy;
	const cl = ex * ex + ey * ey;
	const d = .5 / (dx * ey - dy * ex);
	const x = (ey * bl - dy * cl) * d;
	const y = (dx * cl - ex * bl) * d;
	return x * x + y * y;
}
/**
* Get coordinates of a circumcenter for points A, B, C.
*
* @param {number} ax
* @param {number} ay
* @param {number} bx
* @param {number} by
* @param {number} cx
* @param {number} cy
*/
function circumcenter(ax, ay, bx, by, cx, cy) {
	const dx = bx - ax;
	const dy = by - ay;
	const ex = cx - ax;
	const ey = cy - ay;
	const bl = dx * dx + dy * dy;
	const cl = ex * ex + ey * ey;
	const d = .5 / (dx * ey - dy * ex);
	return {
		x: ax + (ey * bl - dy * cl) * d,
		y: ay + (dx * cl - ex * bl) * d
	};
}
/**
* Sort points by distance via an array of point indices and an array of calculated distances.
*
* @param {Uint32Array} ids
* @param {Float64Array} dists
* @param {number} left
* @param {number} right
*/
function quicksort(ids, dists, left, right) {
	if (right - left <= 20) for (let i = left + 1; i <= right; i++) {
		const temp = ids[i];
		const tempDist = dists[temp];
		let j = i - 1;
		while (j >= left && dists[ids[j]] > tempDist) ids[j + 1] = ids[j--];
		ids[j + 1] = temp;
	}
	else {
		const median = left + right >> 1;
		let i = left + 1;
		let j = right;
		swap(ids, median, i);
		if (dists[ids[left]] > dists[ids[right]]) swap(ids, left, right);
		if (dists[ids[i]] > dists[ids[right]]) swap(ids, i, right);
		if (dists[ids[left]] > dists[ids[i]]) swap(ids, left, i);
		const temp = ids[i];
		const tempDist = dists[temp];
		while (true) {
			do
				i++;
			while (dists[ids[i]] < tempDist);
			do
				j--;
			while (dists[ids[j]] > tempDist);
			if (j < i) break;
			swap(ids, i, j);
		}
		ids[left + 1] = ids[j];
		ids[j] = temp;
		if (right - i + 1 >= j - left) {
			quicksort(ids, dists, i, right);
			quicksort(ids, dists, left, j - 1);
		} else {
			quicksort(ids, dists, left, j - 1);
			quicksort(ids, dists, i, right);
		}
	}
}
/**
* @param {Uint32Array} arr
* @param {number} i
* @param {number} j
*/
function swap(arr, i, j) {
	const tmp = arr[i];
	arr[i] = arr[j];
	arr[j] = tmp;
}
/** @param {[number, number]} p */
function defaultGetX(p) {
	return p[0];
}
/** @param {[number, number]} p */
function defaultGetY(p) {
	return p[1];
}
//#endregion
//#region vendor/bone-2d/src/core/math.ts
/** Small math helpers shared by core, renderer and editor. Angles are degrees, y axis points up (Spine convention). */
/**
* Spine's `MathUtils.PI`: a float32 pi. The official runtimes convert degrees with it (radDeg = 180 / PI), so using the
* same constants keeps knife-edge cases identical (e.g. a folded two-bone IK sits exactly on a ±180° wrap).
*/
var SPINE_PI = 3.1415927;
var DEG2RAD = SPINE_PI / 180;
var RAD2DEG = 180 / SPINE_PI;
var INV_PI2 = 1 / (SPINE_PI * 2);
var EPS = 1e-5;
EPS * EPS;
function clamp(v, min, max) {
	return v < min ? min : v > max ? max : v;
}
function atan2Deg(y, x) {
	return Math.atan2(y, x) * RAD2DEG;
}
function signum(v) {
	return v > 0 ? 1 : v < 0 ? -1 : 0;
}
/** Squared distance from point p to segment ab. */
function distToSegmentSq(px, py, ax, ay, bx, by) {
	const dx = bx - ax;
	const dy = by - ay;
	const l2 = dx * dx + dy * dy;
	let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l2;
	t = clamp(t, 0, 1);
	const x = ax + dx * t - px;
	const y = ay + dy * t - py;
	return x * x + y * y;
}
function pointInPolygon(px, py, poly) {
	let inside = false;
	const n = poly.length / 2;
	for (let i = 0, j = n - 1; i < n; j = i++) {
		const xi = poly[i * 2], yi = poly[i * 2 + 1];
		const xj = poly[j * 2], yj = poly[j * 2 + 1];
		if (yi > py !== yj > py && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}
//#endregion
//#region vendor/bone-2d/src/core/constrain.ts
var cross = (p, a, b, c) => (p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[b * 2 + 1] - p[a * 2 + 1]) * (p[c * 2] - p[a * 2]);
/** Twice the area under which three points count as being on one line. */
var ON_LINE = 1e-9;
/** The open segments a-b and c-d cross at a point that is inside both (touching at an end or sharing a vertex does not count). */
function segmentsCross(p, a, b, c, d) {
	if (a === c || a === d || b === c || b === d) return false;
	const side = (x, y, z) => {
		const s = cross(p, x, y, z);
		return Math.abs(s) > ON_LINE ? s : 0;
	};
	const d1 = side(a, b, c);
	const d2 = side(a, b, d);
	const d3 = side(c, d, a);
	const d4 = side(c, d, b);
	return (d1 > 0 && d2 < 0 || d1 < 0 && d2 > 0) && (d3 > 0 && d4 < 0 || d3 < 0 && d4 > 0);
}
/** Vertices (other than a and b) that lie on the segment a-b, nearest to a first. */
function onSegment(p, n, a, b) {
	const dx = p[b * 2] - p[a * 2];
	const dy = p[b * 2 + 1] - p[a * 2 + 1];
	const len2 = dx * dx + dy * dy;
	if (len2 === 0) return [];
	const found = [];
	for (let i = 0; i < n; i++) {
		if (i === a || i === b) continue;
		const t = ((p[i * 2] - p[a * 2]) * dx + (p[i * 2 + 1] - p[a * 2 + 1]) * dy) / len2;
		if (t <= 1e-9 || t >= 1 - 1e-9) continue;
		if (Math.abs(cross(p, a, b, i)) / Math.sqrt(len2) < 1e-6) found.push([t, i]);
	}
	return found.sort((x, y) => x[0] - y[0]).map((f) => f[1]);
}
function constrainTriangles(points, triangles, constraints) {
	const n = points.length >> 1;
	const key = (a, b) => a < b ? a * n + b : b * n + a;
	const tris = [];
	const alive = [];
	const edge = /* @__PURE__ */ new Map();
	const link = (t) => {
		const v = tris[t];
		for (let k = 0; k < 3; k++) {
			const e = key(v[k], v[(k + 1) % 3]);
			const list = edge.get(e);
			if (list) list.push(t);
			else edge.set(e, [t]);
		}
	};
	const unlink = (t) => {
		const v = tris[t];
		for (let k = 0; k < 3; k++) {
			const e = key(v[k], v[(k + 1) % 3]);
			const list = edge.get(e);
			if (!list) continue;
			const at = list.indexOf(t);
			if (at >= 0) list.splice(at, 1);
			if (!list.length) edge.delete(e);
		}
	};
	const add = (a, b, c) => {
		tris.push(cross(points, a, b, c) < 0 ? [
			a,
			c,
			b
		] : [
			a,
			b,
			c
		]);
		alive.push(true);
		link(tris.length - 1);
	};
	for (let i = 0; i < triangles.length; i += 3) if (Math.abs(cross(points, triangles[i], triangles[i + 1], triangles[i + 2])) > 1e-9) add(triangles[i], triangles[i + 1], triangles[i + 2]);
	const fixed = /* @__PURE__ */ new Set();
	const opposite = (t, a, b) => tris[t].find((v) => v !== a && v !== b);
	/** Flips the edge a-b shared by two triangles; returns the new edge, or null when the quad is not convex. */
	const flip = (a, b) => {
		const list = edge.get(key(a, b));
		if (!list || list.length !== 2) return null;
		const [t1, t2] = list;
		const r = opposite(t1, a, b);
		const s = opposite(t2, a, b);
		if (!segmentsCross(points, a, b, r, s)) return null;
		unlink(t1);
		unlink(t2);
		alive[t1] = false;
		alive[t2] = false;
		add(r, s, a);
		add(s, r, b);
		return [r, s];
	};
	const insert = (u, v, depth = 0) => {
		if (u === v || edge.has(key(u, v))) {
			if (u !== v) fixed.add(key(u, v));
			return;
		}
		const mid = depth < 8 ? onSegment(points, n, u, v) : [];
		if (mid.length) {
			const chain = [
				u,
				...mid,
				v
			];
			for (let i = 0; i + 1 < chain.length; i++) insert(chain[i], chain[i + 1], depth + 1);
			return;
		}
		const queue = [];
		for (const [e, list] of edge) {
			if (list.length !== 2 || fixed.has(e)) continue;
			const a = Math.floor(e / n);
			const b = e % n;
			if (segmentsCross(points, u, v, a, b)) queue.push([a, b]);
		}
		let guard = 20 * (queue.length + 10) ** 2;
		while (queue.length && guard-- > 0) {
			const [a, b] = queue.shift();
			if (!edge.has(key(a, b)) || !segmentsCross(points, u, v, a, b)) continue;
			const made = flip(a, b);
			if (!made) queue.push([a, b]);
			else if (segmentsCross(points, u, v, made[0], made[1])) queue.push(made);
		}
		if (edge.has(key(u, v))) fixed.add(key(u, v));
	};
	for (const [a, b] of constraints) insert(a, b);
	const illegal = (a, b) => {
		const list = edge.get(key(a, b));
		if (!list || list.length !== 2 || fixed.has(key(a, b))) return false;
		const r = opposite(list[0], a, b);
		const s = opposite(list[1], a, b);
		const [p1, p2, p3] = cross(points, a, b, r) > 0 ? [
			a,
			b,
			r
		] : [
			a,
			r,
			b
		];
		const ax = points[p1 * 2];
		const ay = points[p1 * 2 + 1];
		const bx = points[p2 * 2];
		const by = points[p2 * 2 + 1];
		const cx = points[p3 * 2];
		const cy = points[p3 * 2 + 1];
		const dx = points[s * 2] - ax;
		const dy = points[s * 2 + 1] - ay;
		const ex = bx - ax;
		const ey = by - ay;
		const fx = cx - ax;
		const fy = cy - ay;
		return (ex * ex + ey * ey) * (fx * dy - fy * dx) - (fx * fx + fy * fy) * (ex * dy - ey * dx) + (dx * dx + dy * dy) * (ex * fy - ey * fx) > 1e-9;
	};
	for (let pass = 0, changed = true; changed && pass < 50; pass++) {
		changed = false;
		for (const e of [...edge.keys()]) {
			const a = Math.floor(e / n);
			const b = e % n;
			if (illegal(a, b) && flip(a, b)) changed = true;
		}
	}
	const out = [];
	tris.forEach((t, i) => {
		if (alive[i]) out.push(t[0], t[1], t[2]);
	});
	return out;
}
//#endregion
//#region vendor/bone-2d/src/core/mesh.ts
/**
* Mesh tooling: region -> mesh, alpha tracing, Delaunay triangulation, vertex add/remove, weights (auto, brush, bind).
* Everything here is pure geometry on plain arrays so it can be tested in Node.
*/
/**
* Delaunay triangulation of `points` (flat x,y), keeping only triangles whose centroid is inside the hull polygon. The outline and the
* manual `edges` (vertex index pairs, Spine's orange edges) are always edges of the result: the triangulation never crosses them.
*/
function triangulate(points, hullCount, edges = []) {
	const n = points.length / 2;
	if (n < 3) return [];
	const flat = new Float64Array(points.length);
	for (let i = 0; i < points.length; i++) flat[i] = points[i];
	const del = new Delaunator(flat);
	const hull = new Float64Array(hullCount * 2);
	for (let i = 0; i < hullCount * 2; i++) hull[i] = points[i];
	const out = [];
	const constraints = [];
	if (hullCount >= 3) for (let i = 0; i < hullCount; i++) constraints.push([i, (i + 1) % hullCount]);
	for (let i = 0; i + 1 < edges.length; i += 2) if (edges[i] < n && edges[i + 1] < n && edges[i] !== edges[i + 1]) constraints.push([edges[i], edges[i + 1]]);
	const t = constraints.length ? constrainTriangles(flat, del.triangles, constraints) : del.triangles;
	for (let i = 0; i < t.length; i += 3) {
		const a = t[i];
		const b = t[i + 1];
		const c = t[i + 2];
		const cx = (flat[a * 2] + flat[b * 2] + flat[c * 2]) / 3;
		const cy = (flat[a * 2 + 1] + flat[b * 2 + 1] + flat[c * 2 + 1]) / 3;
		if (Math.abs((flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[c * 2] - flat[a * 2]) * (flat[b * 2 + 1] - flat[a * 2 + 1])) < 1e-6) continue;
		if (hullCount >= 3 && !pointInPolygon(cx, cy, hull)) continue;
		out.push(a, b, c);
	}
	return out;
}
/** Interior sample points of a polygon on a staggered grid, kept away from the outline. */
function interiorPoints(hull, spacing) {
	if (spacing <= 0) return [];
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const [x, y] of hull) {
		minX = Math.min(minX, x);
		minY = Math.min(minY, y);
		maxX = Math.max(maxX, x);
		maxY = Math.max(maxY, y);
	}
	const flat = new Float64Array(hull.length * 2);
	hull.forEach((p, i) => {
		flat[i * 2] = p[0];
		flat[i * 2 + 1] = p[1];
	});
	const out = [];
	const minEdge2 = (spacing * .7) ** 2;
	let row = 0;
	for (let y = minY + spacing / 2; y < maxY; y += spacing * .866, row++) for (let x = minX + (row % 2 ? spacing / 2 : 0) + spacing / 2; x < maxX; x += spacing) {
		if (!pointInPolygon(x, y, flat)) continue;
		let near = Infinity;
		for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) near = Math.min(near, distToSegmentSq(x, y, hull[j][0], hull[j][1], hull[i][0], hull[i][1]));
		if (near >= minEdge2) out.push([x, y]);
	}
	return out;
}
/** Adds points along long outline edges so triangles stay reasonably sized. */
function subdivideOutline(hull, maxEdge) {
	if (maxEdge <= 0) return hull;
	const out = [];
	for (let i = 0; i < hull.length; i++) {
		const a = hull[i];
		const b = hull[(i + 1) % hull.length];
		out.push(a);
		const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const n = Math.floor(d / maxEdge);
		for (let k = 1; k <= n; k++) {
			const t = k / (n + 1);
			out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}
	}
	return out;
}
/**
* Number of deform values an attachment expects: x,y per vertex, or x,y per influence for weighted meshes.
* Mirrors `compileSkeleton` (a vertex without a usable influence still counts one) and the exported vertex layout.
*/
function deformLength(mesh, hasBone) {
	if (!mesh.weights) return mesh.vertices.length;
	const n = mesh.type === "mesh" ? mesh.uvs.length >> 1 : mesh.weights.length;
	let influences = 0;
	for (let i = 0; i < n; i++) {
		let count = 0;
		for (const inf of mesh.weights[i] ?? []) if (hasBone(inf[0])) count++;
		influences += count || 1;
	}
	return influences * 2;
}
function influenceBones(mesh, vertex, hasBone) {
	const out = [];
	for (const inf of mesh.weights?.[vertex] ?? []) if (hasBone(inf[0])) out.push(inf[0]);
	return out.length ? out : [""];
}
/**
* Re-lays out one deform key after the mesh changed from `before` to `after`.
* Values follow their vertex (and, for weighted meshes, their bone); new vertices / influences start at zero.
* Returns `null` when the old values cannot be carried over (bind / unbind, unknown history) — the caller drops the keys.
*/
function remapDeformValues(before, after, map, hasBone, values, hasBoneBefore = hasBone) {
	if (before.weights == null !== (after.weights == null)) return null;
	if (values.length !== deformLength(before, hasBoneBefore)) return null;
	const nOld = before.uvs.length >> 1;
	const nNew = after.uvs.length >> 1;
	if (!map && nOld !== nNew) return null;
	const from = (j) => map ? map[j] : j;
	if (!after.weights) {
		const out = new Array(nNew * 2).fill(0);
		for (let j = 0; j < nNew; j++) {
			const s = from(j);
			if (s >= 0 && s < nOld) {
				out[j * 2] = values[s * 2];
				out[j * 2 + 1] = values[s * 2 + 1];
			}
		}
		return out;
	}
	const oldBones = [];
	const oldOffset = [];
	let offset = 0;
	for (let i = 0; i < nOld; i++) {
		const bones = influenceBones(before, i, hasBoneBefore);
		oldBones.push(bones);
		oldOffset.push(offset);
		offset += bones.length * 2;
	}
	const out = [];
	for (let j = 0; j < nNew; j++) {
		const s = from(j);
		for (const bone of influenceBones(after, j, hasBone)) {
			const k = s >= 0 && s < nOld ? oldBones[s].indexOf(bone) : -1;
			out.push(k >= 0 ? values[oldOffset[s] + k * 2] : 0, k >= 0 ? values[oldOffset[s] + k * 2 + 1] : 0);
		}
	}
	return out;
}
/** Keeps parents before children (stable). */
function normalizeBoneOrder(doc) {
	doc.bones.splice(0, doc.bones.length, ...parentFirst(doc.bones));
}
function dropDeformTimeline(a, skinId, slotId, attName) {
	const perSlot = a.deform[skinId]?.[slotId];
	if (!perSlot) return;
	delete perSlot[attName];
	if (Object.keys(perSlot).length === 0) delete a.deform[skinId][slotId];
	if (Object.keys(a.deform[skinId]).length === 0) delete a.deform[skinId];
}
//#endregion
//#region vendor/bone-2d/src/core/links.ts
/**
* Linked meshes (Spine's `linkedmesh`): a mesh in a skin that takes its shape from another mesh and has a picture of its own.
* The usual case is a skin that dresses the same sprite in other clothes: the default skin has the mesh with its weights and
* deform, the skin has a linked mesh of the same name that points at it and shows another picture.
*
* The linked mesh keeps a copy of the shape (so everything that reads a mesh keeps working); `syncLinkedMeshes` is what keeps the
* copy equal to the source, and what turns a link whose source is gone into an ordinary mesh. It runs after every edit of the
* document, so the copy is never seen out of date.
*/
/** The mesh a linked mesh (sitting in `slotId`) takes its shape from, or null when the link is not valid. */
function linkSource(doc, slotId, mesh) {
	const link = mesh.link;
	if (!link) return null;
	const skin = link.skin ? doc.skins.find((s) => s.id === link.skin) : doc.skins[0];
	if (!skin) return null;
	const sourceSlot = link.slot ?? slotId;
	const source = skin.attachments[sourceSlot]?.[link.source];
	if (!source || source.type !== "mesh" || source.link || source === mesh) return null;
	return {
		skin,
		slotId: sourceSlot,
		mesh: source
	};
}
function sameData(a, b) {
	if (a === b) return true;
	if (Array.isArray(a) && Array.isArray(b)) {
		if (a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) if (!sameData(a[i], b[i])) return false;
		return true;
	}
	return false;
}
function cloneData(v) {
	return Array.isArray(v) ? v.map(cloneData) : v;
}
/** The fields of a mesh that make its shape (and are the same in a mesh and the linked meshes of it). */
var SHAPE = [
	"uvs",
	"triangles",
	"hull",
	"edges",
	"vertices",
	"weights",
	"width",
	"height"
];
/** Makes the shape of a linked mesh the shape of its source. Returns true when something changed. */
function copyShape(to, from) {
	let changed = false;
	for (const key of SHAPE) {
		if (sameData(to[key], from[key])) continue;
		to[key] = cloneData(from[key]);
		changed = true;
	}
	return changed;
}
/** The deform keys a linked mesh has of its own, made to fit its shape after the shape of its source changed (dropped when they cannot be carried over). */
function keepOwnDeform(doc, skin, slotId, name, before, after) {
	const bones = new Set(doc.bones.map((b) => b.id));
	const has = (id) => bones.has(id);
	for (const a of doc.animations) {
		const keys = a.deform[skin.id]?.[slotId]?.[name];
		if (!keys) continue;
		const next = [];
		for (const k of keys) {
			const v = remapDeformValues(before, after, null, has, k.value);
			if (!v) break;
			next.push(v);
		}
		if (next.length !== keys.length) dropDeformTimeline(a, skin.id, slotId, name);
		else keys.forEach((k, i) => void (k.value = next[i]));
	}
}
/**
* Brings every linked mesh in line with its source: a link whose source is gone (or is not a plain mesh) is dropped and the mesh
* stays as it is, and the link of a mesh in the default skin is written the one way (`skin: null`). Returns the number of changes.
*/
function syncLinkedMeshes(doc) {
	let changes = 0;
	const defaultId = doc.skins[0]?.id;
	for (const skin of doc.skins) for (const slotId in skin.attachments) {
		const bag = skin.attachments[slotId];
		for (const name in bag) {
			const att = bag[name];
			if (att.type !== "mesh" || !att.link) continue;
			const source = linkSource(doc, slotId, att);
			if (!source) {
				delete att.link;
				changes++;
				continue;
			}
			if (att.link.skin === defaultId) att.link.skin = null;
			if (att.link.slot === slotId) att.link.slot = null;
			const old = { ...att };
			if (copyShape(att, source.mesh)) {
				changes++;
				if (old) keepOwnDeform(doc, skin, slotId, name, old, att);
			}
		}
	}
	return changes;
}
/** True when the document has any linked mesh (a quick test before the work of looking at them). */
function hasLinkedMeshes(doc) {
	for (const skin of doc.skins) for (const slotId in skin.attachments) for (const name in skin.attachments[slotId]) if (skin.attachments[slotId][name].link) return true;
	return false;
}
//#endregion
//#region vendor/bone-2d/src/core/markers.ts
/** Markers from anything: only well-formed ones, times inside the animation, a palette colour, text where text belongs. */
function cleanMarkers(raw, duration) {
	if (!Array.isArray(raw)) return [];
	const seen = /* @__PURE__ */ new Set();
	const out = [];
	for (const m of raw) {
		if (!m || typeof m !== "object") continue;
		const r = m;
		if (!Number.isFinite(r.time)) continue;
		let id = typeof r.id === "string" && r.id ? r.id : uid();
		if (seen.has(id)) id = uid();
		seen.add(id);
		const color = Number.isInteger(r.color) ? Math.min(Math.max(0, r.color), 5) : 0;
		const marker = {
			id,
			time: Math.min(Math.max(0, r.time), Math.max(0, duration)),
			name: typeof r.name === "string" ? r.name : "",
			color,
			text: typeof r.text === "string" ? r.text : ""
		};
		if (r.review === true) {
			marker.review = true;
			if (typeof r.author === "string") marker.author = r.author;
			if (typeof r.bone === "string") marker.bone = r.bone;
			marker.resolved = r.resolved === true;
		}
		out.push(marker);
	}
	return out.sort((a, b) => a.time - b.time);
}
//#endregion
//#region vendor/bone-2d/src/core/playback.ts
/** The part of the animation that plays: the range clamped to the animation, or all of it when the range is empty or missing. */
function playSpan(duration, range) {
	if (!range) return [0, Math.max(0, duration)];
	const lo = Math.min(Math.max(0, range[0]), duration);
	const hi = Math.min(Math.max(0, range[1]), duration);
	return hi - lo >= .001 ? [lo, hi] : [0, Math.max(0, duration)];
}
/** Moves the playhead by `delta` seconds (already multiplied by the speed). `stopped` is true when a one-shot play reached its end. */
function advancePlayback(state, delta, duration, mode) {
	const [lo, hi] = playSpan(duration, mode.range);
	const length = hi - lo;
	if (length <= 0) return {
		time: lo,
		dir: 1,
		stopped: true
	};
	const t = Math.min(Math.max(state.time, lo), hi);
	if (!mode.pingPong) {
		let p = t - lo + delta;
		if (p >= length) {
			if (!mode.loop) return {
				time: hi,
				dir: 1,
				stopped: true
			};
			p %= length;
		}
		return {
			time: lo + p,
			dir: 1,
			stopped: false
		};
	}
	const period = length * 2;
	let p = (state.dir > 0 ? t - lo : period - (t - lo)) + delta;
	if (p >= period) {
		if (!mode.loop) return {
			time: lo,
			dir: 1,
			stopped: true
		};
		p %= period;
	}
	return p <= length ? {
		time: lo + p,
		dir: 1,
		stopped: false
	} : {
		time: lo + period - p,
		dir: -1,
		stopped: false
	};
}
/** What a new animation plays like: looping, the whole animation, forward only. */
var DEFAULT_PLAY = {
	loop: true,
	pingPong: false,
	range: null
};
/** The play settings of an animation (the defaults when it has none or they are damaged). */
function playOf(anim) {
	return cleanPlay(anim?.play, anim?.duration ?? 0);
}
/** Play settings from anything: booleans where booleans belong, and a range of two numbers inside the animation (null when it is empty). */
function cleanPlay(raw, duration) {
	const r = raw && typeof raw === "object" ? raw : {};
	let range = null;
	if (Array.isArray(r.range) && r.range.length === 2 && Number.isFinite(r.range[0]) && Number.isFinite(r.range[1])) {
		const lo = Math.min(Math.max(0, +r.range[0]), duration);
		const hi = Math.min(Math.max(0, +r.range[1]), duration);
		if (hi - lo >= .001) range = [lo, hi];
	}
	return {
		loop: typeof r.loop === "boolean" ? r.loop : DEFAULT_PLAY.loop,
		pingPong: typeof r.pingPong === "boolean" ? r.pingPong : DEFAULT_PLAY.pingPong,
		range
	};
}
//#endregion
//#region vendor/bone-2d/src/core/snap.ts
/** A list of guides from anything: only finite numbers, no two the same, in order, and not more than the viewport could show. */
function cleanGuides(raw) {
	const list = (v) => {
		if (!Array.isArray(v)) return [];
		const nums = v.filter((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e7).map((n) => Math.round(n * 1e3) / 1e3);
		return [...new Set(nums)].sort((a, b) => a - b).slice(0, 100);
	};
	const o = raw && typeof raw === "object" ? raw : {};
	return {
		x: list(o.x),
		y: list(o.y)
	};
}
//#endregion
//#region vendor/bone-2d/src/core/poses.ts
/** The pose library: keeping a pose by name, putting it back whole or part of the way. Pure functions; the store actions are in store/poseActions.ts. */
var POSE_FIELDS = [
	"x",
	"y",
	"rotation",
	"scaleX",
	"scaleY",
	"shearX",
	"shearY"
];
var finite$1 = (v) => typeof v === "number" && Number.isFinite(v);
/** Makes a damaged library valid in place: only poses with a name and finite numbers stay, ids and names are unique. Returns what was dropped or changed. */
function repairPoses(list) {
	const notes = [];
	const poses = [];
	if (list === void 0) return {
		poses,
		notes
	};
	if (!Array.isArray(list)) return {
		poses,
		notes: ["the pose library was not a list"]
	};
	const ids = /* @__PURE__ */ new Set();
	for (const raw of list) {
		if (!raw || typeof raw !== "object" || typeof raw.name !== "string" || !raw.bones || typeof raw.bones !== "object") {
			notes.push("a pose without a name or bones was dropped");
			continue;
		}
		const bones = {};
		for (const [name, p] of Object.entries(raw.bones)) if (p && typeof p === "object" && POSE_FIELDS.every((k) => finite$1(p[k]))) bones[name] = Object.fromEntries(POSE_FIELDS.map((k) => [k, p[k]]));
		else notes.push(`pose "${raw.name}": bone "${name}" had no valid numbers`);
		if (!Object.keys(bones).length) {
			notes.push(`pose "${raw.name}" had no bones and was dropped`);
			continue;
		}
		let id = typeof raw.id === "string" && raw.id ? raw.id : uid();
		if (ids.has(id)) id = uid();
		ids.add(id);
		const name = uniqueName(raw.name.trim() || "Pose", poses.map((p) => p.name));
		if (name !== raw.name) notes.push(`pose name "${raw.name}" was made unique`);
		poses.push({
			id,
			name,
			bones
		});
	}
	return {
		poses,
		notes
	};
}
//#endregion
//#region vendor/bone-2d/src/core/preview.ts
var MAX_MIX = 10;
var clampTime = (t) => typeof t === "number" && isFinite(t) ? Math.max(0, Math.min(MAX_MIX, t)) : 0;
/** A mix table from anything (a loaded file): only known animations, one entry per pair, times in range; undefined when nothing is left. */
function cleanMixes(raw, animIds) {
	if (!raw || typeof raw !== "object") return void 0;
	const r = raw;
	const out = {
		default: clampTime(r.default),
		pairs: []
	};
	const seen = /* @__PURE__ */ new Set();
	if (Array.isArray(r.pairs)) for (const p of r.pairs) {
		if (!p || typeof p.from !== "string" || typeof p.to !== "string" || !animIds.has(p.from) || !animIds.has(p.to)) continue;
		const key = `${p.from}\u0000${p.to}`;
		if (seen.has(key)) continue;
		seen.add(key);
		out.pairs.push({
			from: p.from,
			to: p.to,
			time: clampTime(p.time)
		});
	}
	return out.default === 0 && !out.pairs.length ? void 0 : out;
}
function repairMixes(project) {
	const ids = new Set(project.skeleton.animations.map((a) => a.id));
	const clean = cleanMixes(project.mixes, ids);
	const changed = JSON.stringify(clean) !== JSON.stringify(project.mixes);
	if (clean) project.mixes = clean;
	else delete project.mixes;
	return changed;
}
//#endregion
//#region vendor/bone-2d/src/core/validate.ts
/**
* Document integrity. `repairProject` fixes — in place — everything that would make the editor misbehave or produce an
* export the official runtimes reject: dangling ids, stale deform keys, duplicate or empty names, NaN, unsorted keys.
* It runs whenever a project is opened. `validateProject` reports the same findings without touching the document;
* the fuzz tests use it as the oracle ("after any editor action there is nothing to repair").
*/
var finite = (v) => typeof v === "number" && Number.isFinite(v);
var isString = (v) => typeof v === "string";
/** Reports every problem `repairProject` would fix. The project is left untouched. */
function validateProject(project) {
	return repairProject(structuredClone(project));
}
/** Repairs `project` in place and returns a human readable list of what was changed (empty = it was already fine). */
function repairProject(project) {
	const messages = [];
	const note = (m) => void messages.push(m);
	const doc = project.skeleton;
	if (!finite(doc.fps) || doc.fps < 1 || doc.fps > 240) {
		doc.fps = finite(doc.fps) ? Math.max(1, Math.min(240, Math.round(doc.fps))) : 30;
		note("fps was out of range");
	}
	for (const key of [
		"bones",
		"slots",
		"skins",
		"constraints",
		"events",
		"animations"
	]) if (!Array.isArray(doc[key])) doc[key] = [];
	repairBones(doc, note);
	repairSlots(doc, note);
	repairFolders(doc, note);
	repairSelectionSets(doc, note);
	repairSkins(doc, note);
	repairConstraints(doc, note);
	repairEvents(doc, note);
	repairAnimations(doc, note);
	const animationIds = new Set(doc.animations.map((a) => a.id));
	for (const c of doc.constraints) if (c.type === "slider" && c.animation !== null && !animationIds.has(c.animation)) {
		c.animation = null;
		note(`slider "${c.name}": its animation does not exist`);
	}
	const constraintIds = new Set(doc.constraints.map((c) => c.id));
	for (const skin of doc.skins) {
		const kept = (skin.constraints ?? []).filter((id) => constraintIds.has(id));
		if (kept.length !== (skin.constraints ?? []).length) note(`skin "${skin.name}": dropped unknown constraints`);
		skin.constraints = kept;
	}
	if (project.guides !== void 0) {
		const clean = cleanGuides(project.guides);
		const old = project.guides;
		if (!(!!old && typeof old === "object" && JSON.stringify(old.x) === JSON.stringify(clean.x) && JSON.stringify(old.y) === JSON.stringify(clean.y))) note("the guides were repaired");
		project.guides = clean;
	}
	if (project.mixes !== void 0 && repairMixes(project)) note("the mix table was repaired");
	if (project.poses !== void 0) {
		const fixed = repairPoses(project.poses);
		if (fixed.notes.length) {
			project.poses = fixed.poses;
			for (const n of fixed.notes) note(n);
		}
	}
	const imageNames = /* @__PURE__ */ new Set();
	project.images ??= [];
	project.images = project.images.filter((img) => {
		if (!img || !isString(img.name) || imageNames.has(img.name)) {
			note("duplicate or invalid image entry removed");
			return false;
		}
		imageNames.add(img.name);
		if (img.psd !== void 0 && !(Array.isArray(img.psd) && img.psd.length === 2 && img.psd.every((n) => typeof n === "number" && Number.isFinite(n)))) {
			delete img.psd;
			note(`image "${img.name}": PSD position dropped`);
		}
		return true;
	});
	repairOthers(project, note);
	return messages;
}
/** The other skeletons of the project: each one is repaired like the edited one, and the table of them is kept consistent. */
function repairOthers(project, note) {
	if (project.others === void 0 && project.activeAt === void 0) return;
	if (!Array.isArray(project.others)) {
		project.others = [];
		note("the list of other skeletons was repaired");
	}
	const kept = project.others.filter((o) => o && typeof o === "object" && Array.isArray(o.bones));
	if (kept.length !== project.others.length) note("skeletons that could not be read were dropped");
	project.others = kept;
	const at = project.activeAt;
	if (!Number.isInteger(at) || at < 0 || at > kept.length) {
		if (at !== void 0) note("the position of the edited skeleton was repaired");
		project.activeAt = 0;
	}
	const seen = /* @__PURE__ */ new Set([isString(project.skeleton.name) ? project.skeleton.name : ""]);
	for (const other of kept) {
		const sub = {
			format: "bone2d",
			version: 1,
			name: project.name,
			skeleton: other,
			images: [],
			poses: other.aside?.poses,
			mixes: other.aside?.mixes
		};
		for (const m of repairProject(sub)) note(`skeleton "${other.name}": ${m}`);
		const aside = {};
		if (sub.poses?.length) aside.poses = sub.poses;
		if (sub.mixes) aside.mixes = sub.mixes;
		if (aside.poses || aside.mixes) other.aside = aside;
		else delete other.aside;
		let name = isString(other.name) && other.name.trim() ? other.name : "skeleton";
		if (seen.has(name)) name = uniqueName(name, seen);
		if (name !== other.name) {
			other.name = name;
			note("a skeleton name was made unique");
		}
		seen.add(name);
	}
	if (!kept.length) {
		delete project.others;
		delete project.activeAt;
	}
}
function dedupeIds(list, what, note) {
	const seen = /* @__PURE__ */ new Set();
	for (const x of list) {
		if (!isString(x.id) || !x.id || seen.has(x.id)) {
			x.id = uid();
			note(`${what}: duplicate or missing id replaced`);
		}
		seen.add(x.id);
	}
}
function dedupeNames(list, fallback, what, note) {
	const seen = /* @__PURE__ */ new Set();
	for (const x of list) {
		let name = isString(x.name) && x.name.trim() ? x.name : fallback;
		if (seen.has(name)) name = uniqueName(name, seen);
		if (name !== x.name) {
			note(`${what} "${String(x.name)}" renamed to "${name}"`);
			x.name = name;
		}
		seen.add(name);
	}
}
function validColor(c, length) {
	return Array.isArray(c) && c.length >= length && c.slice(0, length).every(finite);
}
function repairBones(doc, note) {
	if (!doc.bones.length) {
		doc.bones.push(newBone({ name: "root" }));
		note("the skeleton had no bones: added a root");
	}
	dedupeIds(doc.bones, "bone", note);
	dedupeNames(doc.bones, "bone", "bone", note);
	const ids = new Set(doc.bones.map((b) => b.id));
	for (const b of doc.bones) {
		for (const k of [
			"x",
			"y",
			"rotation",
			"shearX",
			"shearY",
			"length"
		]) if (!finite(b[k])) {
			b[k] = 0;
			note(`bone "${b.name}": ${k} was not a number`);
		}
		for (const k of ["scaleX", "scaleY"]) if (!finite(b[k])) {
			b[k] = 1;
			note(`bone "${b.name}": ${k} was not a number`);
		}
		if (!INHERIT_MODES.includes(b.inherit)) {
			b.inherit = "normal";
			note(`bone "${b.name}": unknown inherit mode`);
		}
		if (b.parent != null && (!ids.has(b.parent) || b.parent === b.id)) {
			b.parent = doc.bones[0].id === b.id ? null : doc.bones[0].id;
			note(`bone "${b.name}": parent does not exist`);
		}
		if (b.parent === void 0) b.parent = null;
		if (!validColor(b.color, 4)) b.color = [
			.6,
			.6,
			.6,
			1
		];
		b.skinRequired = !!b.skinRequired;
		b.hidden = !!b.hidden;
		b.locked = !!b.locked;
	}
	const byId = new Map(doc.bones.map((b) => [b.id, b]));
	for (const b of doc.bones) {
		let cur = b;
		let steps = 0;
		while (cur.parent && steps <= doc.bones.length) {
			cur = byId.get(cur.parent);
			steps++;
		}
		if (steps > doc.bones.length) {
			b.parent = null;
			note(`bone "${b.name}": parent chain was a cycle`);
		}
	}
	const order = new Map(doc.bones.map((b, i) => [b.id, i]));
	if (doc.bones.some((b) => b.parent && order.get(b.parent) > order.get(b.id))) {
		normalizeBoneOrder(doc);
		note("bones were not ordered parents-first");
	}
}
/** Draw order folders: a list of {id, name, slots}, each slot in at most one folder, no folder left empty. */
function repairFolders(doc, note) {
	if (doc.drawOrderFolders === void 0) return;
	if (!Array.isArray(doc.drawOrderFolders)) {
		delete doc.drawOrderFolders;
		note("draw order folders were not a list");
		return;
	}
	const valid = doc.drawOrderFolders.filter((f) => f && typeof f === "object" && isString(f.id) && Array.isArray(f.slots));
	if (valid.length !== doc.drawOrderFolders.length) note("damaged draw order folders removed");
	doc.drawOrderFolders = valid;
	dedupeIds(doc.drawOrderFolders, "draw order folder", note);
	for (const f of doc.drawOrderFolders) if (!isString(f.name) || !f.name.trim()) f.name = "folder";
	dedupeNames(doc.drawOrderFolders, "folder", "draw order folder", note);
	const before = JSON.stringify(doc.drawOrderFolders.map((f) => f.slots));
	if (pruneFolders(doc).length || JSON.stringify((doc.drawOrderFolders ?? []).map((f) => f.slots)) !== before) note("draw order folders repaired (unknown or shared slots, empty folders)");
}
/** Selection sets: a list of {id, name, bones}; a set keeps only the bones that exist and a set with none is dropped. */
function repairSelectionSets(doc, note) {
	if (doc.selectionSets === void 0) return;
	if (!Array.isArray(doc.selectionSets)) {
		delete doc.selectionSets;
		note("selection sets were not a list");
		return;
	}
	const alive = new Set(doc.bones.map((b) => b.id));
	const before = JSON.stringify(doc.selectionSets);
	const valid = doc.selectionSets.filter((s) => s && typeof s === "object" && isString(s.id) && Array.isArray(s.bones));
	for (const s of valid) {
		s.bones = [...new Set(s.bones.filter((id) => isString(id) && alive.has(id)))];
		if (!isString(s.name) || !s.name.trim()) s.name = "Set";
	}
	doc.selectionSets = valid.filter((s) => s.bones.length > 0);
	dedupeIds(doc.selectionSets, "selection set", note);
	dedupeNames(doc.selectionSets, "Set", "selection set", note);
	if (!doc.selectionSets.length) delete doc.selectionSets;
	if (JSON.stringify(doc.selectionSets ?? []) !== before && before !== "[]") note("selection sets repaired (damaged entries, unknown bones, empty sets)");
}
function repairSlots(doc, note) {
	dedupeIds(doc.slots, "slot", note);
	dedupeNames(doc.slots, "slot", "slot", note);
	const boneIds = new Set(doc.bones.map((b) => b.id));
	for (const s of doc.slots) {
		if (!boneIds.has(s.bone)) {
			s.bone = doc.bones[0].id;
			note(`slot "${s.name}": bone does not exist`);
		}
		if (!validColor(s.color, 4)) s.color = [
			1,
			1,
			1,
			1
		];
		if (s.dark != null && !validColor(s.dark, 3)) s.dark = null;
		if (!BLEND_MODES.includes(s.blend)) s.blend = "normal";
		if (s.attachment !== null && !isString(s.attachment)) s.attachment = null;
		s.hidden = !!s.hidden;
	}
}
/**
* Checks per vertex influences, fixing what can be fixed in place. Returns a problem or null.
* A vertex without usable influences follows the root (the same fallback `compileSkeleton` applies).
*/
function repairWeights(weights, label, boneIds, rootId, fixed) {
	for (let i = 0; i < weights.length; i++) {
		const list = weights[i];
		if (!Array.isArray(list)) return "invalid weights";
		const kept = list.filter((inf) => Array.isArray(inf) && boneIds.has(inf[0]) && finite(inf[1]) && finite(inf[2]) && finite(inf[3]) && inf[3] >= 0);
		const sum = kept.reduce((s, inf) => s + inf[3], 0);
		if (kept.length === 0 || sum === 0) {
			weights[i] = [[
				rootId,
				0,
				0,
				1
			]];
			fixed(`${label}: vertex ${i} had no influences`);
		} else if (kept.length !== list.length || Math.abs(sum - 1) > 1e-6) {
			weights[i] = kept.map((inf) => [
				inf[0],
				inf[1],
				inf[2],
				inf[3] / sum
			]);
			fixed(`${label}: vertex ${i} had invalid or unnormalized influences`);
		}
	}
	return null;
}
/** Why an attachment cannot be used (null = fine). Fixes what can be fixed in place and reports it through `fixed`. */
function attachmentProblem(att, boneIds, slotIds, rootId, fixed) {
	if (att && att.type === "point") {
		if (!isString(att.name)) return "missing name";
		if (!validColor(att.color, 4)) att.color = [...DEFAULT_POINT_COLOR];
		for (const k of [
			"x",
			"y",
			"rotation"
		]) if (!finite(att[k])) return `${k} is not a number`;
		return null;
	}
	if (att && att.type === "path") {
		if (!isString(att.name)) return "missing name";
		if (!validColor(att.color, 4)) att.color = [...DEFAULT_PATH_COLOR];
		att.closed = !!att.closed;
		att.constantSpeed = !!att.constantSpeed;
		if (!att.weights) {
			att.weights = null;
			if (!Array.isArray(att.vertices) || att.vertices.length % 6 !== 0 || !att.vertices.every(finite)) return "invalid vertices";
			if (att.vertices.length < 12) return "a path needs at least 2 nodes";
			return null;
		}
		if (!Array.isArray(att.weights) || att.weights.length % 3 !== 0 || att.weights.length < 6) return "a path needs at least 2 nodes";
		att.vertices = [];
		return repairWeights(att.weights, `path "${att.name}"`, boneIds, rootId, fixed);
	}
	if (att && (att.type === "clipping" || att.type === "boundingbox")) {
		if (!isString(att.name)) return "missing name";
		if (!validColor(att.color, 4)) att.color = [...att.type === "clipping" ? DEFAULT_CLIPPING_COLOR : DEFAULT_BOUNDING_BOX_COLOR];
		if (att.type === "clipping") {
			att.convex = !!att.convex;
			att.inverse = !!att.inverse;
			if (att.end != null && (!isString(att.end) || !slotIds.has(att.end))) {
				att.end = null;
				fixed(`clipping "${att.name}": its end slot does not exist`);
			}
			if (att.end === void 0) att.end = null;
		}
		if (!att.weights) {
			att.weights = null;
			if (!Array.isArray(att.vertices) || att.vertices.length % 2 !== 0 || !att.vertices.every(finite)) return "invalid vertices";
			if (att.vertices.length < 6) return "a polygon needs at least 3 vertices";
			return null;
		}
		if (!Array.isArray(att.weights) || att.weights.length < 3) return "a polygon needs at least 3 vertices";
		att.vertices = [];
		return repairWeights(att.weights, `${att.type} "${att.name}"`, boneIds, rootId, fixed);
	}
	if (!att || att.type !== "region" && att.type !== "mesh") return "unknown type";
	if (!isString(att.name) || !isString(att.path)) return "missing name or path";
	if (!validColor(att.color, 4)) att.color = [
		1,
		1,
		1,
		1
	];
	if (att.sequence !== void 0) {
		const cleaned = cleanSequence(att.sequence);
		const old = att.sequence;
		if (!old || typeof old !== "object" || old.count !== cleaned.count || old.start !== cleaned.start || old.digits !== cleaned.digits || old.setupIndex !== cleaned.setupIndex) fixed(`${att.type} "${att.name}": its sequence was repaired`);
		att.sequence = cleaned;
	}
	if (att.type === "region") {
		for (const k of [
			"x",
			"y",
			"rotation",
			"scaleX",
			"scaleY",
			"width",
			"height"
		]) if (!finite(att[k])) return `${k} is not a number`;
		return null;
	}
	if (att.link !== void 0) {
		const l = att.link;
		if (!l || typeof l !== "object" || !isString(l.source) || !(l.slot === null || isString(l.slot)) || !(l.skin === null || isString(l.skin))) {
			delete att.link;
			fixed(`mesh "${att.name}": its link to a source mesh was not valid and was removed`);
		} else att.link.deform = l.deform !== false;
	}
	if (!finite(att.width) || !finite(att.height)) return "size is not a number";
	const n = att.uvs.length / 2;
	if (!Number.isInteger(n) || n < 3 || !att.uvs.every(finite)) return "invalid uvs";
	if (att.triangles.length % 3 !== 0 || att.triangles.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) return "invalid triangles";
	if (!Number.isInteger(att.hull) || att.hull < 3 || att.hull > n) return "invalid hull";
	att.edges ??= [];
	if (!att.weights) {
		if (att.vertices.length !== att.uvs.length || !att.vertices.every(finite)) return "vertex count does not match uvs";
		return null;
	}
	if (att.weights.length !== n) return "weights do not match uvs";
	att.vertices = [];
	return repairWeights(att.weights, `mesh "${att.name}"`, boneIds, rootId, fixed);
}
function repairSkins(doc, note) {
	if (!doc.skins.length) {
		doc.skins.push(newSkin("default"));
		note("the skeleton had no default skin");
	}
	dedupeIds(doc.skins, "skin", note);
	dedupeNames(doc.skins, "skin", "skin", note);
	const slotIds = new Set(doc.slots.map((s) => s.id));
	const boneIds = new Set(doc.bones.map((b) => b.id));
	for (const skin of doc.skins) {
		skin.bones = (skin.bones ?? []).filter((id) => boneIds.has(id));
		skin.attachments ??= {};
		for (const slotId of Object.keys(skin.attachments)) {
			const perSlot = skin.attachments[slotId];
			if (!slotIds.has(slotId) || !perSlot || typeof perSlot !== "object") {
				delete skin.attachments[slotId];
				note(`skin "${skin.name}": attachments of a missing slot removed`);
				continue;
			}
			for (const name of Object.keys(perSlot)) {
				const problem = attachmentProblem(perSlot[name], boneIds, slotIds, doc.bones[0].id, note);
				if (problem) {
					delete perSlot[name];
					note(`skin "${skin.name}": attachment "${name}" removed (${problem})`);
				}
			}
		}
	}
	const synced = syncLinkedMeshes(doc);
	if (synced) note(`linked meshes were brought in line with their source (${synced})`);
}
function repairConstraints(doc, note) {
	dedupeIds(doc.constraints, "constraint", note);
	const boneById = new Map(doc.bones.map((b) => [b.id, b]));
	const slotIds = new Set(doc.slots.map((s) => s.id));
	const keep = doc.constraints.filter((c) => {
		const problem = constraintProblem(c, boneById, slotIds);
		if (problem) note(`constraint "${c.name}" removed (${problem})`);
		else if (c.type === "physics") repairPhysics(c, note);
		return !problem;
	});
	if (keep.length !== doc.constraints.length) doc.constraints = keep;
	dedupeNames(doc.constraints, "constraint", "constraint", note);
}
/** Values the simulation cannot run with (a step of 0 seconds, a negative mass or damping) are put back to something it can. */
function repairPhysics(c, note) {
	const fix = (what, ok, set) => {
		if (ok) return;
		set();
		note(`constraint "${c.name}": invalid ${what} reset`);
	};
	fix("fps", c.fps > 0, () => c.fps = 60);
	fix("mass", c.mass > 0, () => c.mass = 1);
	fix("damping", c.damping >= 0 && c.damping <= 1, () => c.damping = Math.min(1, Math.max(0, c.damping)));
	fix("limit", c.limit >= 0, () => c.limit = 5e3);
	if (!c.global || typeof c.global !== "object") c.global = {
		inertia: false,
		strength: false,
		damping: false,
		mass: false,
		wind: false,
		gravity: false,
		mix: false
	};
	for (const p of PHYSICS_PARAMS) c.global[p] = c.global[p] === true;
}
function constraintProblem(c, boneById, slotIds) {
	if (!c || c.type !== "ik" && c.type !== "transform" && c.type !== "slider" && c.type !== "path" && c.type !== "physics") return "unknown type";
	if (c.type === "physics") {
		if (!boneById.has(c.bone)) return "bone does not exist";
		if (c.scaleY !== "none" && c.scaleY !== "uniform" && c.scaleY !== "volume") return "unknown mode";
		if (![
			c.x,
			c.y,
			c.rotate,
			c.scaleX,
			c.shearX,
			c.limit,
			c.fps,
			c.inertia,
			c.strength,
			c.damping,
			c.mass,
			c.wind,
			c.gravity,
			c.mix
		].every(finite)) return "a value is not a number";
		return null;
	}
	if (c.type === "slider") {
		if (c.bone !== null && !boneById.has(c.bone)) return "driver bone does not exist";
		if (!TRANSFORM_PROPS.includes(c.property)) return "unknown property";
		if (![
			c.mix,
			c.time,
			c.from,
			c.to,
			c.scale,
			c.max
		].every(finite)) return "a value is not a number";
		return null;
	}
	if (c.type === "path") {
		if (!Array.isArray(c.bones) || c.bones.length === 0 || c.bones.some((id) => !boneById.has(id))) return "bone does not exist";
		if (!slotIds.has(c.target)) return "target slot does not exist";
		if (!PATH_POSITION_MODES.includes(c.positionMode) || !PATH_SPACING_MODES.includes(c.spacingMode) || !PATH_ROTATE_MODES.includes(c.rotateMode)) return "unknown mode";
		if (![
			c.offsetRotation,
			c.position,
			c.spacing
		].every(finite) || !c.mix || ![
			c.mix.rotate,
			c.mix.x,
			c.mix.y
		].every(finite)) return "a value is not a number";
		return null;
	}
	if (!Array.isArray(c.bones) || c.bones.length === 0 || c.bones.some((id) => !boneById.has(id))) return "bone does not exist";
	if (c.type === "ik") {
		if (!boneById.has(c.target)) return "target does not exist";
		if (c.bones.length > 2) return "more than two bones";
		if (!boneById.get(c.bones[0]).parent) return "the root bone cannot be constrained by IK (the official runtimes crash on it)";
		if (c.bones.length === 2 && boneById.get(c.bones[1]).parent !== c.bones[0]) return "the second bone is not a child of the first";
		if (!finite(c.mix) || !finite(c.softness)) return "mix or softness is not a number";
		return null;
	}
	if (!boneById.has(c.source)) return "source does not exist";
	if (!Array.isArray(c.properties)) return "no properties";
	for (const f of c.properties) {
		if (!TRANSFORM_PROPS.includes(f.prop) || !finite(f.offset) || !Array.isArray(f.to)) return "invalid property";
		for (const t of f.to) if (!TRANSFORM_PROPS.includes(t.prop) || !finite(t.offset) || !finite(t.max) || !finite(t.scale)) return "invalid mapped property";
	}
	if (!c.offsets || !c.mix || Object.values(c.offsets).some((v) => !finite(v)) || Object.values(c.mix).some((v) => !finite(v))) return "offsets or mix is not a number";
	return null;
}
function repairEvents(doc, note) {
	dedupeIds(doc.events, "event", note);
	dedupeNames(doc.events, "event", "event", note);
	for (const e of doc.events) {
		if (!finite(e.int)) e.int = 0;
		if (!finite(e.float)) e.float = 0;
		if (!isString(e.string)) e.string = "";
		if (e.audio !== void 0 && (!isString(e.audio) || !e.audio)) {
			delete e.audio;
			delete e.volume;
			delete e.balance;
			note(`event "${e.name}": its sound was not a path and was removed`);
		}
		if (e.audio === void 0) {
			delete e.volume;
			delete e.balance;
		} else {
			if (e.volume !== void 0 && (!finite(e.volume) || e.volume < 0 || e.volume > 1)) e.volume = finite(e.volume) ? Math.min(1, Math.max(0, e.volume)) : 1;
			if (e.balance !== void 0 && (!finite(e.balance) || e.balance < -1 || e.balance > 1)) e.balance = finite(e.balance) ? Math.min(1, Math.max(-1, e.balance)) : 0;
		}
	}
}
/**
* Drops invalid keys, sorts by time, merges keys at the same time (the later one wins) and removes malformed curves.
* `channels` = required length of `value` ('any' = not checked). Returns true when anything changed.
*/
function cleanKeys(keys, channels, curveChannels) {
	const before = keys.slice();
	let changed = false;
	const valid = keys.filter((k) => {
		if (!k || !finite(k.time) || k.time < 0) return false;
		if (channels === "any") return true;
		return Array.isArray(k.value) && k.value.length === channels && k.value.every(finite);
	});
	valid.sort((a, b) => a.time - b.time);
	const merged = [];
	for (const k of valid) if (merged.length && Math.abs(merged[merged.length - 1].time - k.time) <= 1e-4) merged[merged.length - 1] = k;
	else merged.push(k);
	for (const k of merged) {
		const c = k.curve;
		if (c === void 0 || c === "stepped") continue;
		if (!Array.isArray(c) || c.length !== curveChannels * 4 || !c.every(finite)) {
			delete k.curve;
			changed = true;
		}
	}
	if (changed || merged.length !== before.length || merged.some((k, i) => k !== before[i])) {
		keys.splice(0, keys.length, ...merged);
		return true;
	}
	return false;
}
function repairAnimations(doc, note) {
	dedupeIds(doc.animations, "animation", note);
	dedupeNames(doc.animations, "animation", "animation", note);
	const boneIds = new Set(doc.bones.map((b) => b.id));
	const slotIds = new Set(doc.slots.map((s) => s.id));
	const eventIds = new Set(doc.events.map((e) => e.id));
	const constraints = new Map(doc.constraints.map((c) => [c.id, c]));
	const skins = new Map(doc.skins.map((s) => [s.id, s]));
	for (const a of doc.animations) {
		const where = `animation "${a.name}"`;
		a.bones ??= {};
		a.slots ??= {};
		a.ik ??= {};
		a.transform ??= {};
		a.slider ??= {};
		a.path ??= {};
		a.physics ??= {};
		a.deform ??= {};
		a.drawOrder ??= [];
		a.events ??= [];
		if (a.markers !== void 0) {
			const clean = cleanMarkers(a.markers, a.duration);
			if (JSON.stringify(clean) !== JSON.stringify(a.markers)) note(`${where}: markers repaired`);
			if (clean.length) a.markers = clean;
			else delete a.markers;
		}
		if (a.play !== void 0) {
			const clean = cleanPlay(a.play, a.duration);
			if (JSON.stringify(clean) !== JSON.stringify(a.play)) note(`${where}: playback settings repaired`);
			a.play = clean;
		}
		for (const id of Object.keys(a.bones)) {
			const tl = a.bones[id];
			if (!boneIds.has(id) || !tl || typeof tl !== "object") {
				delete a.bones[id];
				note(`${where}: timelines of a missing bone removed`);
				continue;
			}
			const spec = {
				rotate: 1,
				translate: 2,
				translatex: 1,
				translatey: 1,
				scale: 2,
				scalex: 1,
				scaley: 1,
				shear: 2,
				shearx: 1,
				sheary: 1
			};
			for (const prop of Object.keys(tl)) {
				const keys = tl[prop];
				if (!(prop in spec) || !Array.isArray(keys)) {
					delete tl[prop];
					note(`${where}: invalid bone timeline removed`);
				} else if (cleanKeys(keys, spec[prop], spec[prop])) note(`${where}: bone ${prop} keys repaired`);
			}
		}
		for (const id of Object.keys(a.slots)) {
			const tl = a.slots[id];
			if (!slotIds.has(id) || !tl || typeof tl !== "object") {
				delete a.slots[id];
				note(`${where}: timelines of a missing slot removed`);
				continue;
			}
			if (tl.attachment) {
				if (!Array.isArray(tl.attachment)) delete tl.attachment;
				else {
					for (const k of tl.attachment) if (k && k.name !== null && !isString(k.name)) k.name = null;
					if (cleanKeys(tl.attachment, "any", 0)) note(`${where}: attachment keys repaired`);
				}
			}
			if (tl.rgba) {
				if (!Array.isArray(tl.rgba)) delete tl.rgba;
				else if (cleanKeys(tl.rgba, 4, 4)) note(`${where}: color keys repaired`);
			}
			if (tl.rgba2) {
				if (!Array.isArray(tl.rgba2)) delete tl.rgba2;
				else if (cleanKeys(tl.rgba2, 7, 7)) note(`${where}: two-color keys repaired`);
			}
			if (tl.rgba2 && tl.rgba) {
				delete tl.rgba;
				note(`${where}: color keys next to two-color keys removed`);
			}
			if (tl.rgba2?.length) {
				const slot = doc.slots.find((s) => s.id === id);
				if (slot && !slot.dark) {
					slot.dark = [
						0,
						0,
						0
					];
					note(`${where}: slot "${slot.name}" got a dark color for its two-color keys`);
				}
			}
		}
		for (const id of Object.keys(a.ik)) {
			const c = constraints.get(id);
			if (!c || c.type !== "ik" || !Array.isArray(a.ik[id])) {
				delete a.ik[id];
				note(`${where}: IK timeline of a missing constraint removed`);
				continue;
			}
			for (const k of a.ik[id]) {
				if (!k) continue;
				k.bendPositive = !!k.bendPositive;
				k.compress = !!k.compress;
				k.stretch = !!k.stretch;
			}
			if (cleanKeys(a.ik[id], 2, 2)) note(`${where}: IK keys repaired`);
		}
		for (const id of Object.keys(a.transform)) {
			const c = constraints.get(id);
			if (!c || c.type !== "transform" || !Array.isArray(a.transform[id])) {
				delete a.transform[id];
				note(`${where}: transform timeline of a missing constraint removed`);
				continue;
			}
			if (cleanKeys(a.transform[id], 6, 6)) note(`${where}: transform mix keys repaired`);
		}
		for (const id of Object.keys(a.slider)) {
			const c = constraints.get(id);
			const tl = a.slider[id];
			if (!c || c.type !== "slider" || !tl || typeof tl !== "object") {
				delete a.slider[id];
				note(`${where}: slider timeline of a missing slider removed`);
				continue;
			}
			for (const prop of ["time", "mix"]) {
				const keys = tl[prop];
				if (keys === void 0) continue;
				if (!Array.isArray(keys)) delete tl[prop];
				else if (cleanKeys(keys, 1, 1)) note(`${where}: slider ${prop} keys repaired`);
			}
		}
		for (const id of Object.keys(a.path)) {
			const c = constraints.get(id);
			const tl = a.path[id];
			if (!c || c.type !== "path" || !tl || typeof tl !== "object") {
				delete a.path[id];
				note(`${where}: path timeline of a missing constraint removed`);
				continue;
			}
			const spec = {
				position: 1,
				spacing: 1,
				mix: 3
			};
			for (const prop of Object.keys(tl)) {
				const keys = tl[prop];
				if (!(prop in spec) || !Array.isArray(keys)) {
					delete tl[prop];
					note(`${where}: invalid path timeline removed`);
				} else if (cleanKeys(keys, spec[prop], spec[prop])) note(`${where}: path ${prop} keys repaired`);
			}
		}
		for (const id of Object.keys(a.physics)) {
			const c = constraints.get(id);
			const tl = a.physics[id];
			if (id !== "*" && (!c || c.type !== "physics") || !tl || typeof tl !== "object") {
				delete a.physics[id];
				note(`${where}: physics timeline of a missing constraint removed`);
				continue;
			}
			for (const prop of Object.keys(tl)) {
				const keys = tl[prop];
				if (!(prop === "reset" || PHYSICS_PARAMS.includes(prop)) || !Array.isArray(keys)) {
					delete tl[prop];
					note(`${where}: invalid physics timeline removed`);
					continue;
				}
				if (cleanKeys(keys, 1, 1)) note(`${where}: physics ${prop} keys repaired`);
				if (prop === "mass") for (const k of keys) k.value[0] = Math.max(k.value[0], 1e-4);
				if (prop === "damping") for (const k of keys) k.value[0] = Math.min(1, Math.max(k.value[0], 0));
			}
		}
		repairDeform(doc, a, skins, boneIds, note, where);
		repairSequences(a, skins, note, where);
		for (const k of a.drawOrder) {
			const seen = /* @__PURE__ */ new Set();
			k.order = (Array.isArray(k.order) ? k.order : []).filter((id) => slotIds.has(id) && !seen.has(id) && !!seen.add(id));
		}
		if (cleanKeys(a.drawOrder, "any", 0)) note(`${where}: draw order keys repaired`);
		if (a.drawOrderFolder !== void 0) {
			const folderIds = new Map((doc.drawOrderFolders ?? []).map((f) => [f.id, new Set(f.slots)]));
			if (!a.drawOrderFolder || typeof a.drawOrderFolder !== "object") a.drawOrderFolder = {};
			for (const id of Object.keys(a.drawOrderFolder)) {
				const members = folderIds.get(id);
				const keys = a.drawOrderFolder[id];
				if (!members || !Array.isArray(keys)) {
					delete a.drawOrderFolder[id];
					note(`${where}: keys of a missing draw order folder removed`);
					continue;
				}
				for (const k of keys) {
					const seen = /* @__PURE__ */ new Set();
					k.order = (Array.isArray(k.order) ? k.order : []).filter((s) => members.has(s) && !seen.has(s) && !!seen.add(s));
				}
				if (cleanKeys(keys, "any", 0)) note(`${where}: draw order folder keys repaired`);
				if (!keys.length) delete a.drawOrderFolder[id];
			}
			if (!Object.keys(a.drawOrderFolder).length) delete a.drawOrderFolder;
		}
		const before = a.events.length;
		a.events = a.events.filter((k) => eventIds.has(k.event));
		if (a.events.length !== before) note(`${where}: keys of a missing event removed`);
		a.events = a.events.filter((k) => finite(k.time) && k.time >= 0);
		a.events.sort((x, y) => x.time - y.time);
		const end = animationEndTime(a);
		if (!finite(a.duration) || a.duration <= 0 || a.duration < end - 1e-6) {
			a.duration = Math.max(end, 1 / doc.fps);
			note(`${where}: duration was shorter than its last key`);
		}
	}
}
/** Sequence keys: only for a region or mesh that has a sequence, sorted, one key per time, every field a valid value. */
function repairSequences(a, skins, note, where) {
	if (a.sequence === void 0) return;
	if (!a.sequence || typeof a.sequence !== "object") {
		delete a.sequence;
		note(`${where}: invalid sequence timelines removed`);
		return;
	}
	for (const skinId of Object.keys(a.sequence)) {
		const skin = skins.get(skinId);
		const perSkin = a.sequence[skinId];
		if (!skin || !perSkin || typeof perSkin !== "object") {
			delete a.sequence[skinId];
			note(`${where}: sequence timelines of a missing skin removed`);
			continue;
		}
		for (const slotId of Object.keys(perSkin)) {
			const perSlot = perSkin[slotId];
			for (const name of Object.keys(perSlot ?? {})) {
				const att = skin.attachments[slotId]?.[name];
				const keys = perSlot[name];
				if (!att || att.type !== "region" && att.type !== "mesh" || !att.sequence || !Array.isArray(keys)) {
					delete perSlot[name];
					note(`${where}: sequence timeline of "${name}" removed (it has no sequence)`);
					continue;
				}
				const cleaned = keys.filter((k) => k && typeof k === "object" && finite(k.time) && k.time >= 0).map((k) => cleanSequenceKey(k));
				cleaned.sort((x, y) => x.time - y.time);
				const unique = cleaned.filter((k, i) => i === cleaned.length - 1 || Math.abs(cleaned[i + 1].time - k.time) > 1e-6);
				const same = unique.length === keys.length && unique.every((k, i) => k.time === keys[i].time && k.mode === keys[i].mode && k.index === keys[i].index && k.delay === keys[i].delay);
				if (!same) note(`${where}: sequence keys of "${name}" repaired`);
				if (!same) perSlot[name] = unique;
				if (unique.length === 0) delete perSlot[name];
			}
			if (!perSlot || Object.keys(perSlot).length === 0) delete perSkin[slotId];
		}
		if (Object.keys(perSkin).length === 0) delete a.sequence[skinId];
	}
	if (Object.keys(a.sequence).length === 0) delete a.sequence;
}
function repairDeform(doc, a, skins, boneIds, note, where) {
	const has = (id) => boneIds.has(id);
	for (const skinId of Object.keys(a.deform)) {
		const skin = skins.get(skinId);
		const perSkin = a.deform[skinId];
		if (!skin || !perSkin || typeof perSkin !== "object") {
			delete a.deform[skinId];
			note(`${where}: deform timelines of a missing skin removed`);
			continue;
		}
		for (const slotId of Object.keys(perSkin)) {
			const perSlot = perSkin[slotId];
			for (const att of Object.keys(perSlot ?? {})) {
				const mesh = skin.attachments[slotId]?.[att];
				const keys = perSlot[att];
				if (!mesh || mesh.type !== "mesh" && mesh.type !== "path" || !Array.isArray(keys)) {
					delete perSlot[att];
					note(`${where}: deform timeline of a missing mesh "${att}" removed`);
					continue;
				}
				const expected = deformLength(mesh, has);
				if (keys.some((k) => !k || !Array.isArray(k.value) || k.value.length !== expected || !k.value.every(finite))) {
					delete perSlot[att];
					note(`${where}: deform keys of "${att}" no longer match the mesh and were removed`);
					continue;
				}
				if (cleanKeys(keys, "any", 1)) note(`${where}: deform keys of "${att}" repaired`);
			}
			if (!perSlot || Object.keys(perSlot).length === 0) delete perSkin[slotId];
		}
		if (Object.keys(perSkin).length === 0) delete a.deform[skinId];
	}
}
//#endregion
//#region vendor/bone-2d/src/core/path.ts
var NONE = -1;
var BEFORE = -2;
var AFTER = -3;
function newPathScratch() {
	return {
		spaces: [],
		positions: [],
		world: [],
		curves: [],
		segments: []
	};
}
/** `Utils.setArraySize`: the array keeps its old values, new entries are zero. */
function setSize(array, size) {
	const old = array.length;
	if (old === size) return array;
	array.length = size;
	for (let i = old; i < size; i++) array[i] = 0;
	return array;
}
/** `VertexAttachment.computeWorldVertices(…, start, count, out, offset, 2)` for already transformed points. */
function slice(points, start, count, out, offset) {
	for (let i = 0; i < count; i++) out[offset + i] = points[start + i];
}
/**
* Position (x, y) and angle (radians) for every space of the constraint, `out[o..o+2]` per space.
* `tangents` makes the angle available for every space (rotate mode `tangent`).
*/
function computeWorldPositions(path, scratch, spacesCount, tangents) {
	const closed = path.closed;
	const points = path.points;
	let position = path.position;
	const spaces = scratch.spaces;
	const out = setSize(scratch.positions, spacesCount * 3 + 2);
	let world = scratch.world;
	let verticesLength = path.verticesLength;
	let curveCount = verticesLength / 6;
	let prevCurve = NONE;
	if (!path.constantSpeed) {
		const lengths = path.lengths;
		curveCount -= closed ? 1 : 2;
		const pathLength = lengths[curveCount];
		if (path.positionMode === "percent") position *= pathLength;
		let multiplier;
		switch (path.spacingMode) {
			case "percent":
				multiplier = pathLength;
				break;
			case "proportional":
				multiplier = pathLength / spacesCount;
				break;
			default: multiplier = 1;
		}
		world = setSize(scratch.world, 8);
		for (let i = 0, o = 0, curve = 0; i < spacesCount; i++, o += 3) {
			const space = spaces[i] * multiplier;
			position += space;
			let p = position;
			if (closed) {
				p %= pathLength;
				if (p < 0) p += pathLength;
				curve = 0;
			} else if (p < 0) {
				if (prevCurve !== BEFORE) {
					prevCurve = BEFORE;
					slice(points, 2, 4, world, 0);
				}
				addBeforePosition(p, world, 0, out, o);
				continue;
			} else if (p > pathLength) {
				if (prevCurve !== AFTER) {
					prevCurve = AFTER;
					slice(points, verticesLength - 6, 4, world, 0);
				}
				addAfterPosition(p - pathLength, world, 0, out, o);
				continue;
			}
			for (;; curve++) {
				const length = lengths[curve];
				if (p > length) continue;
				if (curve === 0) p /= length;
				else {
					const prev = lengths[curve - 1];
					p = (p - prev) / (length - prev);
				}
				break;
			}
			if (curve !== prevCurve) {
				prevCurve = curve;
				if (closed && curve === curveCount) {
					slice(points, verticesLength - 4, 4, world, 0);
					slice(points, 0, 4, world, 4);
				} else slice(points, curve * 6 + 2, 8, world, 0);
			}
			addCurvePosition(p, world[0], world[1], world[2], world[3], world[4], world[5], world[6], world[7], out, o, tangents || i > 0 && space === 0);
		}
		return out;
	}
	if (closed) {
		verticesLength += 2;
		world = setSize(scratch.world, verticesLength);
		slice(points, 2, verticesLength - 4, world, 0);
		slice(points, 0, 2, world, verticesLength - 4);
		world[verticesLength - 2] = world[0];
		world[verticesLength - 1] = world[1];
	} else {
		curveCount--;
		verticesLength -= 4;
		world = setSize(scratch.world, verticesLength);
		slice(points, 2, verticesLength, world, 0);
	}
	const curves = setSize(scratch.curves, curveCount);
	let pathLength = 0;
	let x1 = world[0];
	let y1 = world[1];
	let cx1 = 0;
	let cy1 = 0;
	let cx2 = 0;
	let cy2 = 0;
	let x2 = 0;
	let y2 = 0;
	let tmpx = 0;
	let tmpy = 0;
	let dddfx = 0;
	let dddfy = 0;
	let ddfx = 0;
	let ddfy = 0;
	let dfx = 0;
	let dfy = 0;
	for (let i = 0, w = 2; i < curveCount; i++, w += 6) {
		cx1 = world[w];
		cy1 = world[w + 1];
		cx2 = world[w + 2];
		cy2 = world[w + 3];
		x2 = world[w + 4];
		y2 = world[w + 5];
		tmpx = (x1 - cx1 * 2 + cx2) * .1875;
		tmpy = (y1 - cy1 * 2 + cy2) * .1875;
		dddfx = ((cx1 - cx2) * 3 - x1 + x2) * .09375;
		dddfy = ((cy1 - cy2) * 3 - y1 + y2) * .09375;
		ddfx = tmpx * 2 + dddfx;
		ddfy = tmpy * 2 + dddfy;
		dfx = (cx1 - x1) * .75 + tmpx + dddfx * .16666667;
		dfy = (cy1 - y1) * .75 + tmpy + dddfy * .16666667;
		pathLength += Math.sqrt(dfx * dfx + dfy * dfy);
		dfx += ddfx;
		dfy += ddfy;
		ddfx += dddfx;
		ddfy += dddfy;
		pathLength += Math.sqrt(dfx * dfx + dfy * dfy);
		dfx += ddfx;
		dfy += ddfy;
		pathLength += Math.sqrt(dfx * dfx + dfy * dfy);
		dfx += ddfx + dddfx;
		dfy += ddfy + dddfy;
		pathLength += Math.sqrt(dfx * dfx + dfy * dfy);
		curves[i] = pathLength;
		x1 = x2;
		y1 = y2;
	}
	if (path.positionMode === "percent") position *= pathLength;
	let multiplier;
	switch (path.spacingMode) {
		case "percent":
			multiplier = pathLength;
			break;
		case "proportional":
			multiplier = pathLength / spacesCount;
			break;
		default: multiplier = 1;
	}
	const segments = scratch.segments;
	let curveLength = 0;
	for (let i = 0, o = 0, curve = 0, segment = 0; i < spacesCount; i++, o += 3) {
		const space = spaces[i] * multiplier;
		position += space;
		let p = position;
		if (closed) {
			p %= pathLength;
			if (p < 0) p += pathLength;
			curve = 0;
			segment = 0;
		} else if (p < 0) {
			addBeforePosition(p, world, 0, out, o);
			continue;
		} else if (p > pathLength) {
			addAfterPosition(p - pathLength, world, verticesLength - 4, out, o);
			continue;
		}
		for (;; curve++) {
			const length = curves[curve];
			if (p > length) continue;
			if (curve === 0) p /= length;
			else {
				const prev = curves[curve - 1];
				p = (p - prev) / (length - prev);
			}
			break;
		}
		if (curve !== prevCurve) {
			prevCurve = curve;
			let ii = curve * 6;
			x1 = world[ii];
			y1 = world[ii + 1];
			cx1 = world[ii + 2];
			cy1 = world[ii + 3];
			cx2 = world[ii + 4];
			cy2 = world[ii + 5];
			x2 = world[ii + 6];
			y2 = world[ii + 7];
			tmpx = (x1 - cx1 * 2 + cx2) * .03;
			tmpy = (y1 - cy1 * 2 + cy2) * .03;
			dddfx = ((cx1 - cx2) * 3 - x1 + x2) * .006;
			dddfy = ((cy1 - cy2) * 3 - y1 + y2) * .006;
			ddfx = tmpx * 2 + dddfx;
			ddfy = tmpy * 2 + dddfy;
			dfx = (cx1 - x1) * .3 + tmpx + dddfx * .16666667;
			dfy = (cy1 - y1) * .3 + tmpy + dddfy * .16666667;
			curveLength = Math.sqrt(dfx * dfx + dfy * dfy);
			segments[0] = curveLength;
			for (ii = 1; ii < 8; ii++) {
				dfx += ddfx;
				dfy += ddfy;
				ddfx += dddfx;
				ddfy += dddfy;
				curveLength += Math.sqrt(dfx * dfx + dfy * dfy);
				segments[ii] = curveLength;
			}
			dfx += ddfx;
			dfy += ddfy;
			curveLength += Math.sqrt(dfx * dfx + dfy * dfy);
			segments[8] = curveLength;
			dfx += ddfx + dddfx;
			dfy += ddfy + dddfy;
			curveLength += Math.sqrt(dfx * dfx + dfy * dfy);
			segments[9] = curveLength;
			segment = 0;
		}
		p *= curveLength;
		for (;; segment++) {
			const length = segments[segment];
			if (p > length) continue;
			if (segment === 0) p /= length;
			else {
				const prev = segments[segment - 1];
				p = segment + (p - prev) / (length - prev);
			}
			break;
		}
		addCurvePosition(p * .1, x1, y1, cx1, cy1, cx2, cy2, x2, y2, out, o, tangents || i > 0 && space === 0);
	}
	return out;
}
function addBeforePosition(p, temp, i, out, o) {
	const x1 = temp[i];
	const y1 = temp[i + 1];
	const dx = temp[i + 2] - x1;
	const dy = temp[i + 3] - y1;
	const r = Math.atan2(dy, dx);
	out[o] = x1 + p * Math.cos(r);
	out[o + 1] = y1 + p * Math.sin(r);
	out[o + 2] = r;
}
function addAfterPosition(p, temp, i, out, o) {
	const x1 = temp[i + 2];
	const y1 = temp[i + 3];
	const dx = x1 - temp[i];
	const dy = y1 - temp[i + 1];
	const r = Math.atan2(dy, dx);
	out[o] = x1 + p * Math.cos(r);
	out[o + 1] = y1 + p * Math.sin(r);
	out[o + 2] = r;
}
function addCurvePosition(p, x1, y1, cx1, cy1, cx2, cy2, x2, y2, out, o, tangents) {
	if (p === 0 || Number.isNaN(p)) {
		out[o] = x1;
		out[o + 1] = y1;
		out[o + 2] = Math.atan2(cy1 - y1, cx1 - x1);
		return;
	}
	const tt = p * p;
	const ttt = tt * p;
	const u = 1 - p;
	const uu = u * u;
	const uuu = uu * u;
	const ut = u * p;
	const ut3 = ut * 3;
	const uut3 = u * ut3;
	const utt3 = ut3 * p;
	const x = x1 * uuu + cx1 * uut3 + cx2 * utt3 + x2 * ttt;
	const y = y1 * uuu + cy1 * uut3 + cy2 * utt3 + y2 * ttt;
	out[o] = x;
	out[o + 1] = y;
	if (tangents) {
		if (p < .001) out[o + 2] = Math.atan2(cy1 - y1, cx1 - x1);
		else out[o + 2] = Math.atan2(y - (y1 * uu + cy1 * ut * 2 + cy2 * tt), x - (x1 * uu + cx1 * ut * 2 + cx2 * tt));
	}
}
/**
* Lengths of the curves of a path in the setup pose, as the file format stores them: entry `i` is the distance from the start
* of the path to the end of curve `i`. `points` are world coordinates of all `3 * nodeCount` points. Each Bezier is measured
* by a fine polyline, so the numbers are far more accurate than the runtime's own per-frame estimate.
*/
function pathCurveLengths(points, nodeCount, closed) {
	const curves = closed ? nodeCount : nodeCount - 1;
	const out = [];
	let total = 0;
	const STEPS = 64;
	for (let i = 0; i < curves; i++) {
		const j = i + 1 === nodeCount ? 0 : i + 1;
		const x1 = points[(i * 3 + 1) * 2];
		const y1 = points[(i * 3 + 1) * 2 + 1];
		const cx1 = points[(i * 3 + 2) * 2];
		const cy1 = points[(i * 3 + 2) * 2 + 1];
		const cx2 = points[j * 3 * 2];
		const cy2 = points[j * 3 * 2 + 1];
		const x2 = points[(j * 3 + 1) * 2];
		const y2 = points[(j * 3 + 1) * 2 + 1];
		let px = x1;
		let py = y1;
		for (let s = 1; s <= STEPS; s++) {
			const t = s / STEPS;
			const u = 1 - t;
			const a = u * u * u;
			const b = 3 * u * u * t;
			const c = 3 * u * t * t;
			const d = t * t * t;
			const x = a * x1 + b * cx1 + c * cx2 + d * x2;
			const y = a * y1 + b * cy1 + c * cy2 + d * y2;
			total += Math.hypot(x - px, y - py);
			px = x;
			py = y;
		}
		out.push(total);
	}
	return out;
}
//#endregion
//#region vendor/bone-2d/src/core/rig/bone.ts
var Bone = class {
	data;
	skeleton;
	parent = null;
	children = [];
	/** Local pose (setup + animation). */
	x = 0;
	y = 0;
	rotation = 0;
	scaleX = 1;
	scaleY = 1;
	shearX = 0;
	shearY = 0;
	inherit = "normal";
	/** Applied local transform (matches the world transform after constraints). */
	ax = 0;
	ay = 0;
	arotation = 0;
	ascaleX = 1;
	ascaleY = 1;
	ashearX = 0;
	ashearY = 0;
	/** World transform: world = [a b; c d] * local + [worldX worldY]. */
	a = 1;
	b = 0;
	c = 0;
	d = 1;
	worldX = 0;
	worldY = 0;
	/**
	* Spine 4.3's lazy transforms. `world === skeleton.updateId`: the world transform is current.
	* `local === skeleton.updateId`: the applied local transform is stale because the world transform was modified.
	* Constraints edit the applied local (`a*`) or world values and invalidate what depends on them; a bone that
	* shows up again in the update cache only recomputes its world transform if it was invalidated.
	*/
	world = 0;
	local = 0;
	sorted = false;
	active = true;
	constructor(data, skeleton) {
		this.data = data;
		this.skeleton = skeleton;
		this.setToSetupPose();
	}
	setToSetupPose() {
		const d = this.data;
		this.x = d.x;
		this.y = d.y;
		this.rotation = d.rotation;
		this.scaleX = d.scaleX;
		this.scaleY = d.scaleY;
		this.shearX = d.shearX;
		this.shearY = d.shearY;
		this.inherit = d.inherit;
	}
	/** Update cache entry: computes the world transform unless it is already current. */
	update() {
		if (this.world !== this.skeleton.updateId) this.updateWorldTransform();
	}
	/** World transform from the parent's world transform and this bone's applied local transform. Children are not updated. */
	updateWorldTransform() {
		const skeleton = this.skeleton;
		if (this.local === skeleton.updateId) this.updateAppliedTransform();
		else this.world = skeleton.updateId;
		this.updateWorldTransformWith(this.ax, this.ay, this.arotation, this.ascaleX, this.ascaleY, this.ashearX, this.ashearY);
	}
	/** Makes sure the applied local transform reflects the current world transform (needed before reading or editing it). */
	validateApplied() {
		if (this.local === this.skeleton.updateId) this.updateAppliedTransform();
	}
	/** A constraint is about to edit the applied LOCAL transform: the world transform of this bone and its descendants becomes stale. */
	modifyLocal() {
		this.validateApplied();
		this.world = 0;
		this.resetWorld();
	}
	/** A constraint is about to edit the WORLD transform: the applied local transform becomes stale, descendants are invalidated. */
	modifyWorld() {
		const id = this.skeleton.updateId;
		this.local = id;
		this.world = id;
		this.resetWorld();
	}
	resetWorld() {
		const id = this.skeleton.updateId;
		for (const child of this.children) if (child.world === id) {
			if (child.local === id) child.updateAppliedTransform();
			child.world = 0;
			child.resetWorld();
		}
	}
	updateWorldTransformWith(x, y, rotation, scaleX, scaleY, shearX, shearY) {
		this.ax = x;
		this.ay = y;
		this.arotation = rotation;
		this.ascaleX = scaleX;
		this.ascaleY = scaleY;
		this.ashearX = shearX;
		this.ashearY = shearY;
		const skeleton = this.skeleton;
		const parent = this.parent;
		if (!parent) {
			const sx = skeleton.scaleX;
			const sy = skeleton.scaleY;
			const rx = (rotation + shearX) * DEG2RAD;
			const ry = (rotation + 90 + shearY) * DEG2RAD;
			this.a = Math.cos(rx) * scaleX * sx;
			this.b = Math.cos(ry) * scaleY * sx;
			this.c = Math.sin(rx) * scaleX * sy;
			this.d = Math.sin(ry) * scaleY * sy;
			this.worldX = x * sx + skeleton.x;
			this.worldY = y * sy + skeleton.y;
			return;
		}
		let pa = parent.a;
		let pb = parent.b;
		let pc = parent.c;
		let pd = parent.d;
		this.worldX = pa * x + pb * y + parent.worldX;
		this.worldY = pc * x + pd * y + parent.worldY;
		switch (this.inherit) {
			case "normal": {
				const rx = (rotation + shearX) * DEG2RAD;
				const ry = (rotation + 90 + shearY) * DEG2RAD;
				const la = Math.cos(rx) * scaleX;
				const lb = Math.cos(ry) * scaleY;
				const lc = Math.sin(rx) * scaleX;
				const ld = Math.sin(ry) * scaleY;
				this.a = pa * la + pb * lc;
				this.b = pa * lb + pb * ld;
				this.c = pc * la + pd * lc;
				this.d = pc * lb + pd * ld;
				return;
			}
			case "onlyTranslation": {
				const sx = skeleton.scaleX;
				const sy = skeleton.scaleY;
				const rx = (rotation + shearX) * DEG2RAD;
				const ry = (rotation + 90 + shearY) * DEG2RAD;
				this.a = Math.cos(rx) * scaleX * sx;
				this.b = Math.cos(ry) * scaleY * sx;
				this.c = Math.sin(rx) * scaleX * sy;
				this.d = Math.sin(ry) * scaleY * sy;
				break;
			}
			case "noRotationOrReflection": {
				const sx = skeleton.scaleX;
				const sy = skeleton.scaleY;
				const sxi = 1 / sx;
				const syi = 1 / sy;
				pa *= sxi;
				pc *= syi;
				let s = pa * pa + pc * pc;
				let r = 0;
				if (s > 10000000000000002e-26) {
					s = Math.abs(pa * pd * syi - pb * sxi * pc) / s;
					pb = pc * s;
					pd = pa * s;
					r = rotation - atan2Deg(pc, pa);
				} else {
					pa = 0;
					pc = 0;
					r = rotation - 90 + atan2Deg(pd, pb);
				}
				const rx = (r + shearX) * DEG2RAD;
				const ry = (r + shearY + 90) * DEG2RAD;
				const la = Math.cos(rx) * scaleX;
				const lb = Math.cos(ry) * scaleY;
				const lc = Math.sin(rx) * scaleX;
				const ld = Math.sin(ry) * scaleY;
				this.a = (pa * la - pb * lc) * sx;
				this.b = (pa * lb - pb * ld) * sx;
				this.c = (pc * la + pd * lc) * sy;
				this.d = (pc * lb + pd * ld) * sy;
				break;
			}
			case "noScale":
			case "noScaleOrReflection": {
				const sx = skeleton.scaleX;
				const sy = skeleton.scaleY;
				const sxi = 1 / sx;
				const syi = 1 / sy;
				const r = rotation * DEG2RAD;
				const cos = Math.cos(r);
				const sin = Math.sin(r);
				let za = (pa * cos + pb * sin) * sxi;
				let zc = (pc * cos + pd * sin) * syi;
				const zl = Math.sqrt(za * za + zc * zc);
				const s = zl > 0 ? 1 / zl : 0;
				za *= s;
				zc *= s;
				let zb = -zc;
				let zd = za;
				if (this.inherit === "noScale" && pa * pd - pb * pc < 0 !== (sx < 0 !== sy < 0)) {
					zb = -zb;
					zd = -zd;
				}
				const rx = shearX * DEG2RAD;
				const ry = (90 + shearY) * DEG2RAD;
				const la = Math.cos(rx) * scaleX;
				const lb = Math.cos(ry) * scaleY;
				const lc = Math.sin(rx) * scaleX;
				const ld = Math.sin(ry) * scaleY;
				this.a = (za * la + zb * lc) * sx;
				this.b = (za * lb + zb * ld) * sx;
				this.c = (zc * la + zd * lc) * sy;
				this.d = (zc * lb + zd * ld) * sy;
				break;
			}
		}
	}
	/** Recomputes the applied local transform from the (possibly modified) world transform. */
	updateAppliedTransform() {
		const skeleton = this.skeleton;
		this.local = 0;
		this.world = skeleton.updateId;
		const sx = skeleton.scaleX;
		const sy = skeleton.scaleY;
		const parent = this.parent;
		if (!parent) {
			const sxi = 1 / sx;
			const syi = 1 / sy;
			this.ax = (this.worldX - skeleton.x) * sxi;
			this.ay = (this.worldY - skeleton.y) * syi;
			this.set5(this.a * sxi, this.b * sxi, this.c * syi, this.d * syi, 0);
			return;
		}
		let pa = parent.a;
		const pb = parent.b;
		let pc = parent.c;
		const pd = parent.d;
		const pad = pa * pd - pb * pc;
		const pid = pad === 0 || !Number.isFinite(1 / pad) ? 0 : 1 / pad;
		const ia = pd * pid;
		const ib = pb * pid;
		const ic = pc * pid;
		const id = pa * pid;
		const dx = this.worldX - parent.worldX;
		const dy = this.worldY - parent.worldY;
		this.ax = dx * ia - dy * ib;
		this.ay = dy * id - dx * ic;
		switch (this.inherit) {
			case "normal":
				this.set5(ia * this.a - ib * this.c, ia * this.b - ib * this.d, id * this.c - ic * this.a, id * this.d - ic * this.b, 0);
				break;
			case "onlyTranslation": {
				const sxi = 1 / sx;
				const syi = 1 / sy;
				this.set5(this.a * sxi, this.b * sxi, this.c * syi, this.d * syi, 0);
				break;
			}
			case "noRotationOrReflection": {
				const sxi = 1 / sx;
				const syi = 1 / sy;
				pa *= sxi;
				pc *= syi;
				const wa = this.a * sxi;
				const wb = this.b * sxi;
				const wc = this.c * syi;
				const wd = this.d * syi;
				const sd = pa * pa + pc * pc;
				const s = sd > 0 ? 1 / sd : 0;
				const dd = Math.abs(pad * sxi * syi);
				const det = dd > 0 ? 1 / dd : 0;
				this.set5((pa * wa + pc * wc) * s, (pa * wb + pc * wd) * s, (pa * wc - pc * wa) * det, (pa * wd - pc * wb) * det, atan2Deg(pc, pa));
				break;
			}
			case "noScale":
			case "noScaleOrReflection": {
				const sxi = 1 / sx;
				const syi = 1 / sy;
				const wa = this.a * sxi;
				const wb = this.b * sxi;
				const wc = this.c * syi;
				const wd = this.d * syi;
				let tx = pd * this.a - pb * this.c;
				let ty = pa * this.c - pc * this.a;
				if (pad < 0) {
					tx = -tx;
					ty = -ty;
				}
				let r = atan2Deg(ty, tx);
				this.arotation = r;
				r *= DEG2RAD;
				const cos = Math.cos(r);
				const sin = Math.sin(r);
				let za = (pa * cos + pb * sin) * sxi;
				let zc = (pc * cos + pd * sin) * syi;
				const zl = Math.sqrt(za * za + zc * zc);
				const s = zl > 0 ? 1 / zl : 0;
				za *= s;
				zc *= s;
				const si = this.inherit === "noScale" && pad < 0 !== (sx < 0 !== sy < 0) ? -1 : 1;
				this.set4(za * wa + zc * wc, za * wb + zc * wd, (za * wc - zc * wa) * si, (za * wd - zc * wb) * si);
			}
		}
	}
	set4(ra, rb, rc, rd) {
		const x = ra * ra + rc * rc;
		const y = rb * rb + rd * rd;
		if (x > 10000000000000002e-26) {
			this.ashearX = atan2Deg(rc, ra);
			this.ascaleX = Math.sqrt(x);
		} else {
			this.ashearX = 0;
			this.ascaleX = 0;
		}
		this.ascaleY = Math.sqrt(y);
		if (y > 10000000000000002e-26) {
			this.ashearY = atan2Deg(rd, rb);
			if (ra * rd - rb * rc < 0) {
				this.ascaleY = -this.ascaleY;
				this.ashearY += 90;
			} else this.ashearY -= 90;
			if (this.ashearY > 180) this.ashearY -= 360;
			else if (this.ashearY <= -180) this.ashearY += 360;
		} else this.ashearY = 0;
	}
	set5(ra, rb, rc, rd, ro) {
		this.ashearX = 0;
		const x = ra * ra + rc * rc;
		const y = rb * rb + rd * rd;
		if (x > 10000000000000002e-26) {
			const r = atan2Deg(rc, ra);
			this.arotation = r + ro;
			this.ascaleX = Math.sqrt(x);
			this.ascaleY = Math.sqrt(y);
			if (y > 10000000000000002e-26) {
				this.ashearY = atan2Deg(rd, rb);
				if (ra * rd - rb * rc < 0) {
					this.ascaleY = -this.ascaleY;
					this.ashearY += 90 - r;
				} else this.ashearY -= 90 + r;
				if (this.ashearY > 180) this.ashearY -= 360;
				else if (this.ashearY <= -180) this.ashearY += 360;
			} else this.ashearY = 0;
		} else {
			this.ascaleX = 0;
			this.ascaleY = Math.sqrt(y);
			this.ashearY = 0;
			this.arotation = y > 10000000000000002e-26 ? atan2Deg(rd, rb) - 90 + ro : ro;
		}
	}
	worldToLocal(wx, wy, out = [0, 0]) {
		const det = this.a * this.d - this.b * this.c;
		if (!(Math.abs(det) > 1e-12)) {
			out[0] = 0;
			out[1] = 0;
			return out;
		}
		const x = wx - this.worldX;
		const y = wy - this.worldY;
		out[0] = (x * this.d - y * this.b) / det;
		out[1] = (y * this.a - x * this.c) / det;
		return out;
	}
	localToWorld(lx, ly, out = [0, 0]) {
		out[0] = lx * this.a + ly * this.b + this.worldX;
		out[1] = lx * this.c + ly * this.d + this.worldY;
		return out;
	}
	get worldRotationX() {
		return atan2Deg(this.c, this.a);
	}
	get worldRotationY() {
		return atan2Deg(this.d, this.b);
	}
	get worldScaleX() {
		return Math.sqrt(this.a * this.a + this.c * this.c);
	}
	get worldScaleY() {
		return Math.sqrt(this.b * this.b + this.d * this.d);
	}
	/** Tip of the bone in world space. */
	get tipX() {
		return this.worldX + this.a * this.data.length;
	}
	get tipY() {
		return this.worldY + this.c * this.data.length;
	}
};
var Slot = class {
	data;
	bone;
	color = [
		1,
		1,
		1,
		1
	];
	dark = null;
	attachmentName = null;
	/** Deform deltas for the current attachment (empty = none). */
	deform = [];
	/** The frame of the current attachment's sequence that a sequence timeline chose; -1 = none (the setup frame shows). */
	sequenceIndex = -1;
	constructor(data, bone) {
		this.data = data;
		this.bone = bone;
		this.setToSetupPose();
	}
	setToSetupPose() {
		const d = this.data;
		this.color = [
			d.color[0],
			d.color[1],
			d.color[2],
			d.color[3]
		];
		this.dark = d.dark ? [
			d.dark[0],
			d.dark[1],
			d.dark[2]
		] : null;
		this.attachmentName = d.attachment;
		this.deform = [];
		this.sequenceIndex = -1;
	}
};
//#endregion
//#region vendor/bone-2d/src/core/rig/ik.ts
/** The IK constraint: one and two bone solvers. */
var IkConstraint = class {
	kind = "ik";
	data;
	bones;
	target;
	mix;
	softness;
	bendDirection;
	compress;
	stretch;
	active = true;
	constructor(data, skeleton) {
		this.data = data;
		this.bones = data.bones.map((i) => skeleton.bones[i]);
		this.target = skeleton.bones[data.target];
		this.mix = data.mix;
		this.softness = data.softness;
		this.bendDirection = data.bendDirection;
		this.compress = data.compress;
		this.stretch = data.stretch;
	}
	setToSetupPose() {
		const d = this.data;
		this.mix = d.mix;
		this.softness = d.softness;
		this.bendDirection = d.bendDirection;
		this.compress = d.compress;
		this.stretch = d.stretch;
	}
	sourceActive() {
		return this.target.active;
	}
	sort(skeleton) {
		this.active = this.target.active;
		if (!this.active) return;
		skeleton.sortBone(this.target);
		const parent = this.bones[0];
		skeleton.sortBone(parent);
		skeleton.cache.push(this);
		parent.sorted = false;
		skeleton.sortReset(parent.children);
	}
	update() {
		if (this.mix === 0) return;
		const t = this.target;
		const sy = this.data.scaleY;
		if (this.bones.length === 1) apply1(this.bones[0], t.worldX, t.worldY, this.compress, this.stretch, sy, this.mix);
		else apply2(this.bones[0], this.bones[1], t.worldX, t.worldY, this.bendDirection, this.stretch, sy, this.softness, this.mix);
	}
};
function scaleYFactor(mode, s) {
	if (mode === "uniform") return s;
	if (mode === "volume") return 1 / (s < .7 ? .25 + .642857 * s : s);
	return 1;
}
function apply1(bone, targetX, targetY, compress, stretch, scaleYMode, alpha) {
	bone.modifyLocal();
	const p = bone.parent;
	if (!p) return;
	const skeleton = bone.skeleton;
	const pa = p.a;
	let pb = p.b;
	const pc = p.c;
	let pd = p.d;
	let rotationIK = -bone.ashearX - bone.arotation;
	let tx = 0;
	let ty = 0;
	switch (bone.inherit) {
		case "onlyTranslation":
			tx = (targetX - bone.worldX) * signum(skeleton.scaleX);
			ty = (targetY - bone.worldY) * signum(skeleton.scaleY);
			break;
		case "noRotationOrReflection": {
			const s = Math.abs(pa * pd - pb * pc) / Math.max(EPS, pa * pa + pc * pc);
			const sa = pa / skeleton.scaleX;
			const sc = pc / skeleton.scaleY;
			pb = -sc * s * skeleton.scaleX;
			pd = sa * s * skeleton.scaleY;
			rotationIK += atan2Deg(sc, sa);
			const x = targetX - p.worldX;
			const y = targetY - p.worldY;
			const d = pa * pd - pb * pc;
			if (Math.abs(d) <= 1e-5) {
				tx = 0;
				ty = 0;
			} else {
				tx = (x * pd - y * pb) / d - bone.ax;
				ty = (y * pa - x * pc) / d - bone.ay;
			}
			break;
		}
		default: {
			const x = targetX - p.worldX;
			const y = targetY - p.worldY;
			const d = pa * pd - pb * pc;
			if (Math.abs(d) <= 1e-5) {
				tx = 0;
				ty = 0;
			} else {
				tx = (x * pd - y * pb) / d - bone.ax;
				ty = (y * pa - x * pc) / d - bone.ay;
			}
		}
	}
	rotationIK += atan2Deg(ty, tx);
	if (bone.ascaleX < 0) rotationIK += 180;
	if (rotationIK > 180) rotationIK -= 360;
	else if (rotationIK <= -180) rotationIK += 360;
	let sx = bone.ascaleX;
	let sy = bone.ascaleY;
	if (compress || stretch) {
		if (bone.inherit === "noScale" || bone.inherit === "noScaleOrReflection") {
			tx = targetX - bone.worldX;
			ty = targetY - bone.worldY;
		}
		const b = bone.data.length * sx;
		if (b > 1e-5) {
			const dd = tx * tx + ty * ty;
			if (compress && dd < b * b || stretch && dd > b * b) {
				const s = (Math.sqrt(dd) / b - 1) * alpha + 1;
				sx *= s;
				sy *= scaleYFactor(scaleYMode, s);
			}
		}
	}
	bone.arotation += rotationIK * alpha;
	bone.ascaleX = sx;
	bone.ascaleY = sy;
}
function apply2(parent, child, targetX, targetY, bendDir, stretch, scaleYMode, softness, alpha) {
	if (parent.inherit !== "normal" || child.inherit !== "normal") return;
	parent.modifyLocal();
	child.modifyLocal();
	const pp = parent.parent;
	if (!pp) return;
	const px = parent.ax;
	const py = parent.ay;
	let psx = parent.ascaleX;
	let psy = parent.ascaleY;
	let sx = psx;
	let sy = psy;
	let csx = child.ascaleX;
	let os1 = 0;
	let os2 = 0;
	let s2 = 0;
	if (psx < 0) {
		psx = -psx;
		os1 = 180;
		s2 = -1;
	} else {
		os1 = 0;
		s2 = 1;
	}
	if (psy < 0) {
		psy = -psy;
		s2 = -s2;
	}
	if (csx < 0) {
		csx = -csx;
		os2 = 180;
	} else os2 = 0;
	const cx = child.ax;
	let cy = 0;
	let cwx = 0;
	let cwy = 0;
	let a = parent.a;
	let b = parent.b;
	let c = parent.c;
	let d = parent.d;
	const u = Math.abs(psx - psy) <= EPS;
	if (!u || stretch) {
		cy = 0;
		cwx = a * cx + parent.worldX;
		cwy = c * cx + parent.worldY;
	} else {
		cy = child.ay;
		cwx = a * cx + b * cy + parent.worldX;
		cwy = c * cx + d * cy + parent.worldY;
	}
	a = pp.a;
	b = pp.b;
	c = pp.c;
	d = pp.d;
	let id = a * d - b * c;
	let x = cwx - pp.worldX;
	let y = cwy - pp.worldY;
	id = Math.abs(id) <= 1e-5 ? 0 : 1 / id;
	const dx = (x * d - y * b) * id - px;
	const dy = (y * a - x * c) * id - py;
	const l1 = Math.sqrt(dx * dx + dy * dy);
	let l2 = child.data.length * csx;
	let a1 = 0;
	let a2 = 0;
	if (l1 < 1e-5) {
		apply1(parent, targetX, targetY, false, stretch, "none", alpha);
		child.ay = cy;
		child.arotation = 0;
		return;
	}
	x = targetX - pp.worldX;
	y = targetY - pp.worldY;
	let tx = (x * d - y * b) * id - px;
	let ty = (y * a - x * c) * id - py;
	let dd = tx * tx + ty * ty;
	if (softness !== 0) {
		softness *= psx * (csx + 1) * .5;
		const td = Math.sqrt(dd);
		const sd = td - l1 - l2 * psx + softness;
		if (sd > 0) {
			let p = Math.min(1, sd / (softness * 2)) - 1;
			p = (sd - softness * (1 - p * p)) / td;
			tx -= p * tx;
			ty -= p * ty;
			dd = tx * tx + ty * ty;
		}
	}
	let solved = false;
	if (u) {
		l2 *= psx;
		let cos = (dd - l1 * l1 - l2 * l2) / (2 * l1 * l2);
		if (cos < -1) {
			cos = -1;
			a2 = Math.PI * bendDir;
		} else if (cos > 1) {
			cos = 1;
			a2 = 0;
			if (stretch) {
				a = (Math.sqrt(dd) / (l1 + l2) - 1) * alpha + 1;
				sx *= a;
				sy *= scaleYFactor(scaleYMode, a);
			}
		} else a2 = Math.acos(cos) * bendDir;
		a = l1 + l2 * cos;
		b = l2 * Math.sin(a2);
		a1 = Math.atan2(ty * a - tx * b, tx * a + ty * b);
		solved = true;
	} else {
		a = psx * l2;
		b = psy * l2;
		const aa = a * a;
		const bb = b * b;
		const ta = Math.atan2(ty, tx);
		c = bb * l1 * l1 + aa * dd - aa * bb;
		const c1 = -2 * bb * l1;
		const c2 = bb - aa;
		d = c1 * c1 - 4 * c2 * c;
		if (d >= 0) {
			let q = Math.sqrt(d);
			if (c1 < 0) q = -q;
			q = -(c1 + q) * .5;
			const r0 = q / c2;
			const r1 = c / q;
			const r = Math.abs(r0) < Math.abs(r1) ? r0 : r1;
			const r2 = dd - r * r;
			if (r2 >= 0) {
				y = Math.sqrt(r2) * bendDir;
				a1 = ta - Math.atan2(y, r);
				a2 = Math.atan2(y / psy, (r - l1) / psx);
				solved = true;
			}
		}
		if (!solved) {
			let minAngle = SPINE_PI;
			let minX = l1 - a;
			let minDist = minX * minX;
			let minY = 0;
			let maxAngle = 0;
			let maxX = l1 + a;
			let maxDist = maxX * maxX;
			let maxY = 0;
			c = -a * l1 / (aa - bb);
			if (c >= -1 && c <= 1) {
				c = Math.acos(c);
				x = a * Math.cos(c) + l1;
				y = b * Math.sin(c);
				d = x * x + y * y;
				if (d < minDist) {
					minAngle = c;
					minDist = d;
					minX = x;
					minY = y;
				}
				if (d > maxDist) {
					maxAngle = c;
					maxDist = d;
					maxX = x;
					maxY = y;
				}
			}
			if (dd <= (minDist + maxDist) * .5) {
				a1 = ta - Math.atan2(minY * bendDir, minX);
				a2 = minAngle * bendDir;
			} else {
				a1 = ta - Math.atan2(maxY * bendDir, maxX);
				a2 = maxAngle * bendDir;
			}
		}
	}
	const os = Math.atan2(cy, cx) * s2;
	let rotation = parent.arotation;
	a1 = (a1 - os) * RAD2DEG + os1 - rotation;
	if (a1 > 180) a1 -= 360;
	else if (a1 <= -180) a1 += 360;
	parent.arotation = rotation + a1 * alpha;
	parent.ascaleX = sx;
	parent.ascaleY = sy;
	rotation = child.arotation;
	a2 = ((a2 + os) * RAD2DEG - child.ashearX) * s2 + os2 - rotation;
	if (a2 > 180) a2 -= 360;
	else if (a2 <= -180) a2 += 360;
	child.ay = cy;
	child.arotation = rotation + a2 * alpha;
}
//#endregion
//#region vendor/bone-2d/src/core/rig/transform.ts
var MIX_INDEX = {
	rotate: 0,
	x: 1,
	y: 2,
	scaleX: 3,
	scaleY: 4,
	shearY: 5
};
var PI2 = SPINE_PI * 2;
function transformFrom(prop, sk, s, local, off) {
	const sx = sk.scaleX;
	const sy = sk.scaleY;
	switch (prop) {
		case "rotate": {
			if (local) return s.arotation + off[0];
			let v = Math.atan2(s.c / sy, s.a / sx) * RAD2DEG + ((s.a * s.d - s.b * s.c) * sx * sy > 0 ? off[0] : -off[0]);
			if (v < 0) v += 360;
			return v;
		}
		case "x": return local ? s.ax + off[1] : (off[1] * s.a + off[2] * s.b + s.worldX) / sx;
		case "y": return local ? s.ay + off[2] : (off[1] * s.c + off[2] * s.d + s.worldY) / sy;
		case "scaleX": {
			if (local) return s.ascaleX + off[3];
			const a = s.a / sx;
			const c = s.c / sy;
			return Math.sqrt(a * a + c * c) + off[3];
		}
		case "scaleY": {
			if (local) return s.ascaleY + off[4];
			const b = s.b / sx;
			const d = s.d / sy;
			return Math.sqrt(b * b + d * d) + off[4];
		}
		case "shearY": {
			if (local) return s.ashearY + off[5];
			const ix = 1 / sx;
			const iy = 1 / sy;
			return (Math.atan2(s.d * iy, s.b * ix) - Math.atan2(s.c * iy, s.a * ix)) * RAD2DEG - 90 + off[5];
		}
	}
}
function transformTo(prop, sk, mix, bone, value, local, additive) {
	const sx = sk.scaleX;
	const sy = sk.scaleY;
	const m = mix[MIX_INDEX[prop]];
	switch (prop) {
		case "rotate": {
			if (local) {
				bone.arotation += (additive ? value : value - bone.arotation) * m;
				return;
			}
			const ix = 1 / sx;
			const iy = 1 / sy;
			const a = bone.a * ix;
			const b = bone.b * ix;
			const c = bone.c * iy;
			const d = bone.d * iy;
			value *= DEG2RAD;
			if (!additive) value -= Math.atan2(c, a);
			if (value > 3.1415927) value -= PI2;
			else if (value < -3.1415927) value += PI2;
			value *= m;
			const cos = Math.cos(value);
			const sin = Math.sin(value);
			bone.a = (cos * a - sin * c) * sx;
			bone.b = (cos * b - sin * d) * sx;
			bone.c = (sin * a + cos * c) * sy;
			bone.d = (sin * b + cos * d) * sy;
			return;
		}
		case "x":
			if (local) bone.ax += (additive ? value : value - bone.ax) * m;
			else {
				if (!additive) value -= bone.worldX / sx;
				bone.worldX += value * m * sx;
			}
			return;
		case "y":
			if (local) bone.ay += (additive ? value : value - bone.ay) * m;
			else {
				if (!additive) value -= bone.worldY / sy;
				bone.worldY += value * m * sy;
			}
			return;
		case "scaleX":
			if (local) {
				if (additive) bone.ascaleX *= 1 + (value - 1) * m;
				else if (bone.ascaleX !== 0) bone.ascaleX += (value - bone.ascaleX) * m;
			} else if (additive) {
				const s = 1 + (value - 1) * m;
				bone.a *= s;
				bone.c *= s;
			} else {
				const a = bone.a / sx;
				const c = bone.c / sy;
				let s = Math.sqrt(a * a + c * c);
				if (s !== 0) {
					s = 1 + (value - s) * m / s;
					bone.a *= s;
					bone.c *= s;
				}
			}
			return;
		case "scaleY":
			if (local) {
				if (additive) bone.ascaleY *= 1 + (value - 1) * m;
				else if (bone.ascaleY !== 0) bone.ascaleY += (value - bone.ascaleY) * m;
			} else if (additive) {
				const s = 1 + (value - 1) * m;
				bone.b *= s;
				bone.d *= s;
			} else {
				const b = bone.b / sx;
				const d = bone.d / sy;
				let s = Math.sqrt(b * b + d * d);
				if (s !== 0) {
					s = 1 + (value - s) * m / s;
					bone.b *= s;
					bone.d *= s;
				}
			}
			return;
		case "shearY": {
			if (local) {
				if (!additive) value -= bone.ashearY;
				bone.ashearY += value * m;
				return;
			}
			const b = bone.b / sx;
			const d = bone.d / sy;
			const by = Math.atan2(d, b);
			value = (value + 90) * DEG2RAD;
			if (additive) value -= SPINE_PI / 2;
			else {
				value -= by - Math.atan2(bone.c / sy, bone.a / sx);
				if (value > 3.1415927) value -= PI2;
				else if (value < -3.1415927) value += PI2;
			}
			value = by + value * m;
			const s = Math.sqrt(b * b + d * d);
			bone.b = Math.cos(value) * s * sx;
			bone.d = Math.sin(value) * s * sy;
		}
	}
}
/** Spine 4.3 transform constraint: maps properties of a source bone onto constrained bones. */
var TransformConstraintRT = class {
	kind = "transform";
	data;
	skeleton;
	bones;
	source;
	mix;
	active = true;
	/** The world rotation the source had when the constraint last read it (0..360), NaN before; lets the tests spot a read on the 0/360 wrap. */
	lastSourceRotation = NaN;
	constructor(data, skeleton) {
		this.data = data;
		this.skeleton = skeleton;
		this.bones = data.bones.map((i) => skeleton.bones[i]);
		this.source = skeleton.bones[data.source];
		this.mix = data.mix.slice();
	}
	setToSetupPose() {
		this.mix = this.data.mix.slice();
	}
	sourceActive() {
		return this.source.active;
	}
	sort(skeleton) {
		const d = this.data;
		if (!d.localSource) skeleton.sortBone(this.source);
		const worldTarget = !d.localTarget;
		if (worldTarget) for (const b of this.bones) skeleton.sortBone(b);
		skeleton.cache.push(this);
		for (const b of this.bones) skeleton.sortReset(b.children);
		for (const b of this.bones) b.sorted = worldTarget;
	}
	update() {
		const m = this.mix;
		if (m[0] === 0 && m[1] === 0 && m[2] === 0 && m[3] === 0 && m[4] === 0 && m[5] === 0) return;
		const d = this.data;
		const sk = this.skeleton;
		const source = this.source;
		if (d.localSource) source.validateApplied();
		for (const bone of this.bones) {
			if (d.localTarget) bone.modifyLocal();
			else bone.modifyWorld();
			for (const from of d.properties) {
				const raw = transformFrom(from.prop, sk, source, d.localSource, d.offsets);
				if (from.prop === "rotate" && !d.localSource) this.lastSourceRotation = raw;
				const value = raw - from.offset;
				for (const to of from.to) {
					if (m[MIX_INDEX[to.prop]] === 0) continue;
					let clamped = to.offset + value * to.scale;
					if (d.clamp) clamped = to.offset < to.max ? Math.min(to.max, Math.max(to.offset, clamped)) : Math.min(to.offset, Math.max(to.max, clamped));
					transformTo(to.prop, sk, m, bone, clamped, d.localTarget, d.additive);
				}
			}
		}
	}
};
var NO_OFFSETS = [
	0,
	0,
	0,
	0,
	0,
	0
];
//#endregion
//#region vendor/bone-2d/src/core/rig/slider.ts
/** The slider constraint: plays an animation by time or by a bone property. */
/**
* Spine 4.3 slider. Applies an animation on top of the current (constrained) pose, at a time that is either its own
* `time` (animatable) or computed from a bone property: `to + (value - from) * scale`.
*/
var SliderRT = class {
	kind = "slider";
	data;
	skeleton;
	bone;
	mix;
	time;
	active = true;
	constructor(data, skeleton) {
		this.data = data;
		this.skeleton = skeleton;
		this.bone = data.bone >= 0 ? skeleton.bones[data.bone] : null;
		this.mix = data.mix;
		this.time = data.time;
	}
	setToSetupPose() {
		this.mix = this.data.mix;
		this.time = this.data.time;
	}
	sourceActive() {
		return this.data.animation !== null;
	}
	sort(skeleton) {
		const d = this.data;
		if (this.bone && !d.local) skeleton.sortBone(this.bone);
		skeleton.cache.push(this);
		for (const i of d.animatedBones) {
			const bone = skeleton.bones[i];
			bone.sorted = false;
			skeleton.sortReset(bone.children);
		}
	}
	update() {
		if (this.mix === 0) return;
		const d = this.data;
		const animation = d.animation;
		if (!animation) return;
		const sk = this.skeleton;
		const bone = this.bone;
		if (bone) {
			if (!bone.active) return;
			if (d.local) bone.validateApplied();
			this.time = d.to + (transformFrom(d.property, sk, bone, d.local, NO_OFFSETS) - d.from) * d.scale;
			if (d.loop && animation.duration > 0) this.time = animation.duration + this.time % animation.duration;
			else this.time = Math.max(0, this.time);
		}
		for (const i of d.animatedBones) sk.bones[i].modifyLocal();
		applyAnimationOnto(sk, animation, this.time, this.mix, d.additive, d.loop);
	}
};
//#endregion
//#region vendor/bone-2d/src/core/rig/geometry.ts
/** World space geometry of attachments (regions, meshes with weights and deform, points). */
/** Fills `out` (8 floats) with the world positions of a region's quad: bottom-left, top-left, top-right, bottom-right. */
function regionWorldVertices(att, bone, out) {
	const w = att.width;
	const h = att.height;
	const lx = -w / 2 * att.scaleX;
	const ly = -h / 2 * att.scaleY;
	const lx2 = lx + w * att.scaleX;
	const ly2 = ly + h * att.scaleY;
	const r = att.rotation * DEG2RAD;
	const cos = Math.cos(r);
	const sin = Math.sin(r);
	const lxCos = lx * cos + att.x;
	const lxSin = lx * sin;
	const lyCos = ly * cos + att.y;
	const lySin = ly * sin;
	const lx2Cos = lx2 * cos + att.x;
	const lx2Sin = lx2 * sin;
	const ly2Cos = ly2 * cos + att.y;
	const ly2Sin = ly2 * sin;
	const ox = [
		lxCos - lySin,
		lxCos - ly2Sin,
		lx2Cos - ly2Sin,
		lx2Cos - lySin
	];
	const oy = [
		lyCos + lxSin,
		ly2Cos + lxSin,
		ly2Cos + lx2Sin,
		lyCos + lx2Sin
	];
	for (let i = 0; i < 4; i++) {
		out[i * 2] = ox[i] * bone.a + oy[i] * bone.b + bone.worldX;
		out[i * 2 + 1] = ox[i] * bone.c + oy[i] * bone.d + bone.worldY;
	}
}
new Float32Array([
	0,
	1,
	0,
	0,
	1,
	0,
	1,
	1
]);
new Uint16Array([
	0,
	1,
	2,
	2,
	3,
	0
]);
/** World vertex positions of a mesh or polygon attachment. `deform` holds per vertex (or per influence) deltas. */
function meshWorldVertices(skeleton, slot, mesh, deform, out) {
	const n = mesh.vertexCount;
	if (!mesh.weighted) {
		const bone = slot.bone;
		const v = mesh.positions;
		const dv = deform && deform.length === v.length ? deform : null;
		for (let i = 0; i < n; i++) {
			const vx = v[i * 2] + (dv ? dv[i * 2] : 0);
			const vy = v[i * 2 + 1] + (dv ? dv[i * 2 + 1] : 0);
			out[i * 2] = vx * bone.a + vy * bone.b + bone.worldX;
			out[i * 2 + 1] = vx * bone.c + vy * bone.d + bone.worldY;
		}
		return;
	}
	const bones = mesh.bones;
	const w = mesh.positions;
	const skelBones = skeleton.bones;
	const dv = deform && deform.length === mesh.deformLength ? deform : null;
	let v = 0;
	let b = 0;
	let f = 0;
	for (let i = 0; i < n; i++) {
		let wx = 0;
		let wy = 0;
		const count = bones[v++];
		for (let k = 0; k < count; k++, b += 3, f += 2) {
			const bone = skelBones[bones[v++]];
			let vx = w[b];
			let vy = w[b + 1];
			if (dv) {
				vx += dv[f];
				vy += dv[f + 1];
			}
			const weight = w[b + 2];
			wx += (vx * bone.a + vy * bone.b + bone.worldX) * weight;
			wy += (vx * bone.c + vy * bone.d + bone.worldY) * weight;
		}
		out[i * 2] = wx;
		out[i * 2 + 1] = wy;
	}
}
//#endregion
//#region vendor/bone-2d/src/core/rig/pathConstraint.ts
/** The path constraint: bones follow a path. */
/**
* Spine 4.3 path constraint: moves, rotates and (chainScale) stretches bones so they follow the path attachment that is
* shown in a slot. A statement by statement port of the official `PathConstraint.update` / `sort`.
*/
var PathConstraintRT = class {
	kind = "path";
	data;
	skeleton;
	bones;
	slot;
	position;
	spacing;
	/** mixRotate, mixX, mixY */
	mix;
	active = true;
	/** True when a bone had to turn by exactly half a turn (the wrap of the angle decides which way): two runtimes can differ by float noise there. Read by the tests. */
	onBranchCut = false;
	scratch = newPathScratch();
	points = [];
	lengths = [];
	constructor(data, skeleton) {
		this.data = data;
		this.skeleton = skeleton;
		this.bones = data.bones.map((i) => skeleton.bones[i]);
		this.slot = skeleton.slots[data.slot];
		this.position = data.position;
		this.spacing = data.spacing;
		this.mix = data.mix.slice();
	}
	setToSetupPose() {
		this.position = this.data.position;
		this.spacing = this.data.spacing;
		this.mix = this.data.mix.slice();
	}
	sourceActive() {
		return this.slot.bone.active;
	}
	sort(skeleton) {
		const slotIndex = this.slot.data.index;
		const slotBone = this.slot.bone;
		if (skeleton.skin) this.sortPathSlot(skeleton, skeleton.skin, slotIndex, slotBone);
		if (skeleton.data.defaultSkin !== skeleton.skin) this.sortPathSlot(skeleton, skeleton.data.defaultSkin, slotIndex, slotBone);
		this.sortPath(skeleton, skeleton.slotAttachment(this.slot), slotBone);
		for (const bone of this.bones) skeleton.sortBone(bone);
		skeleton.cache.push(this);
		for (const bone of this.bones) skeleton.sortReset(bone.children);
		for (const bone of this.bones) bone.sorted = true;
	}
	sortPathSlot(skeleton, skin, slotIndex, slotBone) {
		const entries = skin.attachments[slotIndex];
		if (entries) for (const att of entries.values()) this.sortPath(skeleton, att, slotBone);
	}
	/** Bones that move the path must be up to date before the constraint reads its points. */
	sortPath(skeleton, att, slotBone) {
		if (!att || att.kind !== "path") return;
		const pathBones = att.bones;
		if (!pathBones) skeleton.sortBone(slotBone);
		else {
			const bones = skeleton.bones;
			for (let i = 0, n = pathBones.length; i < n;) {
				let nn = pathBones[i++];
				nn += i;
				while (i < nn) skeleton.sortBone(bones[pathBones[i++]]);
			}
		}
	}
	update() {
		const skeleton = this.skeleton;
		const att = skeleton.slotAttachment(this.slot);
		if (!att || att.kind !== "path") return;
		const mixRotate = this.mix[0];
		const mixX = this.mix[1];
		const mixY = this.mix[2];
		if (mixRotate === 0 && mixX === 0 && mixY === 0) return;
		this.onBranchCut = false;
		const data = this.data;
		const tangents = data.rotateMode === "tangent";
		const scale = data.rotateMode === "chainScale";
		const bones = this.bones;
		const boneCount = bones.length;
		const spacesCount = tangents ? boneCount : boneCount + 1;
		const spaces = setSize(this.scratch.spaces, spacesCount);
		const lengths = scale ? this.lengths = setSize(this.lengths, boneCount) : [];
		const spacing = this.spacing;
		switch (data.spacingMode) {
			case "percent":
				if (scale) for (let i = 0, n = spacesCount - 1; i < n; i++) {
					const bone = bones[i];
					const setupLength = bone.data.length;
					const x = setupLength * bone.a;
					const y = setupLength * bone.c;
					lengths[i] = Math.sqrt(x * x + y * y);
				}
				for (let i = 1; i < spacesCount; i++) spaces[i] = spacing;
				break;
			case "proportional": {
				let sum = 0;
				for (let i = 0, n = spacesCount - 1; i < n;) {
					const bone = bones[i];
					const setupLength = bone.data.length;
					if (setupLength < 1e-5) {
						if (scale) lengths[i] = 0;
						spaces[++i] = spacing;
					} else {
						const x = setupLength * bone.a;
						const y = setupLength * bone.c;
						const length = Math.sqrt(x * x + y * y);
						if (scale) lengths[i] = length;
						spaces[++i] = length;
						sum += length;
					}
				}
				if (sum > 0) {
					sum = spacesCount / sum * spacing;
					for (let i = 1; i < spacesCount; i++) spaces[i] *= sum;
				}
				break;
			}
			default: {
				const lengthSpacing = data.spacingMode === "length";
				for (let i = 0, n = spacesCount - 1; i < n;) {
					const bone = bones[i];
					const setupLength = bone.data.length;
					if (setupLength < 1e-5) {
						if (scale) lengths[i] = 0;
						spaces[++i] = spacing;
					} else {
						const x = setupLength * bone.a;
						const y = setupLength * bone.c;
						const length = Math.sqrt(x * x + y * y);
						if (scale) lengths[i] = length;
						spaces[++i] = (lengthSpacing ? Math.max(0, setupLength + spacing) : spacing) * length / setupLength;
					}
				}
			}
		}
		const slot = this.slot;
		meshWorldVertices(skeleton, slot, att, slot.deform.length ? slot.deform : null, this.points);
		const positions = computeWorldPositions({
			points: this.points,
			verticesLength: att.vertexCount * 2,
			closed: att.closed,
			constantSpeed: att.constantSpeed,
			lengths: att.lengths,
			position: this.position,
			positionMode: data.positionMode,
			spacingMode: data.spacingMode
		}, this.scratch, spacesCount, tangents);
		let boneX = positions[0];
		let boneY = positions[1];
		let offsetRotation = data.offsetRotation;
		let tip = false;
		if (offsetRotation === 0) tip = data.rotateMode === "chain";
		else {
			tip = false;
			const bone = slot.bone;
			offsetRotation *= bone.a * bone.d - bone.b * bone.c > 0 ? DEG2RAD : -DEG2RAD;
		}
		for (let i = 0, ip = 3; i < boneCount; i++, ip += 3) {
			const bone = bones[i];
			bone.modifyWorld();
			bone.worldX += (boneX - bone.worldX) * mixX;
			bone.worldY += (boneY - bone.worldY) * mixY;
			const x = positions[ip];
			const y = positions[ip + 1];
			const dx = x - boneX;
			const dy = y - boneY;
			if (scale) {
				const length = lengths[i];
				if (length !== 0) {
					const s = (Math.sqrt(dx * dx + dy * dy) / length - 1) * mixRotate + 1;
					bone.a *= s;
					bone.c *= s;
				}
			}
			boneX = x;
			boneY = y;
			if (mixRotate > 0) {
				const a = bone.a;
				const b = bone.b;
				const c = bone.c;
				const d = bone.d;
				let r = 0;
				if (tangents) r = positions[ip - 1];
				else if (spaces[i + 1] === 0) r = positions[ip + 2];
				else r = Math.atan2(dy, dx);
				r -= Math.atan2(c, a);
				if (tip) {
					const cos = Math.cos(r);
					const sin = Math.sin(r);
					const length = bone.data.length;
					boneX += (length * (cos * a - sin * c) - dx) * mixRotate;
					boneY += (length * (sin * a + cos * c) - dy) * mixRotate;
				} else r += offsetRotation;
				if (Math.abs(Math.abs(r) - 3.1415927) < 1e-6) this.onBranchCut = true;
				if (r > 3.1415927) r -= PI2;
				else if (r < -3.1415927) r += PI2;
				r *= mixRotate;
				const cos = Math.cos(r);
				const sin = Math.sin(r);
				bone.a = cos * a - sin * c;
				bone.b = cos * b - sin * d;
				bone.c = sin * a + cos * c;
				bone.d = sin * b + cos * d;
			}
		}
	}
};
//#endregion
//#region vendor/bone-2d/src/core/rig/physics.ts
/**
* Spine 4.3 physics constraint: a spring simulation that moves, rotates, scales or shears one bone, driven by the bone's own
* movement. A statement by statement port of the official `PhysicsConstraint.update`; the state it keeps between calls
* (`ux`, offsets, velocities...) is why it is only simulated while an animation plays.
*/
var PhysicsConstraintRT = class {
	kind = "physics";
	data;
	skeleton;
	bone;
	active = true;
	inertia;
	strength;
	damping;
	massInverse;
	wind;
	gravity;
	mix;
	isReset = true;
	ux = 0;
	uy = 0;
	cx = 0;
	cy = 0;
	tx = 0;
	ty = 0;
	xOffset = 0;
	xLag = 0;
	xVelocity = 0;
	yOffset = 0;
	yLag = 0;
	yVelocity = 0;
	rotateOffset = 0;
	rotateLag = 0;
	rotateVelocity = 0;
	scaleOffset = 0;
	scaleLag = 0;
	scaleVelocity = 0;
	remaining = 0;
	lastTime = 0;
	constructor(data, skeleton) {
		this.data = data;
		this.skeleton = skeleton;
		this.bone = skeleton.bones[data.bone];
		this.inertia = data.inertia;
		this.strength = data.strength;
		this.damping = data.damping;
		this.massInverse = data.massInverse;
		this.wind = data.wind;
		this.gravity = data.gravity;
		this.mix = data.mix;
	}
	/** The animatable parameters; timelines and the editor see the mass, the simulation uses its inverse. */
	getParam(p) {
		return p === "mass" ? 1 / this.massInverse : this[p];
	}
	setParam(p, v) {
		if (p === "mass") this.massInverse = 1 / v;
		else this[p] = v;
	}
	setToSetupPose() {
		const d = this.data;
		this.inertia = d.inertia;
		this.strength = d.strength;
		this.damping = d.damping;
		this.massInverse = d.massInverse;
		this.wind = d.wind;
		this.gravity = d.gravity;
		this.mix = d.mix;
	}
	sourceActive() {
		return this.bone.active;
	}
	sort(skeleton) {
		skeleton.sortBone(this.bone);
		skeleton.cache.push(this);
		skeleton.sortReset(this.bone.children);
	}
	/** Forgets everything the simulation has learned from movement: the next update starts from rest. */
	reset() {
		this.remaining = 0;
		this.lastTime = this.skeleton.time;
		this.isReset = true;
		this.xOffset = 0;
		this.xLag = 0;
		this.xVelocity = 0;
		this.yOffset = 0;
		this.yLag = 0;
		this.yVelocity = 0;
		this.rotateOffset = 0;
		this.rotateLag = 0;
		this.rotateVelocity = 0;
		this.scaleOffset = 0;
		this.scaleLag = 0;
		this.scaleVelocity = 0;
	}
	/** The next update reacts as if the bone had moved by an additional (x, y) in world space. */
	translate(x, y) {
		this.ux -= x;
		this.uy -= y;
		this.cx -= x;
		this.cy -= y;
	}
	/** The next update reacts as if the bone had rotated around (x, y) in world space. */
	rotate(x, y, degrees) {
		const r = degrees * DEG2RAD;
		const cos = Math.cos(r);
		const sin = Math.sin(r);
		const dx = this.cx - x;
		const dy = this.cy - y;
		this.translate(dx * cos - dy * sin - dx, dx * sin + dy * cos - dy);
	}
	update() {
		const skeleton = this.skeleton;
		const mix = this.mix;
		if (mix === 0) return;
		const d = this.data;
		const x = d.x > 0;
		const y = d.y > 0;
		const rotateOrShearX = d.rotate > 0 || d.shearX > 0;
		const scaleX = d.scaleX > 0;
		const bone = this.bone;
		const l = bone.data.length;
		const t = d.step;
		let z = 0;
		const physics = skeleton.physicsMode;
		if (physics === "none") return;
		bone.modifyWorld();
		if (physics === "reset") this.reset();
		if (physics === "reset" || physics === "update") {
			const delta = Math.max(skeleton.time - this.lastTime, 0);
			const aa = this.remaining;
			this.remaining += delta;
			this.lastTime = skeleton.time;
			const bx = bone.worldX;
			const by = bone.worldY;
			if (this.isReset) {
				this.isReset = false;
				this.ux = bx;
				this.uy = by;
			} else {
				let a = this.remaining;
				const i = this.inertia;
				const f = skeleton.data.referenceScale;
				let dd = -1;
				let m = 0;
				let e = 0;
				let qx = d.limit * delta;
				const qy = qx * Math.abs(skeleton.scaleY);
				qx *= Math.abs(skeleton.scaleX);
				if (x || y) {
					if (x) {
						const u = (this.ux - bx) * i;
						this.xOffset += u > qx ? qx : u < -qx ? -qx : u;
						this.ux = bx;
					}
					if (y) {
						const u = (this.uy - by) * i;
						this.yOffset += u > qy ? qy : u < -qy ? -qy : u;
						this.uy = by;
					}
					if (a >= t) {
						const xs = this.xOffset;
						const ys = this.yOffset;
						dd = this.damping ** (60 * t);
						m = t * this.massInverse;
						e = this.strength;
						const w = f * this.wind;
						const g = f * this.gravity;
						const ax = (w * skeleton.windX + g * skeleton.gravityX) * skeleton.scaleX;
						const ay = (w * skeleton.windY + g * skeleton.gravityY) * skeleton.scaleY;
						do {
							if (x) {
								this.xVelocity += (ax - this.xOffset * e) * m;
								this.xOffset += this.xVelocity * t;
								this.xVelocity *= dd;
							}
							if (y) {
								this.yVelocity -= (ay + this.yOffset * e) * m;
								this.yOffset += this.yVelocity * t;
								this.yVelocity *= dd;
							}
							a -= t;
						} while (a >= t);
						this.xLag = this.xOffset - xs;
						this.yLag = this.yOffset - ys;
					}
					z = Math.max(0, 1 - a / t);
					if (x) bone.worldX += (this.xOffset - this.xLag * z) * mix * d.x;
					if (y) bone.worldY += (this.yOffset - this.yLag * z) * mix * d.y;
				}
				if (rotateOrShearX || scaleX) {
					const ca = Math.atan2(bone.c, bone.a);
					let c = 0;
					let s = 0;
					let mr = 0;
					let dx = this.cx - bone.worldX;
					let dy = this.cy - bone.worldY;
					if (dx > qx) dx = qx;
					else if (dx < -qx) dx = -qx;
					if (dy > qy) dy = qy;
					else if (dy < -qy) dy = -qy;
					a = this.remaining;
					if (rotateOrShearX) {
						mr = (d.rotate + d.shearX) * mix;
						z = this.rotateLag * Math.max(0, 1 - aa / t);
						let r = Math.atan2(dy + this.ty, dx + this.tx) - ca - (this.rotateOffset - z) * mr;
						this.rotateOffset += (r - Math.ceil(r * INV_PI2 - .5) * PI2) * i;
						r = (this.rotateOffset - z) * mr + ca;
						c = Math.cos(r);
						s = Math.sin(r);
						if (scaleX) {
							r = l * bone.worldScaleX;
							if (r > 0) this.scaleOffset += (dx * c + dy * s) * i / r;
						}
					} else {
						c = Math.cos(ca);
						s = Math.sin(ca);
						const r = l * bone.worldScaleX - this.scaleLag * Math.max(0, 1 - aa / t);
						if (r > 0) this.scaleOffset += (dx * c + dy * s) * i / r;
					}
					if (a >= t) {
						if (dd === -1) {
							dd = this.damping ** (60 * t);
							m = t * this.massInverse;
							e = this.strength;
						}
						const ax = this.wind * skeleton.windX + this.gravity * skeleton.gravityX;
						const ay = (this.wind * skeleton.windY + this.gravity * skeleton.gravityY) * 1;
						const rs = this.rotateOffset;
						const ss = this.scaleOffset;
						const h = l / f;
						for (;;) {
							a -= t;
							if (scaleX) {
								this.scaleVelocity += (ax * c - ay * s - this.scaleOffset * e) * m;
								this.scaleOffset += this.scaleVelocity * t;
								this.scaleVelocity *= dd;
							}
							if (rotateOrShearX) {
								this.rotateVelocity -= ((ax * s + ay * c) * h + this.rotateOffset * e) * m;
								this.rotateOffset += this.rotateVelocity * t;
								this.rotateVelocity *= dd;
								if (a < t) break;
								const r = this.rotateOffset * mr + ca;
								c = Math.cos(r);
								s = Math.sin(r);
							} else if (a < t) break;
						}
						this.rotateLag = this.rotateOffset - rs;
						this.scaleLag = this.scaleOffset - ss;
					}
					z = Math.max(0, 1 - a / t);
				}
				this.remaining = a;
			}
			this.cx = bone.worldX;
			this.cy = bone.worldY;
		} else {
			z = Math.max(0, 1 - this.remaining / t);
			if (x) bone.worldX += (this.xOffset - this.xLag * z) * mix * d.x;
			if (y) bone.worldY += (this.yOffset - this.yLag * z) * mix * d.y;
		}
		if (rotateOrShearX) {
			let o = (this.rotateOffset - this.rotateLag * z) * mix;
			let s = 0;
			let c = 0;
			let a = 0;
			if (d.shearX > 0) {
				let r = 0;
				if (d.rotate > 0) {
					r = o * d.rotate;
					s = Math.sin(r);
					c = Math.cos(r);
					a = bone.b;
					bone.b = c * a - s * bone.d;
					bone.d = s * a + c * bone.d;
				}
				r += o * d.shearX;
				s = Math.sin(r);
				c = Math.cos(r);
				a = bone.a;
				bone.a = c * a - s * bone.c;
				bone.c = s * a + c * bone.c;
			} else {
				o *= d.rotate;
				s = Math.sin(o);
				c = Math.cos(o);
				a = bone.a;
				bone.a = c * a - s * bone.c;
				bone.c = s * a + c * bone.c;
				a = bone.b;
				bone.b = c * a - s * bone.d;
				bone.d = s * a + c * bone.d;
			}
		}
		if (scaleX) {
			let s = 1 + (this.scaleOffset - this.scaleLag * z) * mix * d.scaleX;
			bone.a *= s;
			bone.c *= s;
			if (d.scaleY === "uniform") {
				bone.b *= s;
				bone.d *= s;
			} else if (d.scaleY === "volume") {
				s = Math.abs(s);
				s = s >= .7 ? 1 / s : 4 - 3.67347 * s;
				bone.b *= s;
				bone.d *= s;
			}
		}
		if (physics !== "pose") {
			this.tx = l * bone.a;
			this.ty = l * bone.c;
		}
	}
};
//#endregion
//#region vendor/bone-2d/src/core/rig/skeleton.ts
var Skeleton = class {
	data;
	bones;
	slots;
	constraints;
	drawOrder;
	skin = null;
	x = 0;
	y = 0;
	scaleX = 1;
	scaleY = 1;
	color = [
		1,
		1,
		1,
		1
	];
	/** Update order of bones and constraints. */
	cache = [];
	/** Seconds the skeleton has been advanced by `update`; the physics constraints measure their time with it. */
	time = 0;
	/** Directions of the wind and of gravity (the physics parameters of the constraints are their strengths). */
	windX = 1;
	windY = 0;
	gravityX = 0;
	gravityY = 1;
	/** What the next `updateWorldTransform` does with the physics constraints. */
	physicsMode = "none";
	constructor(data) {
		this.data = data;
		this.bones = data.bones.map((bd) => new Bone(bd, this));
		for (const bone of this.bones) {
			const p = bone.data.parent;
			if (p >= 0) {
				bone.parent = this.bones[p];
				this.bones[p].children.push(bone);
			}
		}
		this.slots = data.slots.map((sd) => new Slot(sd, this.bones[sd.bone]));
		this.drawOrder = this.slots.slice();
		this.constraints = data.constraints.map((cd) => cd.kind === "ik" ? new IkConstraint(cd, this) : cd.kind === "transform" ? new TransformConstraintRT(cd, this) : cd.kind === "path" ? new PathConstraintRT(cd, this) : cd.kind === "physics" ? new PhysicsConstraintRT(cd, this) : new SliderRT(cd, this));
		this.updateCache();
	}
	boneById(id) {
		const i = this.data.boneIndex.get(id);
		return i === void 0 ? void 0 : this.bones[i];
	}
	slotById(id) {
		const i = this.data.slotIndex.get(id);
		return i === void 0 ? void 0 : this.slots[i];
	}
	constraintById(id) {
		const i = this.data.constraintIndex.get(id);
		return i === void 0 ? void 0 : this.constraints[i];
	}
	physicsById(id) {
		const c = this.constraintById(id);
		return c && c.kind === "physics" ? c : void 0;
	}
	/** The physics constraints of the skeleton, in update order. */
	get physicsConstraints() {
		return this.constraints.filter((c) => c.kind === "physics");
	}
	/** Advances the skeleton's time (what the physics constraints simulate against). */
	update(delta) {
		this.time += delta;
	}
	/** Restarts the simulation of every physics constraint: the next update starts from rest. */
	resetPhysics() {
		for (const c of this.physicsConstraints) c.reset();
	}
	physicsTranslate(x, y) {
		for (const c of this.physicsConstraints) c.translate(x, y);
	}
	physicsRotate(x, y, degrees) {
		for (const c of this.physicsConstraints) c.rotate(x, y, degrees);
	}
	pathById(id) {
		const c = this.constraintById(id);
		return c && c.kind === "path" ? c : void 0;
	}
	sliderById(id) {
		const c = this.constraintById(id);
		return c && c.kind === "slider" ? c : void 0;
	}
	ikById(id) {
		const c = this.constraintById(id);
		return c && c.kind === "ik" ? c : void 0;
	}
	transformById(id) {
		const c = this.constraintById(id);
		return c && c.kind === "transform" ? c : void 0;
	}
	setSkin(skin) {
		this.skin = skin && skin !== this.data.defaultSkin ? skin : null;
		this.updateCache();
	}
	/** Resolves the attachment a slot would show: active skin first, then the default skin. */
	getAttachment(slotIndex, name) {
		if (name === null) return null;
		if (this.skin) {
			const a = this.skin.attachments[slotIndex]?.get(name);
			if (a) return a;
		}
		return this.data.defaultSkin.attachments[slotIndex]?.get(name) ?? null;
	}
	slotAttachment(slot) {
		return this.getAttachment(slot.data.index, slot.attachmentName);
	}
	updateCache() {
		this.cache.length = 0;
		const bones = this.bones;
		for (const bone of bones) {
			bone.sorted = bone.data.skinRequired;
			bone.active = !bone.sorted;
		}
		if (this.skin) for (const idx of this.skin.bones) {
			let bone = bones[idx];
			while (bone) {
				bone.sorted = false;
				bone.active = true;
				bone = bone.parent;
			}
		}
		for (const c of this.constraints) {
			c.active = c.sourceActive() && (!c.data.skinRequired || this.skin !== null && this.skin.constraints.includes(c.data.index));
			if (c.active) c.sort(this);
		}
		for (const bone of bones) this.sortBone(bone);
	}
	sortBone(bone) {
		if (bone.sorted || !bone.active) return;
		if (bone.parent) this.sortBone(bone.parent);
		bone.sorted = true;
		this.cache.push(bone);
	}
	sortReset(bones) {
		for (const bone of bones) {
			if (!bone.active) continue;
			if (bone.sorted) this.sortReset(bone.children);
			bone.sorted = false;
		}
	}
	setToSetupPose() {
		for (const b of this.bones) b.setToSetupPose();
		for (const s of this.slots) s.setToSetupPose();
		for (const c of this.constraints) c.setToSetupPose();
		this.drawOrder = this.slots.slice();
	}
	/** Increments on every `updateWorldTransform`; bones compare their `world` / `local` stamps against it. */
	updateId = 0;
	/**
	* Computes every world transform and applies the constraints. Constraints work on the *applied* local transform
	* (`a*` fields), which starts each update as a copy of the animated pose â€” the pose itself is never modified.
	*/
	updateWorldTransform(physics = "none", probe) {
		this.physicsMode = physics;
		this.updateId++;
		for (const b of this.bones) {
			b.ax = b.x;
			b.ay = b.y;
			b.arotation = b.rotation;
			b.ascaleX = b.scaleX;
			b.ascaleY = b.scaleY;
			b.ashearX = b.shearX;
			b.ashearY = b.shearY;
		}
		if (!probe) {
			for (const item of this.cache) item.update();
			return;
		}
		for (const item of this.cache) {
			probe(item, false);
			item.update();
			probe(item, true);
		}
	}
	/** World AABB of visible region/mesh attachments in the current pose: [x, y, width, height]. */
	getBounds() {
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		const tmp = /* @__PURE__ */ new Float32Array(2048);
		for (const slot of this.drawOrder) {
			const att = this.slotAttachment(slot);
			if (!att || att.kind !== "region" && att.kind !== "mesh") continue;
			let n = 0;
			let buf = tmp;
			if (att.kind === "region") {
				regionWorldVertices(att, slot.bone, tmp);
				n = 4;
			} else {
				n = att.vertexCount;
				if (n * 2 > tmp.length) buf = new Float32Array(n * 2);
				meshWorldVertices(this, slot, att, slot.deform.length ? slot.deform : null, buf);
			}
			for (let i = 0; i < n; i++) {
				const x = buf[i * 2];
				const y = buf[i * 2 + 1];
				if (x < minX) minX = x;
				if (y < minY) minY = y;
				if (x > maxX) maxX = x;
				if (y > maxY) maxY = y;
			}
		}
		return minX === Infinity ? null : [
			minX,
			minY,
			maxX - minX,
			maxY - minY
		];
	}
};
function createSkeleton(data, skinId, mix = []) {
	const s = new Skeleton(data);
	const ids = mix.length ? [...skinId ? [skinId] : [], ...mix] : skinId ? [skinId] : [];
	if (ids.length) s.setSkin(composeSkins(data, ids));
	return s;
}
/**
* Several skins worn at once (the runtime's Skin.addSkin): a later skin's attachment replaces an earlier one at the same slot and name, and the
* bones and constraints that any of them lists are active. The default skin is always the base and unknown ids are skipped. Returns the one
* skin when only one is left, and null when none is.
*/
function composeSkins(data, ids) {
	const skins = [];
	for (const id of ids) {
		const skin = data.skinById.get(id);
		if (skin && skin !== data.defaultSkin && !skins.includes(skin)) skins.push(skin);
	}
	if (skins.length < 2) return skins[0] ?? null;
	const attachments = data.slots.map(() => /* @__PURE__ */ new Map());
	for (const skin of skins) skin.attachments.forEach((entries, slot) => entries.forEach((att, name) => attachments[slot].set(name, att)));
	return {
		id: skins.map((k) => k.id).join("+"),
		name: skins.map((k) => k.name).join(" + "),
		attachments,
		bones: [...new Set(skins.flatMap((k) => k.bones))],
		constraints: [...new Set(skins.flatMap((k) => k.constraints))]
	};
}
//#endregion
//#region vendor/bone-2d/src/core/rig/compile.ts
/** Compiles a skeleton document into `SkeletonData` (memoised by document). */
var attachmentCache = /* @__PURE__ */ new WeakMap();
function compileAttachment(att, boneIndex, boneOrderKey) {
	const weighted = (att.type === "mesh" || att.type === "clipping" || att.type === "boundingbox" || att.type === "path") && att.weights != null;
	const hit = attachmentCache.get(att);
	if (hit && (!weighted || hit.key === boneOrderKey)) return hit.data;
	let data;
	if (att.type === "point") data = {
		kind: "point",
		src: att,
		name: att.name,
		color: att.color,
		x: att.x,
		y: att.y,
		rotation: att.rotation
	};
	else if (att.type === "path") data = {
		kind: "path",
		src: att,
		name: att.name,
		color: att.color,
		closed: att.closed,
		constantSpeed: att.constantSpeed,
		lengths: [],
		...compileVertices(polygonVertexCount(att), att.vertices, att.weights, boneIndex)
	};
	else if (att.type === "clipping") data = {
		kind: "clipping",
		src: att,
		name: att.name,
		color: att.color,
		end: att.end,
		convex: att.convex,
		inverse: att.inverse,
		...compileVertices(polygonVertexCount(att), att.vertices, att.weights, boneIndex)
	};
	else if (att.type === "boundingbox") data = {
		kind: "boundingbox",
		src: att,
		name: att.name,
		color: att.color,
		...compileVertices(polygonVertexCount(att), att.vertices, att.weights, boneIndex)
	};
	else if (att.type === "region") data = {
		kind: "region",
		src: att,
		name: att.name,
		path: att.path,
		x: att.x,
		y: att.y,
		rotation: att.rotation,
		scaleX: att.scaleX,
		scaleY: att.scaleY,
		width: att.width,
		height: att.height,
		color: att.color
	};
	else {
		const vertexCount = att.uvs.length >> 1;
		data = {
			kind: "mesh",
			src: att,
			name: att.name,
			path: att.path,
			color: att.color,
			width: att.width,
			height: att.height,
			uvs: Float32Array.from(att.uvs),
			triangles: Uint16Array.from(att.triangles),
			hull: att.hull,
			...compileVertices(vertexCount, att.vertices, att.weights, boneIndex)
		};
	}
	attachmentCache.set(att, {
		key: boneOrderKey,
		data
	});
	return data;
}
/** Packs unweighted (x,y) or weighted (influence) vertex data into the typed arrays `meshWorldVertices` reads. */
function compileVertices(vertexCount, vertices, weights, boneIndex) {
	if (!weights) {
		const positions = Float32Array.from(vertices);
		return {
			vertexCount,
			weighted: false,
			positions,
			bones: null,
			deformLength: positions.length
		};
	}
	let influences = 0;
	const lists = [];
	for (let i = 0; i < vertexCount; i++) {
		const src = weights[i] ?? [];
		const list = [];
		for (const inf of src) {
			const bi = boneIndex.get(inf[0]);
			if (bi === void 0) continue;
			list.push({
				bone: bi,
				x: inf[1],
				y: inf[2],
				w: inf[3]
			});
		}
		if (list.length === 0) list.push({
			bone: 0,
			x: 0,
			y: 0,
			w: 1
		});
		influences += list.length;
		lists.push(list);
	}
	const positions = new Float32Array(influences * 3);
	const bones = new Int32Array(vertexCount + influences);
	let p = 0;
	let b = 0;
	for (const list of lists) {
		bones[b++] = list.length;
		for (const inf of list) {
			bones[b++] = inf.bone;
			positions[p++] = inf.x;
			positions[p++] = inf.y;
			positions[p++] = inf.w;
		}
	}
	return {
		vertexCount,
		weighted: true,
		positions,
		bones,
		deformLength: influences * 2
	};
}
/** Fills `deformSource` and `deformFollowers`: which linked meshes follow the deform of which source. */
function resolveLinkedMeshes(doc, data) {
	doc.skins.forEach((skin, si) => {
		const compiledSkin = data.skins[si];
		for (const slotId in skin.attachments) {
			const slotIdx = data.slotIndex.get(slotId);
			if (slotIdx === void 0) continue;
			for (const name in skin.attachments[slotId]) {
				const att = skin.attachments[slotId][name];
				if (att.type !== "mesh" || !att.link?.deform) continue;
				const source = linkSource(doc, slotId, att);
				const sourceIdx = source ? data.slotIndex.get(source.slotId) : void 0;
				if (!source || sourceIdx === void 0) continue;
				const from = compiledSkin.attachments[slotIdx]?.get(name);
				const to = data.skinById.get(source.skin.id)?.attachments[sourceIdx]?.get(att.link.source);
				if (!from || !to) continue;
				data.deformSource.set(from, to);
				if (sourceIdx !== slotIdx) {
					const list = data.deformFollowers.get(to) ?? [];
					if (!list.includes(slotIdx)) list.push(slotIdx);
					data.deformFollowers.set(to, list);
				}
			}
		}
	});
}
var compileMemo = /* @__PURE__ */ new WeakMap();
function compileSkeleton(doc) {
	const memo = compileMemo.get(doc);
	if (memo) return memo;
	const bonesDoc = parentFirst(doc.bones);
	const boneIndex = /* @__PURE__ */ new Map();
	bonesDoc.forEach((b, i) => boneIndex.set(b.id, i));
	const boneOrderKey = bonesDoc.map((b) => b.id).join("|");
	const required = /* @__PURE__ */ new Set();
	for (const b of bonesDoc) if (b.skinRequired || b.parent !== null && required.has(b.parent)) required.add(b.id);
	const bones = bonesDoc.map((b, i) => ({
		index: i,
		id: b.id,
		name: b.name,
		parent: b.parent !== null ? boneIndex.get(b.parent) ?? -1 : -1,
		children: [],
		length: b.length,
		x: b.x,
		y: b.y,
		rotation: b.rotation,
		scaleX: b.scaleX,
		scaleY: b.scaleY,
		shearX: b.shearX,
		shearY: b.shearY,
		inherit: b.inherit,
		skinRequired: required.has(b.id),
		color: b.color
	}));
	for (const b of bones) if (b.parent >= 0) bones[b.parent].children.push(b.index);
	const slotIndex = /* @__PURE__ */ new Map();
	const slots = doc.slots.map((s, i) => {
		slotIndex.set(s.id, i);
		return {
			index: i,
			id: s.id,
			name: s.name,
			bone: boneIndex.get(s.bone) ?? 0,
			color: s.color,
			dark: s.dark,
			blend: s.blend,
			attachment: s.attachment
		};
	});
	const constraintIndex = /* @__PURE__ */ new Map();
	const constraints = [];
	for (const c of doc.constraints) {
		if (c.type === "slider") {
			const driver = c.bone === null ? -1 : boneIndex.get(c.bone) ?? -2;
			if (driver === -2) continue;
			const animation = c.animation ? doc.animations.find((a) => a.id === c.animation) ?? null : null;
			const animatedBones = [];
			if (animation) for (const id of Object.keys(animation.bones)) {
				const bi = boneIndex.get(id);
				const tl = animation.bones[id];
				if (bi !== void 0 && BONE_PROPS.some((p) => tl[p]?.length)) animatedBones.push(bi);
			}
			constraintIndex.set(c.id, constraints.length);
			constraints.push({
				kind: "slider",
				index: constraints.length,
				id: c.id,
				name: c.name,
				animation,
				animatedBones,
				additive: c.additive,
				loop: c.loop,
				mix: c.mix,
				time: c.time,
				bone: driver,
				property: c.property,
				from: c.from,
				to: c.to,
				scale: c.scale,
				local: c.local,
				skinRequired: c.skinRequired
			});
			continue;
		}
		if (c.type === "physics") {
			const bone = boneIndex.get(c.bone);
			if (bone === void 0) continue;
			constraintIndex.set(c.id, constraints.length);
			constraints.push({
				kind: "physics",
				index: constraints.length,
				id: c.id,
				name: c.name,
				bone,
				x: c.x,
				y: c.y,
				rotate: c.rotate,
				scaleX: c.scaleX,
				shearX: c.shearX,
				scaleY: c.scaleY,
				limit: c.limit,
				step: 1 / c.fps,
				inertia: c.inertia,
				strength: c.strength,
				damping: c.damping,
				massInverse: 1 / c.mass,
				wind: c.wind,
				gravity: c.gravity,
				mix: c.mix,
				global: { ...c.global },
				skinRequired: c.skinRequired
			});
			continue;
		}
		const bi = c.bones.map((id) => boneIndex.get(id)).filter((v) => v !== void 0);
		if (c.type === "path") {
			const slot = slotIndex.get(c.target);
			if (bi.length === 0 || bi.length !== c.bones.length || slot === void 0) continue;
			constraintIndex.set(c.id, constraints.length);
			constraints.push({
				kind: "path",
				index: constraints.length,
				id: c.id,
				name: c.name,
				bones: bi,
				slot,
				positionMode: c.positionMode,
				spacingMode: c.spacingMode,
				rotateMode: c.rotateMode,
				offsetRotation: c.offsetRotation,
				position: c.position,
				spacing: c.spacing,
				mix: [
					c.mix.rotate,
					c.mix.x,
					c.mix.y
				],
				skinRequired: c.skinRequired
			});
			continue;
		}
		if (c.type === "transform") {
			const source = boneIndex.get(c.source);
			if (bi.length === 0 || bi.length !== c.bones.length || source === void 0) continue;
			constraintIndex.set(c.id, constraints.length);
			constraints.push({
				kind: "transform",
				index: constraints.length,
				id: c.id,
				name: c.name,
				bones: bi,
				source,
				localSource: c.localSource,
				localTarget: c.localTarget,
				additive: c.additive,
				clamp: c.clamp,
				properties: c.properties.map((f) => ({
					prop: f.prop,
					offset: f.offset,
					to: f.to.map((t) => ({
						prop: t.prop,
						offset: t.offset,
						max: t.max,
						scale: t.scale
					}))
				})),
				offsets: [
					c.offsets.rotation,
					c.offsets.x,
					c.offsets.y,
					c.offsets.scaleX,
					c.offsets.scaleY,
					c.offsets.shearY
				],
				mix: [
					c.mix.rotate,
					c.mix.x,
					c.mix.y,
					c.mix.scaleX,
					c.mix.scaleY,
					c.mix.shearY
				],
				skinRequired: c.skinRequired
			});
			continue;
		}
		const target = boneIndex.get(c.target);
		if (bi.length === 0 || bi.length !== c.bones.length || target === void 0) continue;
		constraintIndex.set(c.id, constraints.length);
		constraints.push({
			kind: "ik",
			index: constraints.length,
			id: c.id,
			name: c.name,
			bones: bi,
			target,
			mix: c.mix,
			softness: c.softness,
			bendDirection: c.bendPositive ? 1 : -1,
			compress: c.compress,
			stretch: c.stretch,
			scaleY: c.scaleY,
			skinRequired: c.skinRequired
		});
	}
	const skinById = /* @__PURE__ */ new Map();
	const pathEntries = [];
	const skins = doc.skins.map((s) => {
		const perSlot = slots.map(() => /* @__PURE__ */ new Map());
		for (const slotId in s.attachments) {
			const si = slotIndex.get(slotId);
			if (si === void 0) continue;
			const atts = s.attachments[slotId];
			for (const name in atts) {
				const compiled = compileAttachment(atts[name], boneIndex, boneOrderKey);
				if (compiled.kind === "path") {
					const own = {
						...compiled,
						lengths: []
					};
					pathEntries.push({
						att: own,
						slot: si
					});
					perSlot[si].set(name, own);
				} else perSlot[si].set(name, compiled);
			}
		}
		const skin = {
			id: s.id,
			name: s.name,
			attachments: perSlot,
			bones: s.bones.map((id) => boneIndex.get(id)).filter((v) => v !== void 0),
			constraints: s.constraints.map((id) => constraintIndex.get(id)).filter((v) => v !== void 0)
		};
		skinById.set(s.id, skin);
		return skin;
	});
	const defaultSkin = skins[0] ?? {
		id: "",
		name: "default",
		attachments: slots.map(() => /* @__PURE__ */ new Map()),
		bones: [],
		constraints: []
	};
	const data = {
		name: doc.name,
		fps: doc.fps,
		referenceScale: doc.referenceScale ?? 100,
		bones,
		slots,
		skins,
		defaultSkin,
		constraints,
		boneIndex,
		slotIndex,
		constraintIndex,
		skinById,
		deformSource: /* @__PURE__ */ new Map(),
		deformFollowers: /* @__PURE__ */ new Map(),
		boneOrderKey,
		folders: (doc.drawOrderFolders ?? []).map((f) => ({
			id: f.id,
			slots: f.slots.map((s) => slotIndex.get(s)).filter((i) => i !== void 0).sort((a, b) => a - b)
		}))
	};
	if (hasLinkedMeshes(doc)) resolveLinkedMeshes(doc, data);
	if (pathEntries.length) fillPathLengths(data, pathEntries);
	compileMemo.set(doc, data);
	return data;
}
/** Measures the curves of every path attachment in the setup pose (animation and constraints ignored). */
function fillPathLengths(data, entries) {
	const sk = new Skeleton(data);
	sk.updateId = 1;
	for (const b of sk.bones) {
		b.ax = b.x;
		b.ay = b.y;
		b.arotation = b.rotation;
		b.ascaleX = b.scaleX;
		b.ascaleY = b.scaleY;
		b.ashearX = b.shearX;
		b.ashearY = b.shearY;
		b.updateWorldTransform();
	}
	const points = [];
	for (const { att, slot } of entries) {
		meshWorldVertices(sk, sk.slots[slot], att, null, points);
		att.lengths = pathCurveLengths(points, Math.floor(att.vertexCount / 3), att.closed);
	}
}
//#endregion
//#region vendor/bone-2d/src/runtime/mix.ts
var BONE = [
	"x",
	"y",
	"rotation",
	"scaleX",
	"scaleY",
	"shearX",
	"shearY"
];
/** The values of `BONE` that are angles: they take the short way round. */
var ANGLES = /* @__PURE__ */ new Set([
	"rotation",
	"shearX",
	"shearY"
]);
function numbers(c) {
	if (c.kind === "ik") return [c.mix, c.softness];
	if (c.kind === "transform") return [...c.mix];
	if (c.kind === "path") return [
		c.position,
		c.spacing,
		...c.mix
	];
	if (c.kind === "slider") return [c.mix, c.time];
	return [c.mix];
}
function put(c, v) {
	if (c.kind === "ik") [c.mix, c.softness] = v;
	else if (c.kind === "transform") c.mix = v;
	else if (c.kind === "path") {
		[c.position, c.spacing] = v;
		c.mix = v.slice(2);
	} else if (c.kind === "slider") [c.mix, c.time] = v;
	else c.mix = v[0];
}
function capturePose(skeleton) {
	return {
		bones: skeleton.bones.map((b) => BONE.map((k) => b[k])),
		slots: skeleton.slots.map((s) => ({
			attachment: s.attachmentName,
			color: [...s.color],
			dark: s.dark && [...s.dark],
			deform: [...s.deform]
		})),
		constraints: skeleton.constraints.map(numbers),
		switches: skeleton.constraints.map((c) => c.kind === "ik" ? [
			c.bendDirection,
			c.compress,
			c.stretch
		] : null)
	};
}
/** Takes the skeleton, posed for the new animation, back towards `from`: at 0 it shows `from`, at 1 it stays as it is. */
function mixPose(skeleton, from, share) {
	const old = 1 - Math.min(1, Math.max(0, share));
	const blend = (a, b) => b + (a - b) * old;
	skeleton.bones.forEach((bone, i) => {
		BONE.forEach((k, n) => {
			let a = from.bones[i][n];
			if (ANGLES.has(k)) a -= Math.round((a - bone[k]) / 360) * 360;
			bone[k] = blend(a, bone[k]);
		});
	});
	skeleton.slots.forEach((slot, i) => {
		const was = from.slots[i];
		slot.color = slot.color.map((v, n) => blend(was.color[n], v));
		if (slot.dark && was.dark) slot.dark = slot.dark.map((v, n) => blend(was.dark[n], v));
		if (was.attachment !== slot.attachmentName) return;
		const length = Math.max(was.deform.length, slot.deform.length);
		if (length) slot.deform = Array.from({ length }, (_, n) => blend(was.deform[n] ?? 0, slot.deform[n] ?? 0));
	});
	skeleton.constraints.forEach((c, i) => {
		const was = from.constraints[i];
		const held = from.switches[i];
		if (c.kind === "ik" && held && old > .5) [c.bendDirection, c.compress, c.stretch] = held;
		put(c, numbers(c).map((v, n) => blend(was[n], v)));
	});
}
//#endregion
//#region vendor/bone-2d/src/runtime/character.ts
/**
* A character in a game: the skeleton of an export, the animation it plays (with a mix from the one before), its events and the places
* of its bones. No DOM in here; `index.ts` loads the pictures and draws.
*/
var DEFAULT_MIX = .2;
function createCharacter(data) {
	if (data?.bone2d !== 1) throw new Error("Not a Bone 2D character file");
	const doc = data.skeleton;
	const compiled = compileSkeleton(doc);
	const skeleton = createSkeleton(compiled, null);
	let track = null;
	/** What the pose is mixed from: an animation that plays on, or a pose that stands still. */
	let before = null;
	let mixed = 0;
	let mixTime = 0;
	let queue = [];
	/** The next pose starts the physics from rest. */
	let rest = true;
	const held = /* @__PURE__ */ new Map();
	const shown = /* @__PURE__ */ new Map();
	const animationNamed = (name) => {
		const found = doc.animations.find((a) => a.name === name);
		if (!found) throw new Error(`No animation "${name}". There are: ${doc.animations.map((a) => a.name).join(", ")}`);
		return found;
	};
	const boneNamed = (name) => skeleton.bones.find((b) => b.data.name === name);
	const events = (t, from, to) => {
		for (const key of eventsBetween(t.animation, from, to)) {
			const def = doc.events.find((e) => e.id === key.event);
			if (!def) continue;
			character.onEvent?.({
				name: def.name,
				int: key.int ?? def.int,
				float: key.float ?? def.float,
				string: key.string ?? def.string,
				animation: t.animation.name
			});
		}
	};
	/** Moves a track on by `dt` seconds; with `tell`, the events it passes are given out. */
	const advance = (t, dt, tell) => {
		const [lo, hi] = playSpan(t.animation.duration, t.mode.range);
		if (t.fresh && tell) events(t, t.time - 1e-9, t.time);
		t.fresh = false;
		if (t.done) return;
		const from = t.time;
		const dir = t.dir;
		const next = advancePlayback({
			time: t.time,
			dir: t.dir
		}, dt * t.speed, t.animation.duration, t.mode);
		t.time = next.time;
		t.dir = next.dir;
		t.done = next.stopped;
		if (!tell || t.dir !== dir || dir < 0) return;
		if (next.time >= from) events(t, from, next.time);
		else {
			events(t, from, hi);
			events(t, lo - 1e-9, next.time);
		}
	};
	const apply = (t) => {
		applyAnimation(skeleton, t?.animation ?? null, t?.time ?? 0);
		for (const [slot, attachment] of shown) {
			const s = skeleton.slots.find((x) => x.data.name === slot);
			if (s) s.attachmentName = attachment;
		}
	};
	/** What the animations ask for right now, before the constraints have their say. */
	const compose = () => {
		if (!before) return apply(track);
		let from;
		if ("animation" in before) {
			apply(before);
			from = capturePose(skeleton);
		} else from = before;
		apply(track);
		mixPose(skeleton, from, mixed / mixTime);
	};
	const pose = (dt, previousTime) => {
		compose();
		for (const [name, [x, y]] of held) {
			const bone = boneNamed(name);
			if (!bone) continue;
			[bone.x, bone.y] = bone.parent ? bone.parent.worldToLocal(x, y) : [(x - skeleton.x) / skeleton.scaleX, (y - skeleton.y) / skeleton.scaleY];
		}
		if (rest) {
			rest = false;
			skeleton.updateWorldTransform("reset");
			return;
		}
		if (track) {
			const now = track.time;
			if (now >= previousTime) applyPhysicsResets(skeleton, track.animation, previousTime, now);
			else {
				applyPhysicsResets(skeleton, track.animation, previousTime, track.animation.duration);
				applyPhysicsResets(skeleton, track.animation, -1, now);
			}
		}
		skeleton.update(dt);
		skeleton.updateWorldTransform("update");
	};
	const start = (name, options) => {
		const animation = animationNamed(name);
		const settings = playOf(animation);
		const mode = {
			...settings,
			loop: options.loop ?? settings.loop
		};
		const mix = Math.max(0, options.mix ?? DEFAULT_MIX);
		if (track && mix > 0) {
			if (before) {
				compose();
				before = capturePose(skeleton);
			} else before = track;
			mixed = 0;
			mixTime = mix;
		} else before = null;
		track = {
			animation,
			time: playSpan(animation.duration, mode.range)[0],
			dir: 1,
			mode,
			speed: options.speed ?? 1,
			fresh: true,
			done: false
		};
	};
	const character = {
		/** The names of the animations and of the skins in the file. */
		animations: doc.animations.map((a) => a.name),
		skins: doc.skins.slice(1).map((s) => s.name),
		data,
		/** The pictures, by name: filled by `loadCharacter`. */
		images: /* @__PURE__ */ new Map(),
		/** The posed skeleton, for what the functions here do not cover. */
		skeleton,
		onEvent: null,
		/** Called once when an animation that does not loop reaches its end. */
		onEnd: null,
		/** Where the feet are (the origin of the skeleton), y up. */
		get x() {
			return skeleton.x;
		},
		set x(v) {
			skeleton.x = v;
		},
		get y() {
			return skeleton.y;
		},
		set y(v) {
			skeleton.y = v;
		},
		/** 1 = the size it was made. A negative number mirrors it, to face the other way. */
		get scaleX() {
			return skeleton.scaleX;
		},
		set scaleX(v) {
			skeleton.scaleX = v;
		},
		get scaleY() {
			return skeleton.scaleY;
		},
		set scaleY(v) {
			skeleton.scaleY = v;
		},
		/** The animation that plays, null before the first one. */
		get animation() {
			return track?.animation.name ?? null;
		},
		/** Seconds into it. */
		get time() {
			return track?.time ?? 0;
		},
		/** Plays an animation, now. Whatever waited in the queue is forgotten. */
		play(name, options = {}) {
			queue = [];
			start(name, options);
		},
		/** Plays an animation when the current one reaches its end (a looping one: at the end of this round). */
		playNext(name, options = {}) {
			animationNamed(name);
			if (!track) start(name, options);
			else queue.push({
				name,
				options
			});
		},
		/** Moves time on by `seconds` and poses the skeleton. Call it once a frame. */
		update(seconds) {
			const dt = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
			const previousTime = track?.time ?? 0;
			let ended = null;
			if (track) {
				const wasDone = track.done;
				const was = track.time;
				advance(track, dt, true);
				const wrapped = track.mode.loop && !track.mode.pingPong && track.time < was;
				if (queue.length && (track.done || wrapped)) {
					const next = queue.shift();
					if (track.done && !wasDone) ended = track.animation.name;
					start(next.name, next.options);
					advance(track, 0, true);
				} else if (track.done && !wasDone) ended = track.animation.name;
			}
			if (before) {
				if ("animation" in before) advance(before, dt, false);
				mixed += dt;
				if (mixed >= mixTime) before = null;
			}
			pose(dt, previousTime);
			if (ended) character.onEnd?.(ended);
		},
		/** Shows one skin, several worn together, or (null) the default one. */
		setSkin(names) {
			const ids = (names === null ? [] : [names].flat()).map((name) => {
				const skin = doc.skins.find((s) => s.name === name);
				if (!skin) throw new Error(`No skin "${name}". There are: ${character.skins.join(", ")}`);
				return skin.id;
			});
			skeleton.setSkin(ids.length ? composeSkins(compiled, ids) : null);
		},
		/** Puts a picture of its own into a slot (null empties it), whatever the animation says; undefined gives the slot back. */
		setAttachment(slot, attachment) {
			if (attachment === void 0) shown.delete(slot);
			else shown.set(slot, attachment);
		},
		/** Where a bone is, in the coordinates of the game; null when there is no bone of that name. */
		bone(name) {
			const b = boneNamed(name);
			if (!b) return null;
			return {
				x: b.worldX,
				y: b.worldY,
				rotation: Math.atan2(b.c, b.a) * 180 / Math.PI,
				length: Math.hypot(b.tipX - b.worldX, b.tipY - b.worldY)
			};
		},
		/** Holds a bone at a place: the target of an IK chain to aim or to reach. */
		moveBone(name, x, y) {
			if (!boneNamed(name)) throw new Error(`No bone "${name}"`);
			held.set(name, [x, y]);
		},
		/** Gives a held bone back to the animation. */
		releaseBone(name) {
			held.delete(name);
		},
		/** The box the pictures cover right now. */
		bounds() {
			const b = skeleton.getBounds();
			return b ? {
				x: b[0],
				y: b[1],
				width: b[2],
				height: b[3]
			} : null;
		},
		/** Lets the physics start from rest again: after the character was moved to a new place at once. */
		resetPhysics() {
			rest = true;
		}
	};
	character.update(0);
	rest = true;
	return character;
}
//#endregion
export { createCharacter, interiorPoints, meshWorldVertices, migrateProject, newAnimation, newBone, newSkin, newSlot, subdivideOutline, triangulate, validateProject };
