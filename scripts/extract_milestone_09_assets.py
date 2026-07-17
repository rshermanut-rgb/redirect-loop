"""Extract and palette-clean the coordinated Milestone 09 Foundry family."""

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/visual/generated/milestone-09-foundry-expansion-family-source.png"
STRUCTURE_OUTPUT = ROOT / "assets/visual/factions/foundry_structures.png"
CONSTRUCTION_OUTPUT = ROOT / "assets/visual/effects/foundry_construction.png"
TERRITORY_OUTPUT = ROOT / "assets/visual/factions/foundry_territory.png"
FITTING_OUTPUT = ROOT / "assets/visual/factions/foundry_conveyor_fittings.png"
PREVIEW_OUTPUT = ROOT / "work/milestone-09-foundry-asset-review.png"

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
FOUNDRY_STRUCTURE_PALETTE = tuple(
    COLOR[value]
    for value in (
        "#080b17", "#101626", "#182238", "#2f4054", "#3d5060", "#6c7d82",
        "#879393", "#ded8bd", "#5a3a2a", "#8a2f24", "#bd6b32", "#e76d32",
        "#f19a3e", "#ffd166",
    )
)

FOUNDRY_CONSTRUCTION_PALETTE = FOUNDRY_STRUCTURE_PALETTE + (
    COLOR["#55b6b8"], COLOR["#8de1d2"]
)

FOUNDRY_MARKER_PALETTE = tuple(
    COLOR[value]
    for value in (
        "#080b17", "#101626", "#182238", "#2f4054", "#3d5060", "#6c7d82",
        "#879393", "#5a3a2a", "#8a2f24", "#bd6b32", "#f19a3e", "#ffd166",
    )
)

# Four evenly registered 320-pixel source cells, downsampled to native 32x32 sprites.
STRUCTURE_CROPS = (
    (58, 72, 378, 392),
    (414, 72, 734, 392),
    (794, 72, 1114, 392),
    (1154, 72, 1474, 392),
)

# Foundation, scaffold, scan, sparks, reveal, activation.
CONSTRUCTION_CROPS = (
    (41, 500, 265, 724),
    (293, 500, 517, 724),
    (545, 500, 769, 724),
    (777, 500, 1001, 724),
    (1018, 500, 1242, 724),
    (1267, 500, 1491, 724),
)

TERRITORY_CROPS = (
    (69, 816, 197, 944),
    (228, 816, 356, 944),
    (398, 816, 526, 944),
    (564, 816, 692, 944),
)

FITTING_CROPS = (
    (828, 816, 956, 944),
    (996, 816, 1124, 944),
    (1160, 816, 1288, 944),
    (1314, 816, 1442, 944),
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


def validate_and_save(path: Path, image: Image.Image) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path)
    colors = {pixel[:3] for pixel in image.get_flattened_data() if pixel[3] == 255}
    alpha_values = {pixel[3] for pixel in image.get_flattened_data()}
    if not colors or not {0, 255}.issuperset(alpha_values) or 255 not in alpha_values:
        raise ValueError(f"Invalid extracted sheet: {path}")
    if any(color not in PALETTE for color in colors):
        raise ValueError(f"Off-palette color in {path}")
    print(
        f"wrote {path.relative_to(ROOT)}: {image.width}x{image.height}, "
        f"{len(colors)} palette colors, alpha={sorted(alpha_values)}"
    )


def main() -> None:
    source = Image.open(SOURCE).convert("RGB")
    if source.size != (1536, 1024):
        raise ValueError(f"Unexpected generated source size: {source.size}")

    structures = pack_frames(source, STRUCTURE_CROPS, (32, 32), FOUNDRY_STRUCTURE_PALETTE)
    construction = pack_frames(source, CONSTRUCTION_CROPS, (32, 32), FOUNDRY_CONSTRUCTION_PALETTE)
    territory = pack_frames(source, TERRITORY_CROPS, (16, 16), FOUNDRY_MARKER_PALETTE)
    fittings = pack_frames(source, FITTING_CROPS, (16, 16), FOUNDRY_MARKER_PALETTE)

    for path, image in (
        (STRUCTURE_OUTPUT, structures),
        (CONSTRUCTION_OUTPUT, construction),
        (TERRITORY_OUTPUT, territory),
        (FITTING_OUTPUT, fittings),
    ):
        validate_and_save(path, image)

    preview = Image.new("RGBA", (768, 416), (*COLOR["#101626"], 255))
    preview.alpha_composite(structures.resize((512, 128), Image.Resampling.NEAREST), (16, 16))
    preview.alpha_composite(construction.resize((576, 96), Image.Resampling.NEAREST), (16, 176))
    preview.alpha_composite(territory.resize((256, 64), Image.Resampling.NEAREST), (16, 320))
    preview.alpha_composite(fittings.resize((256, 64), Image.Resampling.NEAREST), (304, 320))
    PREVIEW_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    preview.save(PREVIEW_OUTPUT)


if __name__ == "__main__":
    main()
