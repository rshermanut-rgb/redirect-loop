import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  confirmPlacement,
  createPlacementWorldState
} from "../src/simulation/building-placement.js";
import { formatBuildMenuDetails } from "../src/ui/build-menu.js";
import { createResourceHudReadout } from "../src/ui/hud.js";
import { formatSelectionInfo } from "../src/ui/selection-info.js";
import { createPlacementPresentation } from "../src/view/placement-presentation.js";
import { createViewState } from "../src/view/view-state.js";
import { inspectTile } from "../src/world/hit-testing.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));

function createWorld() {
  return createPlacementWorldState(scene, catalog.items, economy, production);
}

function placementInteraction(itemId) {
  return {
    menuOpen: true,
    selectedItemId: itemId,
    hoveredItemId: itemId,
    feedback: null
  };
}

test("build menu exposes authoritative costs and marks unaffordable items unavailable", () => {
  const generator = confirmPlacement(createWorld(), "generator", { x: 18, y: 11 });
  const presentation = createPlacementPresentation({
    interaction: placementInteraction("generator"),
    world: generator.state,
    viewState: { ...createViewState(scene), hoveredTile: { x: 27, y: 14 } },
    catalog
  });

  assert.deepEqual(presentation.unavailableItemIds, ["generator"]);
  assert.deepEqual(presentation.itemEconomy.find((entry) => entry.itemId === "generator"), {
    itemId: "generator",
    cost: economy.buildingTypes.find((entry) => entry.id === "generator").cost,
    power: { supply: 4, demand: 0 },
    affordable: false,
    requirements: [
      { resourceId: "metal-plates", required: 8, available: 40, missing: 0 },
      { resourceId: "biomass", required: 6, available: 2, missing: 4 },
      { resourceId: "circuits", required: 2, available: 1, missing: 1 }
    ]
  });
  assert.deepEqual(
    formatBuildMenuDetails(catalog.items[0], presentation.instruction, presentation),
    [
      "BIOMASS GENERATOR 2X2",
      "SUPPLIES POWER | NEEDS BIOMASS",
      "COST B06 O00 P08 C02 | NOT ENOUGH"
    ]
  );
});

test("resource and power HUD readout follows the authoritative post-placement world", () => {
  const generator = confirmPlacement(createWorld(), "generator", { x: 18, y: 11 });
  assert.deepEqual(createResourceHudReadout(generator.state), {
    resources: [
      { id: "biomass", label: "BIOMASS", iconAsset: "construction", value: "002" },
      { id: "iron-ore", label: "IRON ORE", iconAsset: "ore", value: "000" },
      { id: "metal-plates", label: "M PLATES", iconAsset: "plate", value: "040" },
      { id: "circuits", label: "CIRCUITS", iconAsset: "sensor", value: "001" }
    ],
    power: { label: "POWER", iconAsset: "power", value: "0/4" }
  });
});

test("selected generator details report online supply and fuel-free activity", () => {
  const generator = confirmPlacement(createWorld(), "generator", { x: 18, y: 11 });
  const info = inspectTile(scene, { x: 18, y: 11 }, generator.state);
  assert.deepEqual(formatSelectionInfo(info, generator.state), [
    "BIOMASS GENERATOR | ID placement-001",
    "ONLINE | SUPPLY 004",
    "NO FUEL CONSUMPTION"
  ]);
});
