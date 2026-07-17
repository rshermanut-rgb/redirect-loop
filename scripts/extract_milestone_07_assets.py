"""Extract and palette-clean the coordinated Milestone 07 machine-state sheet."""

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/visual/generated/milestone-07-machine-state-indicators-source.png"
OUTPUT = ROOT / "assets/visual/ui/status_badges.png"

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
HOUSING = (
    COLOR["#080b17"],
    COLOR["#182238"],
    COLOR["#3d5060"],
    COLOR["#879393"],
    COLOR["#ded8bd"],
)
FRAME_PALETTES = (
    HOUSING + (COLOR["#2f7f8c"], COLOR["#55b6b8"]),
    HOUSING + (COLOR["#55b6b8"], COLOR["#8de1d2"]),
    HOUSING + (COLOR["#55b6b8"], COLOR["#8de1d2"]),
    HOUSING + (COLOR["#536775"],),
    HOUSING + (COLOR["#536775"], COLOR["#c1c0ae"]),
    HOUSING + (COLOR["#e76d32"], COLOR["#f19a3e"]),
    HOUSING + (COLOR["#c04b2b"], COLOR["#e76d32"]),
    HOUSING + (COLOR["#536775"], COLOR["#55b6b8"]),
)

# The generated source is a deliberately regular 4 x 2 concept sheet. Crops are
# kept here so the approved source can be re-extracted exactly.
CROPS = (
    (85, 169, 340, 434),
    (452, 169, 706, 434),
    (821, 169, 1076, 434),
    (1187, 169, 1442, 434),
    (85, 565, 340, 832),
    (452, 565, 706, 832),
    (821, 565, 1076, 832),
    (1187, 565, 1442, 832),
)


def is_chroma(pixel: tuple[int, int, int]) -> bool:
    red, green, blue = pixel
    return red > 170 and blue > 170 and green < 110 and abs(red - blue) < 100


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
    palette: tuple[tuple[int, int, int], ...],
) -> Image.Image:
    sampled = source.crop(crop).resize((10, 10), Image.Resampling.NEAREST)
    frame = Image.new("RGBA", (10, 10), (0, 0, 0, 0))
    for y in range(10):
        for x in range(10):
            pixel = sampled.getpixel((x, y))
            if not is_chroma(pixel):
                frame.putpixel((x, y), (*nearest_palette_color(pixel, palette), 255))
    return frame


def main() -> None:
    source = Image.open(SOURCE).convert("RGB")
    if source.size != (1536, 1024):
        raise ValueError(f"Unexpected generated source size: {source.size}")

    sheet = Image.new("RGBA", (80, 10), (0, 0, 0, 0))
    for index, crop in enumerate(CROPS):
        sheet.alpha_composite(extract_frame(source, crop, FRAME_PALETTES[index]), (index * 10, 0))

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUTPUT)
    opaque_colors = {
        pixel[:3]
        for pixel in sheet.get_flattened_data()
        if pixel[3] == 255
    }
    print(
        f"wrote {OUTPUT.relative_to(ROOT)}: {sheet.width}x{sheet.height}, "
        f"8 frames, {len(opaque_colors)} palette colors, binary alpha"
    )


if __name__ == "__main__":
    main()
