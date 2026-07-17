"""Automated acceptance checks for final extracted prototype PNG assets."""

import json
from pathlib import Path
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
VISUAL_ROOT = ROOT / "assets" / "visual"
OPAQUE_ASSETS = {
    "effects/destroyed_world.png",
    "terrain/ground_tiles.png",
    "terrain/water_tiles.png",
    "terrain/rock_tiles.png",
    "ui/ending_signal_lost.png",
    "ui/hud_separator.png",
    "ui/interface_frame.png",
}
EXPECTED_DIMENSIONS = {
    "asteroid/asteroid_entry.png": (768, 96),
    "asteroid/impact_sequence.png": (1120, 160),
    "buildings/player_headquarters.png": (48, 48),
    "buildings/iron_extractor.png": (32, 32),
    "buildings/biomass_power_generator.png": (32, 32),
    "buildings/smelter.png": (32, 32),
    "buildings/storage.png": (32, 32),
    "buildings/trade_station.png": (160, 32),
    "factions/compact_headquarters.png": (48, 48),
    "factions/compact_foundry.png": (32, 32),
    "factions/foundry_structures.png": (128, 32),
    "factions/foundry_territory.png": (64, 16),
    "factions/foundry_conveyor_fittings.png": (64, 16),
    "factions/research_sensor.png": (32, 48),
    "factions/research_sensor_sweep.png": (192, 48),
    "factions/institute_scientist.png": (128, 32),
    "effects/foundry_construction.png": (192, 32),
    "effects/final_debris.png": (288, 40),
    "effects/destroyed_world.png": (448, 192),
    "terrain/ground_tiles.png": (64, 16),
    "terrain/water_tiles.png": (32, 16),
    "ui/interface_frame.png": (480, 270),
    "ui/hud_separator.png": (448, 8),
    "ui/cursor_tile.png": (72, 18),
    "ui/cursor_placement.png": (72, 18),
    "ui/build_icon_slots.png": (80, 20),
    "ui/status_badges.png": (80, 10),
    "ui/research_telemetry.png": (36, 12),
    "ui/ending_signal_lost.png": (480, 270),
    "ui/build-icons/biomass_generator.png": (16, 16),
    "ui/build-icons/iron_extractor.png": (16, 16),
    "ui/build-icons/smelter.png": (16, 16),
    "ui/build-icons/storage.png": (16, 16),
    "ui/build-icons/conveyor.png": (16, 16),
    "ui/build-icons/trade_station.png": (16, 16),
    "ui/build-icons/cancel.png": (16, 16),
    "placement/footprint_building_valid.png": (32, 32),
    "placement/footprint_building_invalid.png": (32, 32),
    "placement/footprint_conveyor_valid.png": (16, 16),
    "placement/footprint_conveyor_invalid.png": (16, 16),
    "placement/footprint_occupied.png": (32, 32),
    "placement/footprint_deposit_required.png": (32, 32),
    "placement/ghost_biomass_generator.png": (96, 32),
    "placement/ghost_iron_extractor.png": (96, 32),
    "placement/ghost_smelter.png": (96, 32),
    "placement/ghost_storage.png": (96, 32),
    "placement/ghost_trade_station.png": (96, 32),
    "placement/ghost_conveyor.png": (48, 16),
    "placement/ghost_conveyor_directional.png": (192, 16),
    "logistics/conveyor_directional.png": (256, 16),
    "logistics/conveyor_items.png": (12, 6),
    "logistics/machine_ports.png": (16, 8),
    "logistics/trade_packet.png": (32, 8),
    "resources/standing.png": (12, 12),
    "ui/pixel_font.png": (128, 60),
}

MASTER_PALETTE = {
    tuple(bytes.fromhex(value[1:])) for value in [
        "#080b17", "#101626", "#182238", "#223049", "#2f4054", "#3d5060",
        "#536775", "#6c7d82", "#879393", "#a5aaa0", "#c1c0ae", "#ded8bd", "#f2e7c1",
        "#263f35", "#3c5b3e", "#5f7843", "#8c9550", "#5a3a2a", "#8b5230", "#bd6b32",
        "#c7c29e", "#e8e1b5", "#fff1ce", "#2f7f8c", "#55b6b8", "#8de1d2",
        "#8a2f24", "#c04b2b", "#e76d32", "#f19a3e", "#ffd166", "#fff5d6",
    ]
}


def is_magenta(red: int, green: int, blue: int) -> bool:
    return red >= 180 and blue >= 180 and green <= 100 and abs(red - blue) <= 90


def main() -> None:
    results = []
    errors = []
    for path in sorted(VISUAL_ROOT.rglob("*.png")):
        relative = path.relative_to(VISUAL_ROOT).as_posix()
        if relative.startswith("generated/"):
            continue
        image = Image.open(path).convert("RGBA")
        pixels = list(image.get_flattened_data())
        magenta = sum(is_magenta(red, green, blue) for red, green, blue, _ in pixels)
        transparent = sum(alpha == 0 for _, _, _, alpha in pixels)
        partial = sum(alpha not in (0, 255) for _, _, _, alpha in pixels)
        colors = len({(red, green, blue) for red, green, blue, alpha in pixels if alpha})
        off_palette = {
            (red, green, blue) for red, green, blue, alpha in pixels
            if alpha and (red, green, blue) not in MASTER_PALETTE
        }
        expected = EXPECTED_DIMENSIONS.get(relative)
        if magenta:
            errors.append(f"{relative}: {magenta} magenta pixels remain")
        if partial:
            errors.append(f"{relative}: {partial} partially transparent pixels remain")
        if relative in OPAQUE_ASSETS and transparent:
            errors.append(f"{relative}: expected opaque tile/frame but found {transparent} transparent pixels")
        if relative not in OPAQUE_ASSETS and not transparent:
            errors.append(f"{relative}: expected a genuinely transparent background")
        if expected and image.size != expected:
            errors.append(f"{relative}: expected {expected}, found {image.size}")
        if off_palette:
            errors.append(f"{relative}: {len(off_palette)} colors fall outside the 32-color master palette")
        results.append({
            "asset": relative,
            "size": image.size,
            "opaqueColors": colors,
            "transparentPixels": transparent,
            "partialAlphaPixels": partial,
            "magentaPixels": magenta,
            "offPaletteColors": len(off_palette),
        })

    icon_sizes = {
        tuple(result["size"]) for result in results
        if result["asset"].startswith("ui/build-icons/")
    }
    if icon_sizes != {(16, 16)}:
        errors.append(f"build icons do not share one 16x16 size: {sorted(icon_sizes)}")

    for result in results:
        if result["asset"].startswith("placement/footprint_"):
            width, height = result["size"]
            if width % 16 or height % 16:
                errors.append(f"{result['asset']}: footprint dimensions are not aligned to the 16px grid")

    frame_contracts = (
        ("logistics/conveyor_directional.png", (16, 16), 16, True),
        ("logistics/conveyor_items.png", (6, 6), 2, False),
        ("logistics/machine_ports.png", (8, 8), 2, False),
        ("placement/ghost_conveyor_directional.png", (16, 16), 12, False),
        ("buildings/trade_station.png", (32, 32), 5, True),
        ("placement/ghost_trade_station.png", (32, 32), 3, True),
        ("logistics/trade_packet.png", (8, 8), 4, True),
        ("factions/research_sensor_sweep.png", (32, 48), 6, True),
        ("factions/institute_scientist.png", (32, 32), 4, True),
        ("ui/research_telemetry.png", (12, 12), 3, True),
        ("asteroid/asteroid_entry.png", (128, 96), 6, True),
        ("asteroid/impact_sequence.png", (224, 160), 5, True),
        ("effects/final_debris.png", (48, 40), 6, True),
    )
    for relative, frame_size, frame_count, require_unique in frame_contracts:
        image = Image.open(VISUAL_ROOT / relative).convert("RGBA")
        frames = [
            image.crop((index * frame_size[0], 0, (index + 1) * frame_size[0], frame_size[1]))
            for index in range(frame_count)
        ]
        if any(not any(pixel[3] == 255 for pixel in frame.get_flattened_data()) for frame in frames):
            errors.append(f"{relative}: one or more required frames are empty")
        if require_unique and len({frame.tobytes() for frame in frames}) != frame_count:
            errors.append(f"{relative}: every direction/animation frame must be visually distinct")

    report = {"assetCount": len(results), "errors": errors, "assets": results}
    output = ROOT / "work" / "milestone-13-asset-audit.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    if errors:
        raise SystemExit("\n".join(errors))
    print(json.dumps({"assetCount": len(results), "errors": 0}, indent=2))


if __name__ == "__main__":
    main()
