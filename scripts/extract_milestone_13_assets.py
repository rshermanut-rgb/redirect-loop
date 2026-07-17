"""Extract and palette-clean the coordinated Milestone 13 catastrophe family."""

from pathlib import Path

from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/visual/generated/milestone-13-catastrophe-family-source.png"
ASTEROID_OUTPUT = ROOT / "assets/visual/asteroid/asteroid_entry.png"
IMPACT_OUTPUT = ROOT / "assets/visual/asteroid/impact_sequence.png"
DEBRIS_OUTPUT = ROOT / "assets/visual/effects/final_debris.png"
DESTROYED_OUTPUT = ROOT / "assets/visual/effects/destroyed_world.png"
ENDING_OUTPUT = ROOT / "assets/visual/ui/ending_signal_lost.png"
PREVIEW_OUTPUT = ROOT / "work/milestone-13-catastrophe-asset-review.png"

PALETTE = tuple(
    tuple(bytes.fromhex(value.removeprefix("#")))
    for value in (
        "#080b17", "#101626", "#182238", "#223049", "#2f4054", "#3d5060",
        "#536775", "#6c7d82", "#879393", "#a5aaa0", "#c1c0ae", "#ded8bd",
        "#f2e7c1", "#263f35", "#3c5b3e", "#5f7843", "#8c9550", "#5a3a2a",
        "#8b5230", "#bd6b32", "#c7c29e", "#e8e1b5", "#fff1ce", "#2f7f8c",
        "#55b6b8", "#8de1d2", "#8a2f24", "#c04b2b", "#e76d32", "#f19a3e",
        "#ffd166", "#fff5d6",
    )
)
COLOR = {"#" + "".join(f"{channel:02x}" for channel in value): value for value in PALETTE}

# Tight source registrations preserve the generated silhouettes. Each result is then
# reduced into a fixed native frame without runtime scaling.
ASTEROID_CROPS = (
    (120, 102, 220, 242),
    (314, 96, 472, 264),
    (528, 72, 704, 282),
    (764, 68, 956, 292),
    (1004, 58, 1192, 302),
    (1236, 40, 1480, 312),
)
ASTEROID_SIZES = ((24, 34), (34, 44), (46, 56), (58, 68), (72, 82), (90, 94))

IMPACT_CROPS = (
    (52, 332, 282, 582),
    (286, 370, 586, 590),
    (596, 372, 862, 600),
    (900, 350, 1174, 610),
    (1186, 404, 1474, 594),
)

DEBRIS_CROPS = (
    (48, 640, 216, 790),
    (226, 636, 394, 790),
    (404, 632, 548, 792),
    (48, 796, 218, 946),
    (222, 794, 404, 946),
    (398, 800, 552, 946),
)

DESTROYED_CROP = (588, 648, 1018, 946)
ENDING_CROP = (1034, 648, 1490, 946)


def is_chroma(pixel: tuple[int, int, int]) -> bool:
    red, green, blue = pixel
    return red > 170 and blue > 170 and green < 135 and abs(red - blue) < 105


def nearest_color(pixel: tuple[int, int, int]) -> tuple[int, int, int]:
    return min(
        PALETTE,
        key=lambda color: sum((component - target) ** 2 for component, target in zip(pixel, color)),
    )


def palette_clean(image: Image.Image, transparent_chroma: bool) -> Image.Image:
    source = image.convert("RGB")
    result = Image.new("RGBA", source.size, (0, 0, 0, 0))
    for y in range(source.height):
        for x in range(source.width):
            pixel = source.getpixel((x, y))
            if transparent_chroma and is_chroma(pixel):
                continue
            result.putpixel((x, y), (*nearest_color(pixel), 255))
    return result


def fit_subject(source: Image.Image, crop, subject_size, frame_size, bottom_offset=0) -> Image.Image:
    subject = palette_clean(source.crop(crop).resize(subject_size, Image.Resampling.NEAREST), True)
    frame = Image.new("RGBA", frame_size, (0, 0, 0, 0))
    x = (frame_size[0] - subject_size[0]) // 2
    y = frame_size[1] - subject_size[1] - bottom_offset
    frame.alpha_composite(subject, (x, y))
    return frame


def pack_asteroids(source: Image.Image) -> Image.Image:
    frame_size = (128, 96)
    sheet = Image.new("RGBA", (frame_size[0] * len(ASTEROID_CROPS), frame_size[1]), (0, 0, 0, 0))
    for index, (crop, size) in enumerate(zip(ASTEROID_CROPS, ASTEROID_SIZES)):
        frame = fit_subject(source, crop, size, frame_size, 1)
        sheet.alpha_composite(frame, (index * frame_size[0], 0))
    return sheet


def pack_impacts(source: Image.Image) -> Image.Image:
    frame_size = (224, 160)
    sheet = Image.new("RGBA", (frame_size[0] * len(IMPACT_CROPS), frame_size[1]), (0, 0, 0, 0))
    subject_sizes = ((140, 156), (212, 152), (204, 152), (196, 158), (212, 112))
    for index, (crop, size) in enumerate(zip(IMPACT_CROPS, subject_sizes)):
        frame = fit_subject(source, crop, size, frame_size, 0)
        sheet.alpha_composite(frame, (index * frame_size[0], 0))
    return sheet


def pack_debris(source: Image.Image) -> Image.Image:
    frame_size = (48, 40)
    sheet = Image.new("RGBA", (frame_size[0] * len(DEBRIS_CROPS), frame_size[1]), (0, 0, 0, 0))
    for index, crop in enumerate(DEBRIS_CROPS):
        frame = fit_subject(source, crop, (44, 36), frame_size, 1)
        sheet.alpha_composite(frame, (index * frame_size[0], 0))
    return sheet


def make_opaque_plate(source: Image.Image, crop, size) -> Image.Image:
    plate = source.crop(crop)
    fitted = ImageOps.fit(plate, size, method=Image.Resampling.NEAREST, centering=(0.5, 0.5))
    return palette_clean(fitted, False)


def validate(path: Path, image: Image.Image, frame_size=None, require_transparency=True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path)
    pixels = list(image.getdata())
    alpha = {pixel[3] for pixel in pixels}
    opaque = {pixel[:3] for pixel in pixels if pixel[3] == 255}
    if not opaque or not alpha.issubset({0, 255}) or any(color not in PALETTE for color in opaque):
        raise ValueError(f"Invalid catastrophe asset: {path}")
    if require_transparency and 0 not in alpha:
        raise ValueError(f"Transparent catastrophe asset has no transparent background: {path}")
    if not require_transparency and alpha != {255}:
        raise ValueError(f"Opaque catastrophe plate contains transparency: {path}")
    frame_count = 1
    if frame_size:
        frame_count = image.width // frame_size[0]
        frames = [
            image.crop((index * frame_size[0], 0, (index + 1) * frame_size[0], frame_size[1]))
            for index in range(frame_count)
        ]
        if any(not frame.getbbox() for frame in frames):
            raise ValueError(f"Empty frame in {path}")
        if len({frame.tobytes() for frame in frames}) != frame_count:
            raise ValueError(f"Duplicate frame in {path}")
    print(f"wrote {path.relative_to(ROOT)}: {image.width}x{image.height}, frames={frame_count}")


def main() -> None:
    source = Image.open(SOURCE).convert("RGB")
    if source.size != (1536, 1024):
        raise ValueError(f"Unexpected generated source size: {source.size}")

    asteroids = pack_asteroids(source)
    impacts = pack_impacts(source)
    debris = pack_debris(source)
    destroyed = make_opaque_plate(source, DESTROYED_CROP, (448, 192))
    ending = make_opaque_plate(source, ENDING_CROP, (480, 270))

    validate(ASTEROID_OUTPUT, asteroids, (128, 96))
    validate(IMPACT_OUTPUT, impacts, (224, 160))
    validate(DEBRIS_OUTPUT, debris, (48, 40))
    validate(DESTROYED_OUTPUT, destroyed, require_transparency=False)
    validate(ENDING_OUTPUT, ending, require_transparency=False)

    preview = Image.new("RGBA", (960, 540), (*COLOR["#101626"], 255))
    preview.alpha_composite(asteroids, (16, 16))
    preview.alpha_composite(impacts.resize((672, 96), Image.Resampling.NEAREST), (16, 128))
    preview.alpha_composite(debris.resize((576, 80), Image.Resampling.NEAREST), (16, 240))
    preview.alpha_composite(destroyed.resize((448, 192), Image.Resampling.NEAREST), (16, 336))
    preview.alpha_composite(ending.resize((320, 180), Image.Resampling.NEAREST), (624, 336))
    PREVIEW_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    preview.save(PREVIEW_OUTPUT)


if __name__ == "__main__":
    main()
