"""Extract and palette-clean the coordinated Milestone 11 Research family."""

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/visual/generated/milestone-11-research-detection-family-source.png"
SENSOR_OUTPUT = ROOT / "assets/visual/factions/research_sensor_sweep.png"
PORTRAIT_OUTPUT = ROOT / "assets/visual/factions/institute_scientist.png"
TELEMETRY_OUTPUT = ROOT / "assets/visual/ui/research_telemetry.png"
PREVIEW_OUTPUT = ROOT / "work/milestone-11-research-asset-review.png"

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
RESEARCH_PALETTE = tuple(
    COLOR[value]
    for value in (
        "#080b17", "#101626", "#182238", "#223049", "#2f4054", "#3d5060",
        "#536775", "#6c7d82", "#879393", "#a5aaa0", "#c1c0ae", "#ded8bd",
        "#f2e7c1", "#2f7f8c", "#55b6b8", "#8de1d2", "#fff1ce", "#fff5d6",
    )
)
PORTRAIT_PALETTE = RESEARCH_PALETTE + tuple(
    COLOR[value]
    for value in ("#5a3a2a", "#8b5230", "#bd6b32", "#c7c29e", "#e8e1b5")
)

# Six identically registered source cells, downsampled to native 32 x 48 sprites.
SENSOR_CROPS = (
    (52, 128, 244, 464),
    (293, 128, 485, 464),
    (543, 128, 735, 464),
    (794, 128, 986, 464),
    (1039, 128, 1231, 464),
    (1280, 128, 1472, 464),
)

# The same scientist in neutral, speaking, studying, and restrained-concern poses.
PORTRAIT_CROPS = (
    (79, 608, 335, 864),
    (334, 608, 590, 864),
    (570, 608, 826, 864),
    (816, 608, 1072, 864),
)

TELEMETRY_CROPS = (
    (1119, 728, 1215, 824),
    (1244, 728, 1340, 824),
    (1362, 728, 1458, 824),
)


def is_chroma(pixel: tuple[int, int, int]) -> bool:
    red, green, blue = pixel
    return red > 175 and blue > 175 and green < 110 and abs(red - blue) < 105


def nearest_palette_color(
    pixel: tuple[int, int, int], palette: tuple[tuple[int, int, int], ...]
) -> tuple[int, int, int]:
    return min(
        palette,
        key=lambda color: sum((component - target) ** 2 for component, target in zip(pixel, color)),
    )


def extract_frame(
    source: Image.Image,
    crop: tuple[int, int, int, int],
    size: tuple[int, int],
    palette: tuple[tuple[int, int, int], ...],
) -> Image.Image:
    sampled = source.crop(crop).resize(size, Image.Resampling.NEAREST)
    frame = Image.new("RGBA", size, (0, 0, 0, 0))
    for y in range(size[1]):
        for x in range(size[0]):
            pixel = sampled.getpixel((x, y))
            if not is_chroma(pixel):
                frame.putpixel((x, y), (*nearest_palette_color(pixel, palette), 255))
    return frame


def pack_frames(
    source: Image.Image,
    crops: tuple[tuple[int, int, int, int], ...],
    frame_size: tuple[int, int],
    palette: tuple[tuple[int, int, int], ...],
) -> Image.Image:
    sheet = Image.new("RGBA", (frame_size[0] * len(crops), frame_size[1]), (0, 0, 0, 0))
    for index, crop in enumerate(crops):
        sheet.alpha_composite(extract_frame(source, crop, frame_size, palette), (index * frame_size[0], 0))
    return sheet


def validate_and_save(path: Path, image: Image.Image, frame_size: tuple[int, int]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path)
    opaque_colors = {pixel[:3] for pixel in image.get_flattened_data() if pixel[3] == 255}
    alpha_values = {pixel[3] for pixel in image.get_flattened_data()}
    frames = [
        image.crop((x, 0, x + frame_size[0], frame_size[1]))
        for x in range(0, image.width, frame_size[0])
    ]
    if not opaque_colors or not alpha_values.issubset({0, 255}) or 255 not in alpha_values:
        raise ValueError(f"Invalid extracted sheet: {path}")
    if any(color not in PALETTE for color in opaque_colors):
        raise ValueError(f"Off-palette color in {path}")
    if any(not any(pixel[3] == 255 for pixel in frame.get_flattened_data()) for frame in frames):
        raise ValueError(f"Empty frame in {path}")
    if len({frame.tobytes() for frame in frames}) != len(frames):
        raise ValueError(f"Duplicate frame in {path}")
    print(
        f"wrote {path.relative_to(ROOT)}: {image.width}x{image.height}, "
        f"{len(opaque_colors)} palette colors, alpha={sorted(alpha_values)}"
    )


def main() -> None:
    source = Image.open(SOURCE).convert("RGB")
    if source.size != (1536, 1024):
        raise ValueError(f"Unexpected generated source size: {source.size}")

    sensor = pack_frames(source, SENSOR_CROPS, (32, 48), RESEARCH_PALETTE)
    portraits = pack_frames(source, PORTRAIT_CROPS, (32, 32), PORTRAIT_PALETTE)
    telemetry = pack_frames(source, TELEMETRY_CROPS, (12, 12), RESEARCH_PALETTE)

    validate_and_save(SENSOR_OUTPUT, sensor, (32, 48))
    validate_and_save(PORTRAIT_OUTPUT, portraits, (32, 32))
    validate_and_save(TELEMETRY_OUTPUT, telemetry, (12, 12))

    preview = Image.new("RGBA", (768, 352), (*COLOR["#101626"], 255))
    preview.alpha_composite(sensor.resize((576, 144), Image.Resampling.NEAREST), (16, 16))
    preview.alpha_composite(portraits.resize((384, 96), Image.Resampling.NEAREST), (16, 192))
    preview.alpha_composite(telemetry.resize((108, 36), Image.Resampling.NEAREST), (432, 216))
    PREVIEW_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    preview.save(PREVIEW_OUTPUT)


if __name__ == "__main__":
    main()
