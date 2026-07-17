"""Extract and palette-clean the coordinated Milestone 10 trade family."""

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/visual/generated/milestone-10-foundry-trade-family-source.png"
STATION_OUTPUT = ROOT / "assets/visual/buildings/trade_station.png"
GHOST_OUTPUT = ROOT / "assets/visual/placement/ghost_trade_station.png"
PACKET_OUTPUT = ROOT / "assets/visual/logistics/trade_packet.png"
STANDING_OUTPUT = ROOT / "assets/visual/resources/standing.png"
BUILD_ICON_OUTPUT = ROOT / "assets/visual/ui/build-icons/trade_station.png"
PREVIEW_OUTPUT = ROOT / "work/milestone-10-trade-asset-review.png"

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
TRADE_PALETTE = tuple(
    COLOR[value]
    for value in (
        "#080b17", "#101626", "#182238", "#223049", "#2f4054", "#3d5060",
        "#536775", "#6c7d82", "#879393", "#a5aaa0", "#c1c0ae", "#ded8bd",
        "#f2e7c1", "#2f7f8c", "#55b6b8", "#8de1d2", "#8a2f24", "#c04b2b",
        "#e76d32", "#f19a3e", "#ffd166", "#fff5d6",
    )
)

STATION_CROPS = (
    (42, 120, 298, 376),
    (348, 120, 604, 376),
    (640, 120, 896, 376),
    (936, 120, 1192, 376),
    (1237, 120, 1493, 376),
)

GHOST_CROPS = (
    (322, 460, 578, 716),
    (632, 460, 888, 716),
    (943, 460, 1199, 716),
)

PACKET_CROPS = (
    (209, 816, 305, 912),
    (367, 816, 463, 912),
    (526, 816, 622, 912),
    (684, 816, 780, 912),
)

STANDING_CROPS = ((934, 789, 1078, 933),)
BUILD_ICON_CROPS = ((1155, 801, 1283, 929),)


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
    palette: tuple[tuple[int, int, int], ...] = TRADE_PALETTE,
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
) -> Image.Image:
    sheet = Image.new("RGBA", (frame_size[0] * len(crops), frame_size[1]), (0, 0, 0, 0))
    for index, crop in enumerate(crops):
        sheet.alpha_composite(extract_frame(source, crop, frame_size), (index * frame_size[0], 0))
    return sheet


def validate_and_save(path: Path, image: Image.Image) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path)
    opaque_colors = {pixel[:3] for pixel in image.get_flattened_data() if pixel[3] == 255}
    alpha_values = {pixel[3] for pixel in image.get_flattened_data()}
    if not opaque_colors or not alpha_values.issubset({0, 255}) or 255 not in alpha_values:
        raise ValueError(f"Invalid extracted sheet: {path}")
    if any(color not in PALETTE for color in opaque_colors):
        raise ValueError(f"Off-palette color in {path}")
    print(
        f"wrote {path.relative_to(ROOT)}: {image.width}x{image.height}, "
        f"{len(opaque_colors)} palette colors, alpha={sorted(alpha_values)}"
    )


def main() -> None:
    source = Image.open(SOURCE).convert("RGB")
    if source.size != (1536, 1024):
        raise ValueError(f"Unexpected generated source size: {source.size}")

    station = pack_frames(source, STATION_CROPS, (32, 32))
    ghosts = pack_frames(source, GHOST_CROPS, (32, 32))
    packets = pack_frames(source, PACKET_CROPS, (8, 8))
    standing = pack_frames(source, STANDING_CROPS, (12, 12))
    build_icon = pack_frames(source, BUILD_ICON_CROPS, (16, 16))

    for path, image in (
        (STATION_OUTPUT, station),
        (GHOST_OUTPUT, ghosts),
        (PACKET_OUTPUT, packets),
        (STANDING_OUTPUT, standing),
        (BUILD_ICON_OUTPUT, build_icon),
    ):
        validate_and_save(path, image)

    preview = Image.new("RGBA", (720, 360), (*COLOR["#101626"], 255))
    preview.alpha_composite(station.resize((640, 128), Image.Resampling.NEAREST), (16, 16))
    preview.alpha_composite(ghosts.resize((384, 128), Image.Resampling.NEAREST), (16, 168))
    preview.alpha_composite(packets.resize((128, 32), Image.Resampling.NEAREST), (416, 184))
    preview.alpha_composite(standing.resize((48, 48), Image.Resampling.NEAREST), (560, 176))
    preview.alpha_composite(build_icon.resize((64, 64), Image.Resampling.NEAREST), (624, 168))
    PREVIEW_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    preview.save(PREVIEW_OUTPUT)


if __name__ == "__main__":
    main()
