"""Deterministically render the milestone-01 scene for visual review.

The browser Canvas uses the same assets, coordinates, and scene data. This
offline renderer exists only because the in-app browser blocked the local URL.
"""

import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
ASSET_PATHS = {
    "frame": "assets/visual/ui/interface_frame.png",
    "water": "assets/visual/terrain/water_tiles.png",
    "coast": "assets/visual/terrain/coast_autotiles.png",
    "ground": "assets/visual/terrain/ground_tiles.png",
    "road": "assets/visual/roads/road_autotiles.png",
    "trees": "assets/visual/terrain/trees.png",
    "details": "assets/visual/terrain/environment_details.png",
    "ironDeposit": "assets/visual/terrain/iron_deposit.png",
    "conveyor": "assets/visual/logistics/conveyor_sections.png",
    "playerHeadquarters": "assets/visual/buildings/player_headquarters.png",
    "biomassGenerator": "assets/visual/buildings/biomass_power_generator.png",
    "ironExtractor": "assets/visual/buildings/iron_extractor.png",
    "smelter": "assets/visual/buildings/smelter.png",
    "storage": "assets/visual/buildings/storage.png",
    "compactHeadquarters": "assets/visual/factions/compact_headquarters.png",
    "compactFoundry": "assets/visual/factions/compact_foundry.png",
    "researchSensor": "assets/visual/factions/research_sensor.png",
    "factionMarkers": "assets/visual/ui/faction_markers.png",
    "warning": "assets/visual/ui/asteroid_warning.png",
    "construction": "assets/visual/resources/construction_materials.png",
    "power": "assets/visual/resources/power.png",
    "ore": "assets/visual/resources/iron_ore.png",
    "plate": "assets/visual/resources/iron_plate.png",
    "sensor": "assets/visual/resources/sensor_components.png",
}


def paste(canvas, image, position):
    canvas.alpha_composite(image, position)


def sheet_piece(image, index, width):
    return image.crop((index * width, 0, (index + 1) * width, image.height))


def main():
    scene = json.loads((ROOT / "data/demo-scene.json").read_text(encoding="utf-8"))
    assets = {name: Image.open(ROOT / path).convert("RGBA") for name, path in ASSET_PATHS.items()}
    canvas = Image.new("RGBA", (480, 270), (8, 11, 23, 255))
    paste(canvas, assets["frame"], (0, 0))
    ox, oy = scene["viewport"]["x"], scene["viewport"]["y"]

    def ground(column, row):
        return 0 <= row < len(scene["islandRows"]) and 0 <= column < len(scene["islandRows"][row]) and scene["islandRows"][row][column] == "g"

    for row in range(scene["viewport"]["rows"]):
        for column in range(scene["viewport"]["columns"]):
            paste(canvas, assets["ground" if ground(column, row) else "water"], (ox + column * 16, oy + row * 16))

    for row in range(scene["viewport"]["rows"]):
        for column in range(scene["viewport"]["columns"]):
            if not ground(column, row):
                continue
            exposed = [not ground(column, row - 1), not ground(column + 1, row), not ground(column, row + 1), not ground(column - 1, row)]
            if any(exposed):
                edge = exposed.index(True)
                coast = assets["coast"].crop((0, 0, 16, 16)).rotate(-edge * 90, resample=Image.Resampling.NEAREST)
                paste(canvas, coast, (ox + column * 16, oy + row * 16))

    for column, row, variant in scene["roads"]:
        paste(canvas, sheet_piece(assets["road"], variant, 16), (ox + column * 16, oy + row * 16))
    for column, row, variant in scene["conveyors"]:
        paste(canvas, sheet_piece(assets["conveyor"], variant, 16), (ox + column * 16, oy + row * 16))
    paste(canvas, assets["ironDeposit"], (ox + 8 * 16, oy + 6 * 16))
    for column, row, variant in scene["details"]:
        paste(canvas, sheet_piece(assets["details"], variant, 16), (ox + column * 16, oy + row * 16))
    for column, row, variant in scene["trees"]:
        paste(canvas, sheet_piece(assets["trees"], variant, 16), (ox + column * 16, oy + row * 16 - 8))

    try:
        font = ImageFont.truetype("C:/Windows/Fonts/lucon.ttf", 8)
    except OSError:
        font = ImageFont.load_default()
    draw = ImageDraw.Draw(canvas)

    def label(value, x, y, color, anchor="mm"):
        draw.text((x + 1, y + 1), value, font=font, fill="#080b17", anchor=anchor)
        draw.text((x, y), value, font=font, fill=color, anchor=anchor)

    for building in scene["buildings"]:
        image = assets[building["asset"]]
        x = ox + building["x"] * 16
        y = oy + building["y"] * 16 - max(0, image.height - 32)
        paste(canvas, image, (x, y))
        if "label" in building:
            marker_index = {"PLAYER": 0, "FOUNDRY": 1, "MERIDIAN": 2}[building["label"]]
            paste(canvas, sheet_piece(assets["factionMarkers"], marker_index, 12), (x + 18, y - 9))
            color = ["#9bc5c8", "#e76d32", "#6bd6d6"][marker_index]
            label(building["label"], x + 24, y - 12, color)

    separator = assets["frame"].crop((60, 44, 420, 52)).resize((352, 6), Image.Resampling.NEAREST)
    paste(canvas, separator, (64, 210))
    for index, resource in enumerate(scene["resources"]):
        x = 70 + index * 61
        paste(canvas, assets[resource["icon"]], (x, 226))
        label(resource["value"], x + 15, 228, "#6bd6d6" if index == 4 else "#e8e1b5", anchor="lm")
    paste(canvas, assets["warning"], (365, 224))
    label("TRACE", 380, 228, "#e76d32", anchor="lm")
    label(scene["loop"], 410, 219, "#8da5a8", anchor="rm")
    label(scene["clock"], 410, 235, "#e8e1b5", anchor="rm")

    output = ROOT / "screenshots/milestone-01-visual-foundation.png"
    output.parent.mkdir(parents=True, exist_ok=True)
    canvas.resize((960, 540), Image.Resampling.NEAREST).convert("RGB").save(output, optimize=True)
    print(output)


if __name__ == "__main__":
    main()

