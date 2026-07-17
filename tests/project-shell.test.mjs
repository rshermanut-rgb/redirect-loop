import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

const requiredAssets = [
  "assets/visual/terrain/water_tiles.png",
  "assets/visual/terrain/coast_autotiles.png",
  "assets/visual/terrain/ground_tiles.png",
  "assets/visual/roads/road_autotiles.png",
  "assets/visual/buildings/player_headquarters.png",
  "assets/visual/buildings/iron_extractor.png",
  "assets/visual/buildings/biomass_power_generator.png",
  "assets/visual/buildings/smelter.png",
  "assets/visual/buildings/storage.png",
  "assets/visual/logistics/conveyor_sections.png",
  "assets/visual/factions/compact_headquarters.png",
  "assets/visual/factions/research_sensor.png",
  "assets/visual/ui/interface_frame.png",
  "assets/visual/ui/cursor_tile.png",
  "assets/visual/ui/pixel_font.png",
  "assets/visual/ui/status_badges.png",
  "assets/visual/ui/asteroid_warning.png"
];

test("visual foundation keeps the approved internal resolution", async () => {
  const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
  assert.deepEqual(scene.internalResolution, [480, 270]);
  assert.equal(scene.viewport.tileSize, 16);
});

test("all foundation assets exist and are non-empty", async () => {
  for (const asset of requiredAssets) {
    assert.ok((await stat(asset)).size > 0, asset);
  }
});

test("project shell stays framework-free", async () => {
  const packageJson = await readFile("package.json", "utf8");
  const source = await readFile("src/main.js", "utf8");
  assert.doesNotMatch(packageJson + source, /react|phaser|pixi|godot|unity/i);
});
