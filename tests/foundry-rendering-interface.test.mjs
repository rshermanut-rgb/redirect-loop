import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { ASSET_PATHS } from "../src/rendering/assets.js";
import {
  drawFoundryExpansion,
  foundryStructureFrame,
  visibleFoundryTerritoryMarkers
} from "../src/rendering/foundry-rendering.js";
import { currentFoundryNotification } from "../src/ui/hud.js";
import { formatFoundrySelectionInfo } from "../src/ui/selection-info.js";
import { createViewState } from "../src/view/view-state.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));

async function pngDimensions(path) {
  const buffer = await readFile(path);
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
}

function recordingContext() {
  return {
    calls: [],
    drawImage(image, ...args) { this.calls.push({ image, args }); }
  };
}

function foundryWorld(overrides = {}) {
  return {
    clock: { tick: 30, ticksPerSecond: 10 },
    logistics: { movementTicksPerTile: 10 },
    production: {
      machineTypes: [
        { id: "extractor", kind: "extractor", cycleTicks: 20,
          output: { resourceId: "iron-ore", quantity: 1, capacity: 8 } },
        { id: "conveyor", kind: "conveyor", initialState: "EMPTY" }
      ]
    },
    authoredStructures: [
      {
        id: "foundry-extractor-001",
        ownerId: "FOUNDRY",
        buildingType: "extractor",
        name: "Foundry Iron Extractor",
        anchor: { x: 22, y: 11 },
        footprint: { x: 22, y: 11, width: 2, height: 2 },
        operationalState: "RUNNING",
        machineState: {
          progressTicks: 10,
          inventories: {
            output: { capacity: 8, entries: [{ resourceId: "iron-ore", quantity: 2 }] }
          }
        }
      },
      {
        id: "foundry-conveyor-001",
        owner: "foundry",
        buildingType: "conveyor",
        itemId: "conveyor",
        direction: "EAST",
        anchor: { x: 24, y: 12 },
        footprint: { x: 24, y: 12, width: 1, height: 1 },
        operationalState: "WAITING FOR INPUT",
        machineState: { item: null, movementProgressTicks: 0 }
      }
    ],
    placements: [],
    powerByOwner: {
      FOUNDRY: {
        allocatedDemand: 4,
        totalSupply: 4,
        assignments: [
          { structureId: "foundry-extractor-001", status: "POWERED", supply: 0, demand: 2 }
        ]
      }
    },
    foundry: {
      phase: 2,
      tradeReady: false,
      nextObjective: "STORAGE_AND_ANNEX",
      resourceTotals: { "iron-ore": 3, "metal-plates": 1 },
      territory: {
        claimedTiles: [
          { x: 22, y: 11 }, { x: 23, y: 11 }, { x: 24, y: 11 },
          { x: 22, y: 12 }, { x: 23, y: 12 }, { x: 24, y: 12 }
        ]
      },
      sites: [
        {
          id: "foundry-smelter-site",
          anchor: { x: 25, y: 11 },
          footprint: { width: 2, height: 2 },
          status: "CONSTRUCTING",
          constructionDurationTicks: 60,
          progressTicks: 30
        }
      ],
      eventLog: []
    },
    ...overrides
  };
}

test("Foundry expansion art is registered at exact native sheet dimensions", async () => {
  const expected = {
    foundryStructures: ["assets/visual/factions/foundry_structures.png", 128, 32],
    foundryConstruction: ["assets/visual/effects/foundry_construction.png", 192, 32],
    foundryTerritory: ["assets/visual/factions/foundry_territory.png", 64, 16],
    foundryConveyorFittings: ["assets/visual/factions/foundry_conveyor_fittings.png", 64, 16]
  };
  for (const [assetName, [path, width, height]] of Object.entries(expected)) {
    assert.equal(ASSET_PATHS[assetName], path);
    assert.deepEqual(await pngDimensions(path), [width, height]);
  }
});

test("completed Foundry roles select the coordinated frame family without runtime recoloring", () => {
  assert.equal(foundryStructureFrame({ buildingType: "extractor" }), 0);
  assert.equal(foundryStructureFrame({ buildingType: "smelter" }), 1);
  assert.equal(foundryStructureFrame({ buildingType: "storage" }), 2);
  assert.equal(foundryStructureFrame({ role: "EXPORT_YARD_ANNEX" }), 3);
  assert.equal(foundryStructureFrame({ buildingType: "generator" }), null);
});

test("territory markers remain hidden until placement, development, or Foundry selection calls for them", () => {
  const placementWorld = foundryWorld();
  const viewState = createViewState(scene);
  const args = { viewState, placementPresentation: null, placementWorld };
  assert.deepEqual(visibleFoundryTerritoryMarkers(args), []);

  const developmentMarkers = visibleFoundryTerritoryMarkers({
    ...args,
    viewState: { ...viewState, devOverlay: true }
  });
  assert.equal(developmentMarkers.length, 6);
  assert.ok(developmentMarkers.every(({ x, y, frame }) =>
    Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(frame)));

  const nearPlacement = visibleFoundryTerritoryMarkers({
    ...args,
    placementPresentation: { selectedItemId: "storage", preview: { tile: { x: 20, y: 12 } } }
  });
  assert.equal(nearPlacement.length, 6);

  const selected = visibleFoundryTerritoryMarkers({
    ...args,
    viewState: { ...viewState, selectedTile: { x: 22, y: 11 } }
  });
  assert.equal(selected.length, 6);
});

test("Foundry structures, Conveyor fittings, and construction frames draw only at native integer scale", () => {
  const context = recordingContext();
  const assets = {
    conveyorDirectional: { name: "belt" },
    conveyorItems: { name: "items" },
    foundryConveyorFittings: { name: "fittings" },
    foundryStructures: { name: "structures" },
    foundryConstruction: { name: "construction" }
  };
  const result = drawFoundryExpansion(
    context,
    assets,
    scene,
    createViewState(scene),
    foundryWorld()
  );
  assert.deepEqual(result, { structures: 1, conveyors: 1, constructionSites: 1 });

  const structure = context.calls.find(({ image }) => image.name === "structures");
  assert.deepEqual(structure.args, [0, 0, 32, 32, 272, 96, 32, 32]);
  const fitting = context.calls.find(({ image }) => image.name === "fittings");
  assert.deepEqual(fitting.args, [16, 0, 16, 16, 304, 112, 16, 16]);
  const construction = context.calls.find(({ image }) => image.name === "construction");
  assert.deepEqual(construction.args, [96, 0, 32, 32, 320, 96, 32, 32]);
  for (const call of [structure, fitting, construction]) {
    assert.ok(call.args.every(Number.isInteger));
    assert.deepEqual(call.args.slice(-2), call.args[2] === 16 ? [16, 16] : [32, 32]);
  }
});

test("Foundry selection stays inside the existing three-line HUD contract", () => {
  const placementWorld = foundryWorld();
  const core = formatFoundrySelectionInfo({
    id: "foundry-headquarters-001",
    owner: "FOUNDRY",
    buildingType: "headquarters",
    name: "Foundry Headquarters"
  }, placementWorld);
  assert.deepEqual(core, [
    "FOUNDRY COMPACT | PHASE 2",
    "POWER 04/04 | ORE 03 PLT 01",
    "NEXT STORAGE AND ANNEX | TRADE LOCKED"
  ]);

  const extractor = placementWorld.authoredStructures[0];
  assert.deepEqual(formatFoundrySelectionInfo(extractor, placementWorld), [
    "FOUNDRY | FOUNDRY IRON EXTRACTOR",
    "POWERED | RUNNING | [====----]",
    "OUT ORE 02/08 | P2"
  ]);
});

test("Foundry notifications are derived from authoritative event ticks and expire while the clock runs", () => {
  const event = {
    id: "foundry-event-000002",
    simulationTick: 450,
    factionId: "FOUNDRY",
    eventType: "FOUNDRY_EXTRACTION_STARTED"
  };
  const visible = foundryWorld({
    clock: { tick: 460, ticksPerSecond: 10 },
    foundry: { ...foundryWorld().foundry, eventLog: [event] }
  });
  assert.equal(currentFoundryNotification(visible)?.text, "FOUNDRY EXPANSION DETECTED");
  assert.equal(currentFoundryNotification({ ...visible, clock: { ...visible.clock, paused: true } })?.text,
    "FOUNDRY EXPANSION DETECTED", "a paused simulation keeps the same authoritative tick");
  assert.equal(currentFoundryNotification({ ...visible, clock: { ...visible.clock, tick: 490 } }), null);
});
