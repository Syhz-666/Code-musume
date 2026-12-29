"""Rebuild archived Codex motion references and the live costume-change atlas."""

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
    Atlas, BASELINE, CELL, end_at, fit_neutral, grounded_floor,
    head_band, solid_bounds, stabilize_shoe_contact, start_at,
)
from video_runtime import ffmpeg


ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "artifacts/design/preprocessed"
SOURCE = ART / "source-videos/codex-form-v2"
OUTPUT = ART / "frames/runtime-codex-v2"
BUILTIN = ROOT / "apps/pet/assets/builtin"
ORIGINAL = BUILTIN.parent / "codex-original"
ROI = (246, 48, 714, 518)
DECODE = (
    "scale=960:540:force_original_aspect_ratio=decrease,"
    "pad=960:540:(ow-iw)/2:(oh-ih)/2:color=0x00ff00,"
    f"crop={ROI[2] - ROI[0]}:{ROI[3] - ROI[1]}:{ROI[0]}:{ROI[1]}"
)


def first_cell(page):
    with Image.open(page) as atlas:
        return atlas.crop((0, 0, *CELL)).convert("RGBA")


def key_effect(rgb):
    """Keep soft sky-blue light and sparks in the forward change."""
    rgb = rgb.astype(np.float32)
    background = np.median(rgb[:, :36], axis=(0, 1))
    r, g, b = np.moveaxis(rgb, -1, 0)
    screen_green = background[1] - max(background[0], background[2])
    coverage = np.clip(1 - (g - np.maximum(r, b)) / screen_green, 0, 1)
    screen_noise = np.max(np.abs(rgb - background), axis=2) < 14
    coverage[(coverage < 0.06) | screen_noise] = 0
    support = ndimage.binary_dilation(coverage > 0.45, iterations=4)
    coverage[~support] = 0
    foreground = (rgb - background * (1 - coverage[:, :, None])) / np.maximum(
        coverage[:, :, None], 1 / 255
    )
    rgba = np.dstack((np.clip(foreground, 0, 255), coverage * 255)).round().astype(np.uint8)
    rgba[rgba[:, :, 3] == 0] = 0
    return Image.fromarray(rgba)


def read_frames(name, effect=False, neutral=None):
    source = SOURCE / name
    raw = subprocess.check_output([
        ffmpeg(), "-v", "error", "-i", str(source), "-vf", DECODE,
        "-fps_mode", "passthrough", "-an", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"
    ])
    frames = []
    transform = None
    decoded = np.frombuffer(raw, np.uint8).reshape(-1, ROI[3] - ROI[1], ROI[2] - ROI[0], 3)
    center = head_band(neutral)[1] if neutral is not None else None
    floor = grounded_floor(neutral, center) if neutral is not None else None
    if neutral is not None and floor is None:
        raise ValueError("The Codex reference has no solid shoe contact")
    for index, rgb in enumerate(decoded):
        image = key_effect(rgb) if effect and index > 0 else extract_green(Image.fromarray(rgb))[0]
        if transform is None:
            if neutral is not None:
                transform = fit_neutral(image, neutral)
            else:
                bounds = solid_bounds(image)
                scale = 184 / (bounds[3] - bounds[1])
                size = round(image.width * scale), round(image.height * scale)
                foot_center = 480 - ROI[0]
                offset = round(CELL[0] / 2 - foot_center * scale), BASELINE - round(bounds[3] * scale)
                transform = size, offset
        cell = Image.new("RGBA", CELL)
        cell.alpha_composite(image.resize(transform[0], Image.Resampling.LANCZOS), transform[1])
        if floor is not None:
            if index == 0:
                width_delta, center_delta = head_band(cell) - head_band(neutral)
                first_floor = grounded_floor(cell, center)
                if (
                    abs(width_delta) > 2 or abs(center_delta) > 1
                    or first_floor is None or abs(first_floor - floor) > 1
                ):
                    raise ValueError(
                        f"{name}: neutral head width {width_delta}, center {center_delta}, floor {first_floor}"
                    )
            cell = stabilize_shoe_contact(cell, floor, center)
        if effect:
            # Feather the generated sparks below the floor line into the
            # available space. The figure and its shoes end above this band.
            alpha = np.array(cell.getchannel("A"), dtype=np.float32)
            edge = np.minimum(np.arange(CELL[0]), np.arange(CELL[0] - 1, -1, -1))
            floor_fade = np.arange(CELL[1] - 1, -1, -1)
            alpha *= np.clip(edge / 4, 0, 1)[None, :] * np.clip(floor_fade / 7, 0, 1)[:, None]
            cell.putalpha(Image.fromarray(alpha.round().astype(np.uint8)))
        if not (bbox := cell.getbbox()) or not (0 < bbox[0] < bbox[2] < CELL[0] and 0 < bbox[1] < bbox[3] < CELL[1]):
            raise ValueError(f"{name} frame {index} reaches the cell boundary: {bbox}")
        frames.append(cell)
    print(f"Keyed {len(frames)} frames of {name}", flush=True)
    return frames


def idle_loop(frames):
    return end_at(frames, frames[0], length=4)


def sustained(frames, start, hold, end, neutral, exit_frames=None, *, align_width=False):
    loop = idle_loop(frames[hold:end])
    enter = start_at(frames[start:hold] + [loop[0]], neutral, align_width=align_width)
    if exit_frames is None:
        leave = enter[::-1]
    else:
        leave = end_at([loop[0], *exit_frames], neutral, align_width=align_width)
    return enter, loop, leave


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--install", action="store_true")
    args = parser.parse_args()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((BUILTIN / "musume.json").read_text(encoding="utf-8"))
    codex = next(form for form in manifest["forms"] if form["id"] == "codex")
    reference = json.loads((ORIGINAL / "musume.json").read_text(encoding="utf-8"))
    archived = next(form for form in reference["forms"] if form["id"] == "codex")
    neutral = first_cell(ORIGINAL / archived["image"])
    homewear = first_cell(BUILTIN.parent / "homewear-original/spritesheet.png")
    clips = {"idle": archived["clips"]["idle"]}
    pages = []

    thinking = read_frames("02-thinking/thinking-original.mp4", neutral=neutral)
    page = Atlas("codex-thinking.webp", clips)
    # Source indices are zero-based. The hand starts lowering after frame 148.
    page.add_sustained(
        "thinking", sustained(thinking, 14, 59, 149, neutral, thinking[149:185], align_width=True)
    )
    pages.append(page)

    working = read_frames("03-working/working-original.mp4", neutral=neutral)
    waiting = read_frames("04-waiting/waiting-original.mp4", neutral=neutral)
    page = Atlas("codex-work.webp", clips)
    page.add_sustained("working", sustained(working, 9, 42, 118, neutral))
    page.add_sustained(
        "waiting-permission", sustained(waiting, 8, 45, 115, neutral, align_width=True)
    )
    pages.append(page)

    notification = read_frames("05-notification/notification-original.mp4", neutral=neutral)
    done = read_frames("06-done/done-original.mp4", neutral=neutral)
    page = Atlas("codex-reactions.webp", clips)
    wave = start_at(notification[5:101], neutral, align_width=True)
    page.add("notification", end_at(wave, neutral, align_width=True), fps=25)
    page.add("notification-still", [notification[36]], fps=1)
    # Keep the open-mouth smile after the nod, then finish in the shared neutral pose.
    page.add("done", end_at(start_at(done[14:105], neutral), neutral), fps=32)
    page.add("done-still", [done[62]], fps=1)
    pages.append(page)

    error = read_frames("07-error/error-original.mp4", neutral=neutral)
    sleeping = read_frames("08-sleeping/sleeping-original.mp4", neutral=neutral)
    page = Atlas("codex-rest.webp", clips)
    page.add_sustained("error", sustained(error, 11, 57, 113, neutral, align_width=True), exit_fps=60)
    page.add_sustained("sleeping", sustained(sleeping, 10, 45, 116, neutral, align_width=True))
    pages.append(page)

    change = {}
    into_codex = read_frames("costume-change-v2/homewear-to-codex-original.mp4", effect=True)
    out_of_codex = read_frames("costume-change-v2/codex-to-homewear-original.mp4")
    page = Atlas("costume-change.webp", change)
    page.add("to-codex", end_at(start_at(into_codex[27:101], homewear), neutral), fps=30)
    page.add("to-homewear", end_at(start_at(out_of_codex[26:102], neutral), homewear), fps=30)
    pages.append(page)

    for page in pages:
        page.save(OUTPUT)
    for form in manifest["forms"]:
        if form["id"] == "default":
            form["clips"]["form-to-codex"] = change["to-codex"]
    codex["clips"]["form-to-default"] = change["to-homewear"]
    archived["clips"] = clips
    (OUTPUT / "codex-original.json").write_text(
        json.dumps(reference, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    manifest_text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    (OUTPUT / "musume.json").write_text(manifest_text, encoding="utf-8", newline="\n")

    sheet = Image.new("RGB", (11 * 144, len(pages) * 180), "#f4f5f7")
    draw = ImageDraw.Draw(sheet)
    for row, page in enumerate(pages):
        draw.text((4, row * 180 + 4), page.filename, fill="black")
        for index in range(11):
            frame = page.frames[round(index * (len(page.frames) - 1) / 10)]
            size = frame.resize((144, 156), Image.Resampling.LANCZOS)
            sheet.paste(size, (index * 144, row * 180 + 20), size.getchannel("A"))
    sheet.save(OUTPUT / "contact-sheet.png")

    if args.install:
        for page in pages:
            target = BUILTIN if page.filename == "costume-change.webp" else ORIGINAL
            shutil.copyfile(OUTPUT / page.filename, target / page.filename)
        shutil.copyfile(OUTPUT / "codex-original.json", ORIGINAL / "musume.json")
        shutil.copyfile(OUTPUT / "musume.json", BUILTIN / "musume.json")


if __name__ == "__main__":
    main()
