"""Build the Claude Code outfit's transparent eight-state and costume-change atlases."""

import argparse
import json
from pathlib import Path
import shutil
import subprocess

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

from chroma_key import extract_green
from sprite_atlas import (
    Atlas, BASELINE, CELL, COLUMNS, blend, end_at, fit_neutral, grounded_floor, head_band,
    resample_rgba, solid_bounds, stabilize_shoe_contact, start_at,
)
from video_runtime import ffmpeg


ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "artifacts/design/preprocessed"
SOURCE = ART / "source-videos/claude-code-form-v1"
OUTPUT = ART / "frames/runtime-claude-code-v1"
BUILTIN = ROOT / "apps/pet/assets/builtin"
ORIGINAL = BUILTIN.parent / "claude-original"
ROI = (246, 48, 468, 470)
DECODE = (
    "scale=960:540:force_original_aspect_ratio=decrease,"
    "pad=960:540:(ow-iw)/2:(oh-ih)/2:color=0x00ff00,"
    f"crop={ROI[2]}:{ROI[3]}:{ROI[0]}:{ROI[1]}"
)
IDLE = "01-idle/Animate_the_exact_three_head_t_2026-11-27T12-34-42.mp4"
ERROR = "07-error/Animate_the_exact_three_head_t_2026-11-28T07-15-39.mp4"
SLEEPING = "08-sleeping/sleeping-original.mp4"


def neutral_cell():
    source = ART / "masters/claude-code-form-v1/neutral-reference-1920x1080.png"
    with Image.open(source) as master:
        image, _ = extract_green(master)
    bounds = solid_bounds(image)
    scale = 184 / (bounds[3] - bounds[1])
    size = tuple(round(side * scale) for side in image.size)
    frame = Image.new("RGBA", CELL)
    frame.alpha_composite(image.resize(size, Image.Resampling.LANCZOS), (
        round(CELL[0] / 2 - size[0] / 2), BASELINE - round(bounds[3] * scale),
    ))
    return frame


def fit_screen(height, width):
    """Fit low-frequency color changes visible on both sides of the character."""
    y, x = np.mgrid[-1:1:complex(height), -1:1:complex(width)]
    terms = np.stack([np.ones_like(x), x, y, x * y, x * x, y * y], axis=2)
    clean = ((abs(x) > 0.7) | (y < -0.86)) & (y < 0.78)
    samples = clean & (np.indices(clean.shape)[0] % 8 == 0) & (np.indices(clean.shape)[1] % 8 == 0)
    return terms.astype(np.float32), samples, np.linalg.pinv(terms[samples]).astype(np.float32)


SCREEN, SAMPLE, SCREEN_INVERSE = fit_screen(ROI[3], ROI[2])


def color_matte(rgb, *, idle=False):
    """Key a changing screen using its RGB field and its dominant chroma."""
    rgb = rgb.astype(np.float32)
    samples = rgb[SAMPLE]
    model = SCREEN_INVERSE @ samples
    screen = (SCREEN @ model).clip(0, 255)
    noise = np.quantile(np.max(abs(samples - screen[SAMPLE]), axis=1), 0.97)
    difference = np.max(abs(rgb - screen), axis=2)
    red, green, blue = np.moveaxis(rgb, 2, 0)
    screen_color = np.median(samples, axis=0)
    teal = idle and screen_color[1] - screen_color[0] > 90 and abs(screen_color[2] - screen_color[1]) < 40
    if teal:
        # Both cyan channels carry the background. Pastel blue strands still
        # have much less green relative to red than even a darkened screen.
        cyan = np.minimum(
            (green - red) / np.maximum(1, screen[:, :, 1] - screen[:, :, 0]),
            (blue - red) / np.maximum(1, screen[:, :, 2] - screen[:, :, 0]),
        )
        rejected = cyan > 0.92
    elif screen_color[2] - screen_color[0] > 100 and screen_color[2] - screen_color[1] > 50:
        # Blue is still the screen color when compression darkens it in the hair
        # gaps. The pastel strands have a much higher red channel.
        rejected = (
            (red < screen[:, :, 0] + 31)
            & (blue - green > 42)
            & (blue - red > 74)
        )
    else:
        # The green-to-gray dissolve leaves locally more saturated green in the
        # gaps than on the flat part of the screen.
        rejected = (green - np.maximum(red, blue)) > 14

    core = (difference > max(24, noise + 12)) & ~rejected
    core = ndimage.binary_closing(core, iterations=1) & ~rejected
    labels, _ = ndimage.label(core)
    sizes = np.bincount(labels.ravel())
    sizes[0] = 0
    core = labels == np.argmax(sizes)
    # Fill tiny holes in the costume without filling the larger sleeve and hair gaps.
    holes, _ = ndimage.label(ndimage.binary_fill_holes(core) & ~core)
    holes_to_keep = np.bincount(holes.ravel()) <= 24
    holes_to_keep[0] = False
    core |= holes_to_keep[holes] & ~rejected

    support = ndimage.binary_dilation(core, iterations=2) & (difference > max(8, noise + 3)) & ~rejected
    solid = ndimage.binary_erosion(core, iterations=1)
    if teal:
        solid &= cyan < 0.28
    edge = (core | support) & ~solid
    nearest = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    foreground = rgb[nearest[0][edge], nearest[1][edge]]
    vector = foreground - screen[edge]
    coverage = np.sum((rgb[edge] - screen[edge]) * vector, axis=1)
    coverage /= np.maximum(1, np.sum(vector * vector, axis=1))
    rgba = np.zeros((*core.shape, 4), dtype=np.uint8)
    rgba[solid, :3] = rgb[solid]
    rgba[solid, 3] = 255
    rgba[edge, :3] = foreground
    rgba[edge, 3] = np.rint(coverage.clip(0, 1) * 255)
    rgba[rgba[:, :, 3] == 0] = 0
    return Image.fromarray(rgba)


def clean_shoe_spill(frame):
    """Restore the leather-colored contact edge where green mixed into the brown."""
    box = (ROI[2] // 2 - 46, 371, ROI[2] // 2 + 46, 422)
    rgba = np.array(frame.crop(box))
    red, green, blue, alpha = np.moveaxis(rgba.astype(np.float32), 2, 0)
    # A warm toe highlight is still redder than a green-contaminated shadow.
    spill = (alpha > 0) & (red > blue + 12) & (green > red * 0.80 + blue * 0.20)
    interior = (alpha >= 250) & (red - green > 12) & (red >= blue + 12)
    if np.any(spill) and np.any(interior):
        nearest = ndimage.distance_transform_edt(
            ~interior, return_distances=False, return_indices=True,
        )
        rgba[spill, :3] = rgba[nearest[0][spill], nearest[1][spill], :3]
        frame.paste(Image.fromarray(rgba), box)
    return frame


def despill_green(frame):
    rgba = np.array(frame)
    limit = np.maximum(rgba[:, :, 0], rgba[:, :, 2]).astype(np.uint16) + 5
    rgba[:, :, 1] = np.minimum(rgba[:, :, 1], limit)
    return Image.fromarray(rgba)


def effect_matte(rgb, background):
    """Recover the opacity of translucent highlights and detached sparks on green."""
    rgb = rgb.astype(np.float32)
    red, green, blue = np.moveaxis(rgb, 2, 0)
    screen = background[1] - max(background[0], background[2])
    alpha = (1 - (green - np.maximum(red, blue)) / screen).clip(0, 1)
    alpha[(alpha < 0.06) | (np.max(abs(rgb - background), axis=2) < 15)] = 0
    support = ndimage.binary_dilation(alpha > 0.37, iterations=3)
    alpha[~support] = 0
    foreground = (rgb - background * (1 - alpha[..., None])) / np.maximum(alpha[..., None], 1 / 255)
    return Image.fromarray(np.dstack((foreground.clip(0, 255), alpha * 255)).round().astype(np.uint8))


def keyed_frames(path, effect=False):
    raw = subprocess.check_output([
        ffmpeg(), "-v", "error", "-i", str(SOURCE / path), "-vf", DECODE,
        "-fps_mode", "passthrough", "-an", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
    ])
    frames, backgrounds = [], []
    for rgb in np.frombuffer(raw, np.uint8).reshape(-1, ROI[3], ROI[2], 3):
        background = np.median(rgb[SAMPLE], axis=0)
        backgrounds.append(background.astype(int).tolist())
        screen_green = background[1] - max(background[0], background[2]) >= 125
        if screen_green and effect:
            frame = effect_matte(rgb, background)
        elif screen_green:
            frame, _ = extract_green(Image.fromarray(rgb))
        else:
            frame = color_matte(rgb, idle=path == IDLE)
        if screen_green:
            frame = clean_shoe_spill(frame)
        frames.append(despill_green(frame))
    return frames, backgrounds


def place(frame, transform, edge_scale=(1, 1)):
    width, height, left, top = np.rint(transform).astype(int)
    resized = frame.resize((width, height), Image.Resampling.LANCZOS)
    if edge_scale != (1, 1):
        # Only compress the outer bands. Keep the character's pose and the
        # middle of the ribbon at their regular scale throughout the change.
        width = CELL[0]
        inner_left, inner_right = 29, width - 29
        mapped_edges = (
            inner_left * (1 - edge_scale[0]),
            inner_left,
            inner_right,
            inner_right + (width - inner_right) * edge_scale[1],
        )
        bands = (0, inner_left, inner_right, width)
        mesh = []
        for index, (start, stop) in enumerate(zip(bands, bands[1:])):
            x0, x1 = mapped_edges[index] - left, mapped_edges[index + 1] - left
            y0, y1 = -top, CELL[1] - top
            mesh.append(((start, 0, stop, CELL[1]), (x0, y0, x0, y1, x1, y1, x1, y0)))
        return resized.transform(CELL, Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)
    canvas = Image.new("RGBA", CELL)
    canvas.alpha_composite(resized, (left, top))
    return canvas


def fitted_transform(frame, neutral):
    size, offset = fit_neutral(frame, neutral)
    return np.array((*size, *offset), dtype=float)


def align(raw, before, after=None):
    first = fitted_transform(raw[0], before)
    last = fitted_transform(raw[-1], after) if after is not None else first
    center = head_band(before)[1]
    floor = grounded_floor(before, center)
    progress = np.linspace(0, 1, len(raw))
    progress = (progress * progress * (3 - 2 * progress))[:, None]
    transforms = first * (1 - progress) + last * progress
    edge_scale = (1, 1)
    if after is not None:
        extents = [
            (left + box[0] * width / frame.width, left + box[2] * width / frame.width)
            for frame, (width, _, left, _) in zip(raw, transforms)
            if (box := frame.getchannel("A").point(lambda alpha: 255 if alpha >= 24 else 0).getbbox())
        ]
        outside_left = min(left for left, _ in extents)
        outside_right = max(right for _, right in extents)
        edge_scale = (
            max(1, (29 - outside_left) / (29 - 6)),
            max(1, (outside_right - (CELL[0] - 29)) / (29 - 6)),
        )
    frames = []
    for index, (frame, transform) in enumerate(zip(raw, transforms)):
        image = place(frame, transform, edge_scale)
        if after is None:
            image = stabilize_shoe_contact(image, floor, center)
        else:
            # Fade off only the outermost effect pixels. The actor stays inside the cell.
            alpha = np.array(image.getchannel("A"), dtype=np.float32)
            x = np.minimum(np.arange(CELL[0]), np.arange(CELL[0] - 1, -1, -1))
            y = np.minimum(np.arange(CELL[1]), np.arange(CELL[1] - 1, -1, -1))
            alpha *= np.minimum(1, x / 4)[None, :] * np.minimum(1, y / 4)[:, None]
            image.putalpha(Image.fromarray(np.rint(alpha).astype(np.uint8)))
        box = image.getchannel("A").getbbox()
        if not box or not (0 < box[0] < box[2] < CELL[0] and 0 < box[1] < box[3] < CELL[1]):
            raise ValueError(f"Frame {index} touches the cell border: {box}")
        frames.append(image)
    return frames, first.astype(int).tolist(), last.astype(int).tolist()


def settle_loop(frames):
    """Blend only the last few matching held poses into the loop's first pose."""
    return end_at(frames, frames[0], length=5)


def smoothstep(value):
    t = np.clip(value, 0, 1)
    return t * t * (3 - 2 * t)


def match_pose(pose, frame, grid):
    """Map master-pose coordinates onto the same features in a nearby video frame."""
    def luminance(image):
        background = Image.new("RGBA", CELL, "#606060")
        background.alpha_composite(image)
        return np.asarray(background.convert("L"), dtype=np.float32) / 255

    first, second = luminance(pose), luminance(frame)
    flow = np.zeros_like(grid)
    for blur, window in ((3, 6), (1.5, 4), (0.7, 2.5)):
        reference = ndimage.gaussian_filter(first, blur)
        target = ndimage.gaussian_filter(second, blur)
        gradients = np.gradient(target)
        for _ in range(6):
            coordinates = grid + flow
            dy, dx = [ndimage.map_coordinates(g, coordinates, order=1) for g in gradients]
            residual = reference - ndimage.map_coordinates(target, coordinates, order=1)
            yy, xx, yx, yr, xr = [
                ndimage.gaussian_filter(term, window)
                for term in (dy * dy, dx * dx, dy * dx, dy * residual, dx * residual)
            ]
            yy += 0.00015
            xx += 0.00015
            determinant = yy * xx - yx * yx
            step = np.stack((xx * yr - yx * xr, yy * xr - yx * yr)) / determinant
            flow = ndimage.gaussian_filter(flow + step.clip(-1.2, 1.2), (0, 1.6, 1.6))
    return flow


def join_neutral(frames, neutral, length=12):
    """Register both drawings before interpolating the short neutral handoff."""
    grid = np.indices((CELL[1], CELL[0]), dtype=np.float32)
    result = list(frames)
    result[0] = neutral
    for index in range(1, length):
        weight = smoothstep(index / length)
        flow = match_pose(neutral, frames[index], grid)
        origin = grid
        for _ in range(4):
            displacement = np.stack([
                ndimage.map_coordinates(axis, origin, order=1, mode="nearest") for axis in flow
            ])
            origin = grid - weight * displacement
        master = resample_rgba(neutral, *origin)
        source = resample_rgba(frames[index], *(origin + displacement))
        result[index] = blend(master, source, weight)
    return result


def idle_cycle(frames, neutral):
    return join_neutral(join_neutral(frames, neutral)[::-1], neutral)[::-1]


def sleeping_phases(frames, neutral):
    # The take ends asleep. Retrace the settled breathing and the original
    # entry separately so the last source frame and its neighbors stay adjacent.
    settled = 62
    enter = join_neutral(frames[:settled + 1], neutral)
    breath = frames[settled:]
    return enter, breath + breath[-2::-1], enter[::-1]


def add_hold(page, state, frames, neutral, start, hold, last):
    """The entry is also the safe return path from this clip's held pose."""
    loop = settle_loop(frames[hold:last + 1])
    enter = start_at(frames[start:hold] + [loop[0]], neutral)
    page.add_sustained(state, (enter, loop, enter[::-1]))


def inspect_sheet(clips, pages, neutral):
    by_name = {page.filename: page for page in pages}
    sheet = Image.new("RGB", (9 * 116, len(clips) * 137), "#f7f7fa")
    draw = ImageDraw.Draw(sheet)
    for row, (name, clip) in enumerate(clips.items()):
        page = by_name[clip["image"]]
        first = clip["row"] * COLUMNS + clip["column"]
        draw.text((5, row * 137 + 3), name, fill="black")
        frames = [neutral] + [
            page.frames[first + round(index * (clip["frames"] - 1) / 7)] for index in range(8)
        ]
        for column, frame in enumerate(frames):
            tile = Image.new("RGBA", CELL, "#20242c" if column % 2 else "#ffffff")
            tile.alpha_composite(frame)
            sheet.paste(tile.convert("RGB").resize((114, 124)), (column * 116, row * 137 + 13))
    return sheet


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--install", action="store_true", help="update reference sheets and bundled costume changes")
    args = cli.parse_args()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((BUILTIN / "musume.json").read_text(encoding="utf-8"))
    forms = {form["id"]: form for form in manifest["forms"]}
    neutral = neutral_cell()
    poses = {"claude": neutral}
    for form_id, page in {
        "default": "homewear-original/spritesheet.png",
        "codex": "codex-original/codex-idle.png",
    }.items():
        with Image.open(BUILTIN.parent / page) as atlas:
            poses[form_id] = atlas.crop((0, 0, *CELL)).convert("RGBA")

    report = {}

    def read(path, source="claude", target=None):
        raw, backgrounds = keyed_frames(path, effect=target is not None)
        frames, first, last = align(raw, poses[source], poses[target] if target else None)
        report[path] = {
            "frames": len(frames), "firstTransform": first, "lastTransform": last,
            "backgroundSamples": backgrounds[::8],
        }
        print(f"Keyed {len(frames)} frames of {path}: {first} -> {last}", flush=True)
        return frames

    clips = {}
    idle = Atlas("claude-idle.webp", clips)
    raw_idle = read(IDLE)
    idle.add("idle", idle_cycle(raw_idle, neutral), looping=True)

    thinking = Atlas("claude-thinking.webp", clips)
    add_hold(thinking, "thinking", read("02-thinking/thinking-original.mp4"), neutral, 15, 66, 119)

    work = Atlas("claude-work.webp", clips)
    add_hold(work, "working", read("03-working/working-original.mp4"), neutral, 12, 41, 119)
    add_hold(work, "waiting-permission", read("04-waiting/waiting-original.mp4"), neutral, 16, 43, 111)

    reactions = Atlas("claude-reactions.webp", clips)
    wave = read("05-notification/notification-original.mp4")
    # The generator repeated the same stroke five times. Join the raised palm at
    # matching points, leaving two complete waves before the recorded lowering.
    wave_join = [blend(wave[a], wave[b], weight) for a, b, weight in (
        (14, 55, 0.25), (15, 56, 0.5), (16, 57, 0.75),
    )]
    reactions.add("notification", end_at(start_at(wave[:14] + wave_join + wave[58:117], neutral), neutral))
    reactions.add("notification-still", [wave[72]], fps=1)
    done = read("06-done/done-original.mp4")
    reactions.add("done", end_at(start_at(done[3:113], neutral), neutral))
    reactions.add("done-still", [done[45]], fps=1)

    rest = Atlas("claude-rest.webp", clips)
    add_hold(rest, "error", read(ERROR), neutral, 24, 73, 113)
    sleeping = Atlas("claude-sleeping.webp", clips)
    sleeping.add_sustained("sleeping", sleeping_phases(read(SLEEPING), neutral), exit_fps=24)

    changes = {}
    home_change = Atlas("claude-homewear-change.webp", changes)
    codex_change = Atlas("claude-codex-change.webp", changes)
    for page, source, target, path, start, stop in [
        (home_change, "default", "claude", "homewear-to-claude-code", 12, 111),
        (home_change, "claude", "default", "claude-code-to-homewear", 8, 107),
        (codex_change, "codex", "claude", "codex-to-claude-code", 5, 111),
        (codex_change, "claude", "codex", "claude-code-to-codex", 8, 112),
    ]:
        frames = read(f"costume-change/{path}-original.mp4", source, target)
        selected = end_at(start_at(frames[start:stop], poses[source]), poses[target])
        # Overlapping blue light and warm cloth can pick up green at the
        # resized, semitransparent edges. Keep the two shared poses byte-exact.
        selected[1:-1] = [despill_green(frame) for frame in selected[1:-1]]
        page.add(path, selected)
        forms[source]["clips"][f"form-to-{target}"] = changes[path]

    pages = [idle, thinking, work, reactions, rest, sleeping, home_change, codex_change]
    state_names = ("idle", "thinking", "working", "waiting-permission", "notification", "done", "error", "sleeping")
    inspect_sheet({name: clips[name] for name in state_names}, pages, neutral).save(OUTPUT / "states.png")
    inspect_sheet(changes, pages, neutral).save(OUTPUT / "costume-changes.png")
    inspect_sheet(
        {name: clip for name, clip in clips.items() if name.endswith(("-enter", "-exit"))}, pages, neutral,
    ).save(OUTPUT / "state-boundaries.png")
    del clips["idle"]["image"]
    # Keep the live rig and its fallback poses in the desktop manifest.
    reference = json.loads((ORIGINAL / "musume.json").read_text(encoding="utf-8"))
    reference["forms"][0].update(image=idle.filename, clips=clips)
    for page in pages:
        page.save(OUTPUT)
    for name, data in (
        ("musume.json", manifest), ("claude-original.json", reference), ("source-report.json", report),
    ):
        (OUTPUT / name).write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n",
        )
    if args.install:
        for page in pages:
            folder = BUILTIN if page in (home_change, codex_change) else ORIGINAL
            shutil.copyfile(OUTPUT / page.filename, folder / page.filename)
        shutil.copyfile(OUTPUT / "claude-original.json", ORIGINAL / "musume.json")
        shutil.copyfile(OUTPUT / "musume.json", BUILTIN / "musume.json")


if __name__ == "__main__":
    main()
