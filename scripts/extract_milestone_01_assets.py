"""Crop and normalize the approved milestone-01 generated sheets.

This is art-production tooling, not gameplay code. Coordinates intentionally
belong to the saved source sheets and make the cleanup reproducible.
"""

from pathlib import Path
from collections import Counter
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
WORLD = Image.open(ROOT / "assets/visual/generated/milestone-01-world-and-buildings.png").convert("RGBA")
UI = Image.open(ROOT / "assets/visual/generated/milestone-01-interface-and-icons.png").convert("RGBA")
MASTER_PALETTE = [
    "#080b17", "#101626", "#182238", "#223049", "#2f4054", "#3d5060",
    "#536775", "#6c7d82", "#879393", "#a5aaa0", "#c1c0ae", "#ded8bd", "#f2e7c1",
    "#263f35", "#3c5b3e", "#5f7843", "#8c9550",
    "#5a3a2a", "#8b5230", "#bd6b32",
    "#c7c29e", "#e8e1b5", "#fff1ce",
    "#2f7f8c", "#55b6b8", "#8de1d2",
    "#8a2f24", "#c04b2b", "#e76d32",
    "#f19a3e", "#ffd166", "#fff5d6",
]
MASTER_RGB = [tuple(bytes.fromhex(color[1:])) for color in MASTER_PALETTE]


def trim(image: Image.Image) -> Image.Image:
    alpha = image.getchannel("A")
    box = alpha.getbbox()
    return image.crop(box) if box else image


def rgb(hex_color: str) -> tuple[int, int, int]:
    return tuple(bytes.fromhex(hex_color[1:]))


def apply_master_palette(
    image: Image.Image,
    max_colors: int | None = None,
    required_colors: tuple[str, ...] = (),
) -> Image.Image:
    mapped = []
    for red, green, blue, alpha in image.get_flattened_data():
        if alpha < 128:
            mapped.append((0, 0, 0, 0))
            continue
        nearest = min(MASTER_RGB, key=lambda color: (red - color[0]) ** 2 + (green - color[1]) ** 2 + (blue - color[2]) ** 2)
        mapped.append((*nearest, 255))

    if max_colors:
        counts = Counter(pixel[:3] for pixel in mapped if pixel[3])
        required = [rgb(color) for color in required_colors if rgb(color) in counts]
        common = [color for color, _ in counts.most_common() if color not in required]
        selected = required + common[:max(1, max_colors - len(required))]
        mapped = [
            (*min(selected, key=lambda color: sum((pixel[index] - color[index]) ** 2 for index in range(3))), 255)
            if pixel[3] else pixel
            for pixel in mapped
        ]

    result = Image.new("RGBA", image.size)
    result.putdata(mapped)
    return result


def prepare_sprite(
    source: Image.Image,
    box: tuple[int, int, int, int],
    size: tuple[int, int],
    pad: int = 0,
    max_colors: int | None = None,
    required_colors: tuple[str, ...] = (),
) -> Image.Image:
    sprite = trim(source.crop(box))
    available = (max(1, size[0] - pad * 2), max(1, size[1] - pad * 2))
    scale = min(available[0] / sprite.width, available[1] / sprite.height)
    resized = sprite.resize((max(1, round(sprite.width * scale)), max(1, round(sprite.height * scale))), Image.Resampling.NEAREST)
    canvas = Image.new("RGBA", size, (0, 0, 0, 0))
    x = (size[0] - resized.width) // 2
    y = size[1] - resized.height - pad
    canvas.alpha_composite(resized, (x, y))
    return apply_master_palette(canvas, max_colors=max_colors, required_colors=required_colors)


def prepare_tile(
    source: Image.Image,
    box: tuple[int, int, int, int],
    size: tuple[int, int],
    max_colors: int,
    background: str,
) -> Image.Image:
    """Normalize a generated terrain tile without retaining its presentation border."""
    tile = trim(source.crop(box))
    inset = max(1, round(min(tile.size) * 0.07))
    tile = tile.crop((inset, inset, tile.width - inset, tile.height - inset))
    tile = tile.resize(size, Image.Resampling.NEAREST)
    tile = apply_master_palette(tile, max_colors=max_colors)
    opaque = Image.new("RGBA", size, (*rgb(background), 255))
    opaque.alpha_composite(tile)
    return opaque


def save(image: Image.Image, output: str) -> None:
    path = ROOT / output
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, optimize=True)


def extract(
    source: Image.Image,
    box: tuple[int, int, int, int],
    size: tuple[int, int],
    output: str,
    pad: int = 0,
    max_colors: int | None = None,
    required_colors: tuple[str, ...] = (),
    background: str | None = None,
) -> None:
    sprite = prepare_sprite(source, box, size, pad, max_colors, required_colors)
    if background:
        opaque = Image.new("RGBA", size, (*rgb(background), 255))
        opaque.alpha_composite(sprite)
        sprite = opaque
    save(sprite, output)


def extract_sheet(
    source: Image.Image,
    boxes: list[tuple[int, int, int, int]],
    cell_size: tuple[int, int],
    output: str,
    max_colors: int | None = None,
    background: str | None = None,
) -> None:
    fill = (*rgb(background), 255) if background else (0, 0, 0, 0)
    sheet = Image.new("RGBA", (cell_size[0] * len(boxes), cell_size[1]), fill)
    for index, box in enumerate(boxes):
        sheet.alpha_composite(prepare_sprite(source, box, cell_size, max_colors=max_colors), (index * cell_size[0], 0))
    save(sheet, output)


def extract_tile_sheet(
    source: Image.Image,
    boxes: list[tuple[int, int, int, int]],
    cell_size: tuple[int, int],
    output: str,
    max_colors: int,
    background: str,
) -> None:
    sheet = Image.new("RGBA", (cell_size[0] * len(boxes), cell_size[1]), (*rgb(background), 255))
    for index, box in enumerate(boxes):
        sheet.alpha_composite(prepare_tile(source, box, cell_size, max_colors, background), (index * cell_size[0], 0))
    save(sheet, output)


def create_compact_interface() -> None:
    outer = prepare_sprite(UI, (45, 35, 650, 395), (480, 270), max_colors=12)
    compact = Image.new("RGBA", (480, 270), (0, 0, 0, 0))
    screen_tile = outer.crop((120, 100, 136, 116))
    for y in range(0, 270, 16):
        for x in range(0, 480, 16):
            compact.alpha_composite(screen_tile, (x, y))
    compact.alpha_composite(outer.crop((60, 34, 420, 50)).resize((448, 16), Image.Resampling.NEAREST), (16, 0))
    compact.alpha_composite(outer.crop((60, 246, 420, 262)).resize((448, 16), Image.Resampling.NEAREST), (16, 254))
    compact.alpha_composite(outer.crop((48, 50, 64, 250)).resize((16, 238), Image.Resampling.NEAREST), (0, 16))
    compact.alpha_composite(outer.crop((416, 50, 432, 250)).resize((16, 238), Image.Resampling.NEAREST), (464, 16))
    compact.alpha_composite(outer.crop((48, 34, 64, 50)), (0, 0))
    compact.alpha_composite(outer.crop((416, 34, 432, 50)), (464, 0))
    compact.alpha_composite(outer.crop((48, 246, 64, 262)), (0, 254))
    compact.alpha_composite(outer.crop((416, 246, 432, 262)), (464, 254))
    save(apply_master_palette(compact, max_colors=12), "assets/visual/ui/interface_frame.png")
    separator = outer.crop((60, 44, 420, 52)).resize((448, 8), Image.Resampling.NEAREST)
    save(apply_master_palette(separator, max_colors=8), "assets/visual/ui/hud_separator.png")


def main() -> None:
    # Terrain and roads
    extract_tile_sheet(WORLD, [(55, 45, 190, 165), (210, 45, 370, 165)], (16, 16), "assets/visual/terrain/water_tiles.png", max_colors=6, background="#101626")
    extract(WORLD, (385, 45, 645, 165), (32, 16), "assets/visual/terrain/coast_autotiles.png")
    extract_tile_sheet(
        WORLD,
        [(675, 45, 795, 165), (815, 45, 945, 165), (955, 45, 1085, 165), (1095, 45, 1235, 165)],
        (16, 16),
        "assets/visual/terrain/ground_tiles.png",
        max_colors=7,
        background="#263f35",
    )
    extract(WORLD, (965, 45, 1085, 165), (16, 16), "assets/visual/terrain/rock_tiles.png", background="#2f4054")
    extract(WORLD, (55, 190, 690, 295), (64, 16), "assets/visual/roads/road_autotiles.png")
    extract(WORLD, (735, 185, 1415, 325), (96, 24), "assets/visual/terrain/trees.png")
    extract(WORLD, (50, 325, 580, 390), (96, 16), "assets/visual/terrain/environment_details.png")
    extract(WORLD, (305, 320, 395, 390), (16, 16), "assets/visual/terrain/iron_deposit.png")

    # Player production family
    player_accents = ("#2f7f8c", "#55b6b8")
    extract(WORLD, (60, 395, 365, 680), (48, 48), "assets/visual/buildings/player_headquarters.png", max_colors=12, required_colors=player_accents)
    extract(WORLD, (395, 410, 630, 665), (32, 32), "assets/visual/buildings/iron_extractor.png", max_colors=10, required_colors=player_accents)
    extract(WORLD, (660, 395, 910, 665), (32, 32), "assets/visual/buildings/biomass_power_generator.png", max_colors=10, required_colors=player_accents)
    extract(WORLD, (935, 395, 1190, 665), (32, 32), "assets/visual/buildings/smelter.png", max_colors=10, required_colors=("#55b6b8", "#e76d32"))
    extract(WORLD, (1210, 410, 1435, 660), (32, 32), "assets/visual/buildings/storage.png", max_colors=10, required_colors=player_accents)
    extract(WORLD, (40, 770, 650, 980), (80, 16), "assets/visual/logistics/conveyor_sections.png")

    # Faction family
    compact_accents = ("#8a2f24", "#e76d32", "#f19a3e")
    institute_accents = ("#2f7f8c", "#55b6b8", "#8de1d2")
    extract(WORLD, (670, 700, 955, 995), (48, 48), "assets/visual/factions/compact_headquarters.png", max_colors=12, required_colors=compact_accents)
    extract(WORLD, (960, 700, 1245, 995), (32, 32), "assets/visual/factions/compact_foundry.png", max_colors=10, required_colors=compact_accents)
    extract(WORLD, (1320, 690, 1495, 990), (32, 48), "assets/visual/factions/research_sensor.png", max_colors=12, required_colors=institute_accents)

    # Interface family and icons
    create_compact_interface()
    icon_boxes = {
        "construction_materials": (130, 515, 325, 650),
        "power": (365, 505, 540, 655),
        "iron_ore": (600, 500, 760, 655),
        "iron_plate": (835, 505, 1025, 655),
        "sensor_components": (1120, 495, 1300, 655),
    }
    for name, box in icon_boxes.items():
        extract(UI, box, (12, 12), f"assets/visual/resources/{name}.png")
    extract(UI, (130, 675, 1100, 850), (36, 12), "assets/visual/ui/faction_markers.png")
    extract(UI, (1200, 675, 1430, 850), (12, 12), "assets/visual/ui/asteroid_warning.png")


if __name__ == "__main__":
    main()
