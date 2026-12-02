"""Helpers for aligned, transparent 192 × 208 desktop-pet atlas cells."""

import numpy as np
from PIL import Image
from scipy import ndimage

CELL = (192, 208)
COLUMNS = 16
BASELINE = 200


def solid_bounds(image):
    return image.getchannel("A").point(lambda a: 255 if a >= 128 else 0).getbbox()


def head_band(image, top=0):
    """Measure the head above all hand gestures, excluding isolated hair tips."""
    alpha = np.asarray(image.getchannel("A")) >= 128
    spans = [np.flatnonzero(row) for row in alpha[43 - top:66 - top]]
    return np.median(
        [(xs[-1] - xs[0] + 1, (xs[0] + xs[-1]) / 2) for xs in spans if xs.size],
        axis=0,
    )


def grounded_floor(cell, center, half_width=12):
    left = round(center) - half_width
    bounds = solid_bounds(cell.crop((left, BASELINE - 20, left + 2 * half_width, CELL[1])))
    return BASELINE - 20 + bounds[3] if bounds else None


def fit_neutral(image, neutral):
    reference_bounds = solid_bounds(neutral)
    bounds = solid_bounds(image)
    scale = (reference_bounds[3] - reference_bounds[1]) / (bounds[3] - bounds[1])
    size = (round(image.width * scale), round(image.height * scale))
    draft = image.resize(size, Image.Resampling.LANCZOS)
    top = BASELINE - solid_bounds(draft)[3]
    width, _ = head_band(draft, top)
    ref_width, ref_center = head_band(neutral)
    size = round(size[0] * ref_width / width), size[1]
    _, center = head_band(image.resize(size, Image.Resampling.LANCZOS), top)
    return size, (round(ref_center - center), top)


def resample_rgba(image, y, x):
    pixels = np.asarray(image.convert("RGBa"))
    result = np.empty_like(pixels)
    for channel in range(4):
        result[:, :, channel] = ndimage.map_coordinates(
            pixels[:, :, channel], (y, x), order=1, mode="constant"
        )
    return Image.frombytes("RGBa", image.size, result.tobytes()).convert("RGBA")


def stabilize_shoe_contact(cell, floor, center):
    """Correct the shoe area when the generated pose briefly sinks into the floor."""
    current_floor = grounded_floor(cell, center)
    if current_floor is None or abs(current_floor - floor) <= 1:
        return cell

    # Interpolate in premultiplied RGBA so the localized warp keeps soft edges.
    left, right = round(center) - 25, round(center) + 25
    top = floor - 24
    strip = cell.crop((left, top, right, CELL[1]))
    y, x = np.indices((strip.height, strip.width), dtype=np.float32)
    horizontal = np.clip(np.minimum(x, strip.width - 1 - x) / 10, 0, 1)
    vertical = np.clip(y / 15, 0, 1)
    displaced_y = y + (current_floor - floor) * horizontal * vertical
    cell.paste(resample_rgba(strip, displaced_y, x), (left, top))
    return cell


def blend(a, b, weight):
    left = np.asarray(a, dtype=np.float32)
    right = np.asarray(b, dtype=np.float32)
    left_alpha = left[:, :, 3] * (1 - weight)
    right_alpha = right[:, :, 3] * weight
    alpha = left_alpha + right_alpha
    rgb = (left[:, :, :3] * left_alpha[:, :, None] + right[:, :, :3] * right_alpha[:, :, None])
    rgb /= np.maximum(1, alpha[:, :, None])
    return Image.fromarray(np.dstack((rgb, alpha)).round().astype(np.uint8))


def align_standing_width(frames, neutral):
    """Match the near-idle hair and hem silhouette while keeping the face and shoes planted."""
    def width(image, top, bottom):
        bounds = solid_bounds(image.crop((0, top, CELL[0], bottom)))
        return bounds[2] - bounds[0]

    window = 10
    # Use several near-neutral frames to pick a constant correction for each edge.
    hair, hem = (
        np.clip(
            width(neutral, top, bottom) / np.median(
                [width(frame, top, bottom) for frame in frames[1:6]]
            ) - 1,
            0,
            0.05,
        )
        for top, bottom in ((20, 70), (190, 201))
    )
    y, x = np.indices((CELL[1], CELL[0]), dtype=np.float32)
    relative_x = x - (CELL[0] - 1) / 2
    outer = np.clip((abs(relative_x) - 18) / 12, 0, 1)
    width_adjustment = outer * (
        hair * np.clip((94 - y) / 24, 0, 1) + hem * np.clip((y - 147) / 42, 0, 1)
    )
    mask = Image.fromarray(np.uint8(width_adjustment > 0) * 255)
    corrected = list(frames)
    for index in range(1, min(len(frames), window)):
        t = np.clip((window - index) / (window - 4), 0, 1)
        gain = width_adjustment * (t * t * (3 - 2 * t))
        source_x = x - relative_x * gain / (1 + gain)
        warped = resample_rgba(frames[index], y, source_x)
        corrected[index] = Image.composite(warped, frames[index], mask)
    return corrected


def start_at(frames, pose, length=5, align_width=False):
    if align_width:
        frames = align_standing_width(frames, pose)
    return [pose, *(blend(pose, frames[i], i / length) for i in range(1, length)), *frames[length:]]


def end_at(frames, pose, length=5, align_width=False):
    return start_at(frames[::-1], pose, length, align_width)[::-1]


class Atlas:
    def __init__(self, filename, clips):
        self.filename = filename
        self.clips = clips
        self.frames = []

    def add(self, state, frames, fps=24, looping=False):
        start = len(self.frames)
        self.clips[state] = {
            "image": self.filename, "row": start // COLUMNS, "column": start % COLUMNS,
            "frames": len(frames), "fps": fps, "looping": looping,
        }
        self.frames.extend(frames)

    def add_sustained(self, state, takes, exit_fps=48):
        enter, loop, leave = takes
        self.add(state + "-enter", enter)
        self.add(state, loop, looping=True)
        self.add(state + "-exit", leave, fps=exit_fps)

    def save(self, output):
        page = Image.new("RGBA", (CELL[0] * COLUMNS, CELL[1] * ((len(self.frames) + COLUMNS - 1) // COLUMNS)))
        if max(page.size) > 4096:
            raise ValueError(f"{self.filename}: exceeds texture dimensions ({page.size})")
        for index, frame in enumerate(self.frames):
            page.paste(frame, (index % COLUMNS * CELL[0], index // COLUMNS * CELL[1]))
        page.save(output / self.filename, lossless=True, method=4)
        print(f"Packed {self.filename}: {len(self.frames)} frames, {page.size}", flush=True)
