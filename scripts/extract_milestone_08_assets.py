"""Extract and palette-clean the coordinated Milestone 08 logistics family."""

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/visual/generated/milestone-08-directional-conveyors-and-items-source.png"
BELT_OUTPUT = ROOT / "assets/visual/logistics/conveyor_directional.png"
ITEM_OUTPUT = ROOT / "assets/visual/logistics/conveyor_items.png"
PORT_OUTPUT = ROOT / "assets/visual/logistics/machine_ports.png"
GHOST_OUTPUT = ROOT / "assets/visual/placement/ghost_conveyor_directional.png"
PREVIEW_OUTPUT = ROOT / "work/milestone-08-logistics-asset-review.png"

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
BELT_PALETTE = tuple(
    COLOR[value]
    for value in (
        "#080b17", "#101626", "#182238", "#223049", "#3d5060", "#536775",
        "#6c7d82", "#ded8bd", "#f2e7c1", "#2f7f8c", "#55b6b8",
    )
)
ORE_PALETTE = tuple(
    COLOR[value]
    for value in ("#080b17", "#182238", "#263f35", "#3c5b3e", "#5f7843", "#8c9550", "#c7c29e")
)
PLATE_PALETTE = tuple(
    COLOR[value]
    for value in ("#080b17", "#182238", "#3d5060", "#6c7d82", "#a5aaa0", "#ded8bd", "#f2e7c1")
)
INPUT_PALETTE = tuple(
    COLOR[value]
    for value in ("#080b17", "#182238", "#3d5060", "#6c7d82", "#2f7f8c", "#55b6b8", "#8de1d2")
)
OUTPUT_PALETTE = tuple(
    COLOR[value]
    for value in ("#080b17", "#182238", "#3d5060", "#6c7d82", "#bd6b32", "#f19a3e", "#ffd166")
)

# Direction-major order: NORTH, EAST, SOUTH, WEST; four motion phases each.
BELT_CROPS = (
    (150, 67, 357, 283), (405, 67, 612, 283), (660, 67, 867, 283), (910, 67, 1117, 283),
    (145, 321, 370, 515), (395, 321, 625, 515), (645, 321, 875, 515), (895, 321, 1125, 515),
    (145, 548, 370, 762), (400, 548, 625, 762), (645, 548, 870, 762), (900, 548, 1125, 762),
    (140, 780, 365, 975), (395, 780, 620, 975), (645, 780, 870, 975), (895, 780, 1120, 975),
)
ITEM_CROPS = ((260, 1025, 385, 1175), (455, 1025, 600, 1175))
PORT_CROPS = ((675, 1025, 810, 1175), (870, 1025, 1010, 1175))


def is_chroma(pixel: tuple[int, int, int]) -> bool:
    red, green, blue = pixel
    return red > 180 and blue > 180 and green < 90 and abs(red - blue) < 85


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


def recolor_ghost(frame: Image.Image, state: str) -> Image.Image:
    result = Image.new("RGBA", frame.size, (0, 0, 0, 0))
    highlight = {
        "neutral": COLOR["#6c7d82"],
        "valid": COLOR["#55b6b8"],
        "invalid": COLOR["#e76d32"],
    }[state]
    light = {
        "neutral": COLOR["#ded8bd"],
        "valid": COLOR["#8de1d2"],
        "invalid": COLOR["#ffd166"],
    }[state]
    for y in range(frame.height):
        for x in range(frame.width):
            red, green, blue, alpha = frame.getpixel((x, y))
            if alpha == 0 or (x + y * 2) % 4 == 0:
                continue
            value = red + green + blue
            color = light if value > 420 else highlight if value > 230 else COLOR["#182238"]
            result.putpixel((x, y), (*color, 255))
    return result


def normalize_belt_frames(raw_frames: list[Image.Image]) -> list[Image.Image]:
    """Keep each direction's approved housing fixed; animate only its center tread."""
    frames: list[Image.Image] = []
    for direction_index in range(4):
        base = raw_frames[direction_index * 4].copy()
        if direction_index in (0, 2):
            lane = (5, 2, 11, 14)
        else:
            lane = (2, 5, 14, 11)
        for phase in range(4):
            frame = base.copy()
            candidate = raw_frames[direction_index * 4 + phase]
            for y in range(lane[1], lane[3]):
                for x in range(lane[0], lane[2]):
                    pixel = candidate.getpixel((x, y))
                    if pixel[3] == 255:
                        frame.putpixel((x, y), pixel)
            frames.append(frame)
    return frames


def save_family(source: Image.Image) -> None:
    belts = Image.new("RGBA", (256, 16), (0, 0, 0, 0))
    raw_frames = [extract_frame(source, crop, (16, 16), BELT_PALETTE) for crop in BELT_CROPS]
    belt_frames = normalize_belt_frames(raw_frames)
    for index, frame in enumerate(belt_frames):
        belts.alpha_composite(frame, (index * 16, 0))

    items = Image.new("RGBA", (12, 6), (0, 0, 0, 0))
    items.alpha_composite(extract_frame(source, ITEM_CROPS[0], (6, 6), ORE_PALETTE), (0, 0))
    items.alpha_composite(extract_frame(source, ITEM_CROPS[1], (6, 6), PLATE_PALETTE), (6, 0))

    ports = Image.new("RGBA", (16, 8), (0, 0, 0, 0))
    ports.alpha_composite(extract_frame(source, PORT_CROPS[0], (8, 8), INPUT_PALETTE), (0, 0))
    ports.alpha_composite(extract_frame(source, PORT_CROPS[1], (8, 8), OUTPUT_PALETTE), (8, 0))

    ghosts = Image.new("RGBA", (192, 16), (0, 0, 0, 0))
    for direction_index in range(4):
        frame = belt_frames[direction_index * 4]
        for state_index, state in enumerate(("neutral", "valid", "invalid")):
            destination = (direction_index * 3 + state_index) * 16
            ghosts.alpha_composite(recolor_ghost(frame, state), (destination, 0))

    for path, image in (
        (BELT_OUTPUT, belts),
        (ITEM_OUTPUT, items),
        (PORT_OUTPUT, ports),
        (GHOST_OUTPUT, ghosts),
    ):
        path.parent.mkdir(parents=True, exist_ok=True)
        image.save(path)
        colors = {pixel[:3] for pixel in image.get_flattened_data() if pixel[3] == 255}
        alpha_values = {pixel[3] for pixel in image.get_flattened_data()}
        print(
            f"wrote {path.relative_to(ROOT)}: {image.width}x{image.height}, "
            f"{len(colors)} palette colors, alpha={sorted(alpha_values)}"
        )

    preview = Image.new("RGBA", (1024, 320), (*COLOR["#101626"], 255))
    preview.alpha_composite(belts.resize((1024, 64), Image.Resampling.NEAREST), (0, 16))
    preview.alpha_composite(ghosts.resize((768, 64), Image.Resampling.NEAREST), (0, 104))
    preview.alpha_composite(items.resize((192, 96), Image.Resampling.NEAREST), (16, 200))
    preview.alpha_composite(ports.resize((192, 96), Image.Resampling.NEAREST), (256, 200))
    PREVIEW_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    preview.save(PREVIEW_OUTPUT)


def main() -> None:
    source = Image.open(SOURCE).convert("RGB")
    if source.size != (1254, 1254):
        raise ValueError(f"Unexpected generated source size: {source.size}")
    save_family(source)


if __name__ == "__main__":
    main()
