"""Extract and clean the coordinated milestone-04 placement-review family.

This is reproducible art-production tooling. It creates only raster assets; it
does not implement placement rules or modify scene data.
"""

from pathlib import Path
from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "work/milestone-04-placement-interface-alpha.png"

MASTER_HEX = [
    "#080b17", "#101626", "#182238", "#223049", "#2f4054", "#3d5060",
    "#536775", "#6c7d82", "#879393", "#a5aaa0", "#c1c0ae", "#ded8bd", "#f2e7c1",
    "#263f35", "#3c5b3e", "#5f7843", "#8c9550",
    "#5a3a2a", "#8b5230", "#bd6b32",
    "#c7c29e", "#e8e1b5", "#fff1ce",
    "#2f7f8c", "#55b6b8", "#8de1d2",
    "#8a2f24", "#c04b2b", "#e76d32",
    "#f19a3e", "#ffd166", "#fff5d6",
]
MASTER = [tuple(bytes.fromhex(value[1:])) for value in MASTER_HEX]

ICON_BOXES = {
    "biomass_generator": (65, 105, 260, 350),
    "iron_extractor": (305, 100, 535, 355),
    "smelter": (575, 100, 765, 355),
    "storage": (790, 130, 1015, 355),
    "conveyor": (1045, 120, 1200, 355),
    "cancel": (1245, 135, 1455, 345),
}

CURSOR_BOXES = [
    (175, 430, 370, 660),
    (470, 435, 675, 660),
    (755, 395, 1050, 685),
    (1125, 430, 1335, 660),
]

FOOTPRINT_BOXES = {
    "building_valid": (65, 705, 275, 950),
    "building_invalid": (305, 705, 525, 950),
    "conveyor_valid": (555, 720, 780, 945),
    "conveyor_invalid": (800, 720, 1025, 945),
    "occupied": (1035, 700, 1250, 950),
    "deposit_required": (1260, 700, 1475, 950),
}


def rgb(value: str) -> tuple[int, int, int]:
    return tuple(bytes.fromhex(value[1:]))


def nearest_master(color: tuple[int, int, int]) -> tuple[int, int, int]:
    return min(MASTER, key=lambda target: sum((color[index] - target[index]) ** 2 for index in range(3)))


def trim(image: Image.Image) -> Image.Image:
    box = image.getchannel("A").point(lambda value: 255 if value >= 144 else 0).getbbox()
    return image.crop(box) if box else image


def hard_palette(image: Image.Image) -> Image.Image:
    result = Image.new("RGBA", image.size, (0, 0, 0, 0))
    pixels = []
    for red, green, blue, alpha in image.get_flattened_data():
        pixels.append((*nearest_master((red, green, blue)), 255) if alpha >= 144 else (0, 0, 0, 0))
    result.putdata(pixels)
    return result


def prepare_generated(box: tuple[int, int, int, int], size: tuple[int, int], pad: int = 1) -> Image.Image:
    source = Image.open(SOURCE).convert("RGBA")
    sprite = trim(source.crop(box))
    available_width = max(1, size[0] - pad * 2)
    available_height = max(1, size[1] - pad * 2)
    scale = min(available_width / sprite.width, available_height / sprite.height)
    resized = sprite.resize(
        (max(1, round(sprite.width * scale)), max(1, round(sprite.height * scale))),
        Image.Resampling.NEAREST,
    )
    resized = hard_palette(resized)
    cell = Image.new("RGBA", size, (0, 0, 0, 0))
    x = (size[0] - resized.width) // 2
    y = size[1] - resized.height - pad
    cell.alpha_composite(resized, (x, y))
    return cell


def save(image: Image.Image, relative_path: str) -> None:
    output = ROOT / relative_path
    output.parent.mkdir(parents=True, exist_ok=True)
    image.save(output, optimize=True)


def create_icons() -> None:
    for name, box in ICON_BOXES.items():
        save(prepare_generated(box, (16, 16), pad=1), f"assets/visual/ui/build-icons/{name}.png")


def slot_frame(index: int) -> Image.Image:
    colors = {
        "background": rgb("#101626"),
        "deep": rgb("#182238"),
        "steel": rgb("#3d5060"),
        "light": rgb("#879393"),
        "cream": rgb("#ded8bd"),
        "cyan": rgb("#55b6b8"),
    }
    image = Image.new("RGBA", (20, 20), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    polygon = [(2, 0), (17, 0), (19, 2), (19, 17), (17, 19), (2, 19), (0, 17), (0, 2)]
    draw.polygon(polygon, fill=(*colors["background"], 255))
    border = [colors["steel"], colors["cream"], colors["cyan"], colors["steel"]][index]
    draw.line([(2, 0), (17, 0), (19, 2), (19, 17), (17, 19), (2, 19), (0, 17), (0, 2), (2, 0)], fill=(*border, 255))
    draw.line([(3, 1), (12, 1)], fill=(*colors["light"], 255))
    draw.point((1, 3), fill=(*colors["light"], 255))
    if index == 1:
        draw.line([(3, 2), (7, 2)], fill=(*colors["cream"], 255))
        draw.line([(2, 3), (2, 7)], fill=(*colors["cream"], 255))
    elif index == 2:
        for x, y in [(2, 2), (3, 2), (2, 3), (16, 2), (17, 2), (17, 3), (2, 16), (2, 17), (3, 17), (16, 17), (17, 17), (17, 16)]:
            draw.point((x, y), fill=(*colors["cyan"], 255))
        draw.point((10, 18), fill=(*colors["cream"], 255))
    elif index == 3:
        draw.line([(4, 5), (14, 15)], fill=(*colors["deep"], 255))
        draw.line([(8, 4), (16, 12)], fill=(*colors["deep"], 255))
        for point in [(0, 8), (0, 9), (19, 10), (19, 11)]:
            draw.point(point, fill=(0, 0, 0, 0))
    return image


def create_slot_sheet() -> None:
    sheet = Image.new("RGBA", (80, 20), (0, 0, 0, 0))
    for index in range(4):
        sheet.alpha_composite(slot_frame(index), (index * 20, 0))
    save(sheet, "assets/visual/ui/build_icon_slots.png")


def create_cursor_sheet() -> None:
    sheet = Image.new("RGBA", (72, 18), (0, 0, 0, 0))
    for index, box in enumerate(CURSOR_BOXES):
        sheet.alpha_composite(prepare_generated(box, (18, 18), pad=0), (index * 18, 0))
    save(sheet, "assets/visual/ui/cursor_placement.png")


def create_footprints() -> None:
    sizes = {
        "building_valid": (32, 32),
        "building_invalid": (32, 32),
        "conveyor_valid": (16, 16),
        "conveyor_invalid": (16, 16),
        "occupied": (32, 32),
        "deposit_required": (32, 32),
    }
    filenames = {
        "building_valid": "footprint_building_valid.png",
        "building_invalid": "footprint_building_invalid.png",
        "conveyor_valid": "footprint_conveyor_valid.png",
        "conveyor_invalid": "footprint_conveyor_invalid.png",
        "occupied": "footprint_occupied.png",
        "deposit_required": "footprint_deposit_required.png",
    }
    for name, box in FOOTPRINT_BOXES.items():
        save(prepare_generated(box, sizes[name], pad=0), f"assets/visual/placement/{filenames[name]}")


def ghost_color(red: int, green: int, blue: int, frame: int) -> tuple[int, int, int]:
    luminance = (red * 3 + green * 5 + blue * 2) // 10
    if luminance < 45:
        return rgb("#080b17")
    if luminance < 95:
        return rgb("#3d5060")
    if luminance < 155:
        return rgb("#879393")
    if frame == 1:
        return rgb("#8de1d2")
    if frame == 2:
        return rgb("#e76d32")
    return rgb("#c1c0ae")


def ghost_frame(source: Image.Image, frame: int) -> Image.Image:
    source = source.convert("RGBA")
    output = Image.new("RGBA", source.size, (0, 0, 0, 0))
    source_pixels = source.load()
    output_pixels = output.load()
    for y in range(source.height):
        for x in range(source.width):
            red, green, blue, alpha = source_pixels[x, y]
            if alpha < 128:
                continue
            luminance = (red * 3 + green * 5 + blue * 2) // 10
            keep_outline = luminance < 50
            # A hard 3-of-4 stipple keeps terrain visible without turning the
            # machine silhouette into visual noise at native resolution.
            keep_stipple = (x + y) % 4 != 3
            if not keep_outline and not keep_stipple:
                continue
            output_pixels[x, y] = (*ghost_color(red, green, blue, frame), 255)
    return output


def create_ghosts() -> None:
    sources = {
        "biomass_generator": ROOT / "assets/visual/buildings/biomass_power_generator.png",
        "iron_extractor": ROOT / "assets/visual/buildings/iron_extractor.png",
        "smelter": ROOT / "assets/visual/buildings/smelter.png",
        "storage": ROOT / "assets/visual/buildings/storage.png",
        "conveyor": ROOT / "assets/visual/logistics/conveyor_sections.png",
    }
    for name, path in sources.items():
        source = Image.open(path).convert("RGBA")
        if name == "conveyor":
            source = source.crop((0, 0, 16, 16))
        sheet = Image.new("RGBA", (source.width * 3, source.height), (0, 0, 0, 0))
        for frame in range(3):
            sheet.alpha_composite(ghost_frame(source, frame), (frame * source.width, 0))
        save(sheet, f"assets/visual/placement/ghost_{name}.png")


def main() -> None:
    if not SOURCE.exists():
        raise FileNotFoundError(f"Missing chroma-key-cleaned source: {SOURCE}")
    create_icons()
    create_slot_sheet()
    create_cursor_sheet()
    create_footprints()
    create_ghosts()
    print("Wrote 6 build icons, 1 slot sheet, 1 placement cursor sheet, 6 footprint overlays, and 5 ghost sheets")


if __name__ == "__main__":
    main()
