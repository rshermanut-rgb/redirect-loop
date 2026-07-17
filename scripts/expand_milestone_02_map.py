"""Expand the accepted milestone-01 scene into the fixed 40 x 24 test map."""

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCENE_PATH = ROOT / "data/demo-scene.json"
OFFSET = 6
MAP_COLUMNS = 40
MAP_ROWS = 24


def shifted(items: list[list[int]]) -> list[list[int]]:
    return [[column + OFFSET, row + OFFSET, variant] for column, row, variant in items]


def main() -> None:
    scene = json.loads(SCENE_PATH.read_text(encoding="utf-8"))
    if scene.get("map") == {"columns": MAP_COLUMNS, "rows": MAP_ROWS}:
        print("Milestone-02 authored map is already expanded.")
        return

    original_rows = scene["islandRows"]
    if len(original_rows) != 12 or any(len(row) != 28 for row in original_rows):
        raise ValueError("Expected the accepted 28 x 12 milestone-01 composition")

    grid = [["~"] * MAP_COLUMNS for _ in range(MAP_ROWS)]
    for row, line in enumerate(original_rows):
        for column, terrain in enumerate(line):
            grid[row + OFFSET][column + OFFSET] = terrain

    # Outlying authored islands are separated from the accepted central island
    # by one water tile, preserving the original shoreline and composition.
    island_spans = {
        1: [(2, 4), (13, 24), (36, 37)],
        2: [(1, 4), (11, 26), (35, 38)],
        3: [(1, 4), (10, 27), (35, 38)],
        4: [(2, 4), (12, 25), (36, 37)],
        7: [(2, 4), (35, 37)],
        8: [(1, 4), (35, 38)],
        9: [(1, 4), (35, 38)],
        10: [(1, 4), (35, 38)],
        11: [(1, 4), (35, 38)],
        12: [(1, 4), (35, 38)],
        13: [(1, 4), (35, 38)],
        14: [(1, 4), (35, 38)],
        15: [(1, 4), (35, 38)],
        16: [(1, 4), (35, 38)],
        19: [(2, 4), (12, 25), (36, 37)],
        20: [(1, 4), (10, 27), (35, 38)],
        21: [(1, 4), (11, 26), (35, 38)],
        22: [(2, 4), (13, 24), (36, 37)],
    }
    for row, spans in island_spans.items():
        for start, end in spans:
            for column in range(start, end + 1):
                grid[row][column] = "g"

    roads = shifted(scene["roads"])
    roads.extend([[column, 3, 0] for column in range(13, 25)])
    roads.extend([[column, 20, 0] for column in range(13, 25)])
    roads.extend([[3, row, 2] for row in range(9, 15)])
    roads.extend([[36, row, 2] for row in range(9, 15)])

    building_names = {
        "playerHeadquarters": "Player Headquarters",
        "biomassGenerator": "Biomass Generator",
        "ironExtractor": "Iron Extractor",
        "smelter": "Smelter",
        "storage": "Storage",
        "researchSensor": "Meridian Sensor",
        "compactHeadquarters": "Foundry Headquarters",
        "compactFoundry": "Compact Foundry",
    }
    footprint_specs = {
        "playerHeadquarters": (-1, 3, 3),
        "compactHeadquarters": (-1, 3, 3),
        "researchSensor": (0, 2, 2),
    }
    buildings = []
    for building in scene["buildings"]:
        expanded = dict(building)
        expanded["x"] += OFFSET
        expanded["y"] += OFFSET
        expanded["name"] = building_names[building["asset"]]
        offset_y, width, height = footprint_specs.get(building["asset"], (0, 2, 2))
        expanded["footprint"] = {
            "offsetX": 0,
            "offsetY": offset_y,
            "width": width,
            "height": height,
        }
        buildings.append(expanded)

    expanded_scene = {
        "internalResolution": [480, 270],
        "viewport": scene["viewport"],
        "map": {"columns": MAP_COLUMNS, "rows": MAP_ROWS},
        "initialCamera": {"x": 96, "y": 96},
        "cameraSpeed": 96,
        "terrainSeedOffset": {"x": -OFFSET, "y": -OFFSET},
        "islandRows": ["".join(row) for row in grid],
        "roads": roads,
        "conveyors": shifted(scene["conveyors"]),
        "ironDeposits": [
            {"x": 16, "y": 14, "name": "Iron Deposit"},
            {"x": 18, "y": 2, "name": "Iron Deposit"},
            {"x": 2, "y": 12, "name": "Iron Deposit"},
            {"x": 37, "y": 12, "name": "Iron Deposit"},
            {"x": 21, "y": 21, "name": "Iron Deposit"},
        ],
        "trees": shifted(scene["trees"]) + [
            [2, 2, 0], [12, 2, 1], [26, 3, 2], [37, 2, 3],
            [2, 8, 4], [3, 15, 5], [37, 8, 1], [36, 15, 2],
            [2, 21, 3], [12, 21, 4], [26, 21, 5], [37, 21, 0],
        ],
        "details": shifted(scene["details"]) + [
            [4, 3, 0], [15, 2, 1], [23, 4, 2], [35, 3, 3],
            [2, 11, 4], [38, 13, 5], [4, 20, 0], [18, 22, 1], [36, 20, 2],
        ],
        "buildings": buildings,
        "resources": scene["resources"],
        "clock": scene["clock"],
        "loop": scene["loop"],
    }

    SCENE_PATH.write_text(json.dumps(expanded_scene, indent=2) + "\n", encoding="utf-8")
    print("Expanded data/demo-scene.json to the fixed 40 x 24 authored map.")


if __name__ == "__main__":
    main()
