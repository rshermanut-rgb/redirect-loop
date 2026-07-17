import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createProductionReviewInput } from "../src/input/production-review-input.js";
import { createSimulationControlsInput } from "../src/input/simulation-controls-input.js";
import { ASSET_PATHS } from "../src/rendering/assets.js";
import { machineStatusBadgeFrame } from "../src/rendering/renderer.js";
import {
  getProductionReviewScenario,
  parseProductionReviewRequest,
  reduceProductionReviewState
} from "../src/review/production-review-state.js";
import {
  confirmPlacement,
  createPlacementWorldState,
  validatePlacement
} from "../src/simulation/building-placement.js";
import { createProductionReviewWorld } from "../src/simulation/production-review.js";
import {
  SIMULATION_CONTROL_HITBOXES,
  formatSimulationElapsed,
  simulationControlAtPoint,
  simulationControlLabels
} from "../src/ui/simulation-controls.js";
import { formatCycleProgress, formatSelectionInfo } from "../src/ui/selection-info.js";
import { inspectTile } from "../src/world/hit-testing.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const placementCatalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));
const productionReview = JSON.parse(await readFile("data/production-review.json", "utf8"));
const logistics = JSON.parse(await readFile("data/logistics.json", "utf8"));

function createWorld() {
  return createPlacementWorldState(scene, placementCatalog.items, economy, production, logistics);
}

function reviewWorld(scenarioId) {
  return createProductionReviewWorld(createWorld(), productionReview, scenarioId);
}

function selectedMachineInfo(world, buildingType) {
  const building = world.placements.find((entry) => entry.buildingType === buildingType);
  assert.ok(building, `review world must contain ${buildingType}`);
  return inspectTile(scene, building.anchor, world);
}

function firstValidAnchor(world, itemId) {
  for (let y = 0; y < world.map.rows; y += 1) {
    for (let x = 0; x < world.map.columns; x += 1) {
      if (validatePlacement(world, itemId, { x, y }).valid) return { x, y };
    }
  }
  return null;
}

function createFakeCanvas({ scale = 1 } = {}) {
  const listeners = new Map();
  const canvas = {
    width: 480,
    height: 270,
    addEventListener(type, listener) {
      const entries = listeners.get(type) ?? [];
      entries.push(listener);
      listeners.set(type, entries);
    },
    removeEventListener(type, listener) {
      listeners.set(type, (listeners.get(type) ?? []).filter((entry) => entry !== listener));
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 480 * scale, height: 270 * scale };
    },
    dispatch(type, properties = {}) {
      const event = {
        button: 0,
        clientX: 0,
        clientY: 0,
        code: "",
        shiftKey: false,
        defaultPrevented: false,
        immediatePropagationStopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.immediatePropagationStopped = true; },
        ...properties
      };
      for (const listener of [...(listeners.get(type) ?? [])]) {
        listener(event);
        if (event.immediatePropagationStopped) break;
      }
      return event;
    }
  };
  return canvas;
}

test("simulation control hitboxes are compact, disjoint, and use half-open edges", () => {
  assert.deepEqual(SIMULATION_CONTROL_HITBOXES, {
    pause: { x: 372, y: 211, width: 19, height: 14 },
    "speed-1": { x: 392, y: 211, width: 25, height: 14 },
    "speed-2": { x: 418, y: 211, width: 25, height: 14 }
  });
  assert.equal(simulationControlAtPoint({ x: 372, y: 211 }), "pause");
  assert.equal(simulationControlAtPoint({ x: 390, y: 224 }), "pause");
  assert.equal(simulationControlAtPoint({ x: 391, y: 218 }), null);
  assert.equal(simulationControlAtPoint({ x: 392, y: 211 }), "speed-1");
  assert.equal(simulationControlAtPoint({ x: 416, y: 224 }), "speed-1");
  assert.equal(simulationControlAtPoint({ x: 417, y: 218 }), null);
  assert.equal(simulationControlAtPoint({ x: 418, y: 211 }), "speed-2");
  assert.equal(simulationControlAtPoint({ x: 442, y: 224 }), "speed-2");
  assert.equal(simulationControlAtPoint({ x: 443, y: 218 }), null);
  assert.equal(simulationControlAtPoint({ x: 380, y: 225 }), null);
  assert.equal(simulationControlAtPoint(null), null);
});

test("elapsed time and control labels are derived only from authoritative clock state", () => {
  assert.equal(formatSimulationElapsed(null), "00:00");
  assert.equal(formatSimulationElapsed({ tick: 0, ticksPerSecond: 10 }), "00:00");
  assert.equal(formatSimulationElapsed({ tick: 9, ticksPerSecond: 10 }), "00:00");
  assert.equal(formatSimulationElapsed({ tick: 10, ticksPerSecond: 10 }), "00:01");
  assert.equal(formatSimulationElapsed({ tick: 599, ticksPerSecond: 10 }), "00:59");
  assert.equal(formatSimulationElapsed({ tick: 600, ticksPerSecond: 10 }), "01:00");
  assert.equal(formatSimulationElapsed({ tick: 36610, ticksPerSecond: 10 }), "61:01");
  assert.equal(formatSimulationElapsed({ tick: 1, ticksPerSecond: 0 }), "00:00");

  assert.deepEqual(simulationControlLabels({ paused: false, speed: 1 }), {
    pause: " P ", speed1: "[1X]", speed2: " 2X "
  });
  assert.deepEqual(simulationControlLabels({ paused: false, speed: 2 }), {
    pause: " P ", speed1: " 1X ", speed2: "[2X]"
  });
  assert.deepEqual(simulationControlLabels({ paused: true, speed: 2 }), {
    pause: "[P]", speed1: " 1X ", speed2: " 2X "
  });
});

test("simulation controls consume HUD clicks and give build-menu number keys priority", () => {
  const canvas = createFakeCanvas({ scale: 2 });
  const calls = [];
  let buildMenuOpen = false;
  const input = createSimulationControlsInput({
    canvas,
    isBuildMenuOpen: () => buildMenuOpen,
    togglePause: () => calls.push("pause"),
    setSpeed: (speed) => calls.push(`speed-${speed}`)
  });
  let downstreamCalls = 0;
  canvas.addEventListener("click", () => { downstreamCalls += 1; });
  canvas.addEventListener("keydown", () => { downstreamCalls += 1; });

  let event = canvas.dispatch("click", { clientX: 380 * 2, clientY: 218 * 2 });
  assert.deepEqual(calls, ["pause"]);
  assert.equal(event.defaultPrevented, true);
  assert.equal(event.immediatePropagationStopped, true);
  assert.equal(downstreamCalls, 0);

  canvas.dispatch("click", { clientX: 400 * 2, clientY: 218 * 2 });
  canvas.dispatch("click", { clientX: 430 * 2, clientY: 218 * 2 });
  assert.deepEqual(calls, ["pause", "speed-1", "speed-2"]);

  event = canvas.dispatch("click", { clientX: 350 * 2, clientY: 218 * 2 });
  assert.equal(event.defaultPrevented, false);
  assert.equal(downstreamCalls, 1, "a non-control click must continue to map input");

  buildMenuOpen = true;
  event = canvas.dispatch("keydown", { code: "Digit1" });
  assert.equal(event.defaultPrevented, false);
  assert.deepEqual(calls, ["pause", "speed-1", "speed-2"]);
  assert.equal(downstreamCalls, 2, "an open-menu number key remains available to the build-menu handler");

  event = canvas.dispatch("keydown", { code: "Space" });
  assert.equal(event.defaultPrevented, true, "pause remains available while the build menu is open");
  assert.equal(downstreamCalls, 2);
  buildMenuOpen = false;
  canvas.dispatch("keydown", { code: "Numpad1" });
  canvas.dispatch("keydown", { code: "Digit2" });
  assert.deepEqual(calls, ["pause", "speed-1", "speed-2", "pause", "speed-1", "speed-2"]);

  input.destroy();
  canvas.dispatch("keydown", { code: "Space" });
  assert.equal(calls.length, 6, "destroy must detach simulation-control input");
});

test("production review parsing requires debug and scenario cycling is deterministic", () => {
  const withoutDebug = parseProductionReviewRequest(
    new URLSearchParams("review=production&case=smelter-running"),
    productionReview
  );
  assert.deepEqual(withoutDebug, { active: false, scenarioId: "smelter-running" });

  const active = parseProductionReviewRequest(
    new URLSearchParams("debug=1&review=production&case=smelter-running"),
    productionReview
  );
  assert.deepEqual(active, { active: true, scenarioId: "smelter-running" });
  assert.equal(getProductionReviewScenario(productionReview, active).id, "smelter-running");
  assert.equal(getProductionReviewScenario(productionReview, withoutDebug), null);
  assert.deepEqual(
    parseProductionReviewRequest(new URLSearchParams("debug=1&review=production&case=missing"), productionReview),
    { active: true, scenarioId: "extractor-empty" }
  );
  assert.deepEqual(
    parseProductionReviewRequest(new URLSearchParams("debug=1&review=placement"), productionReview),
    { active: false, scenarioId: "extractor-empty" }
  );

  const first = { active: true, scenarioId: "extractor-empty" };
  const previousWrap = reduceProductionReviewState(first, {
    type: "PREVIOUS_PRODUCTION_REVIEW_SCENARIO"
  }, productionReview);
  assert.equal(previousWrap.scenarioId, "storage-partial");
  const nextWrap = reduceProductionReviewState(previousWrap, {
    type: "NEXT_PRODUCTION_REVIEW_SCENARIO"
  }, productionReview);
  assert.equal(nextWrap.scenarioId, "extractor-empty");
  const next = reduceProductionReviewState(first, {
    type: "NEXT_PRODUCTION_REVIEW_SCENARIO"
  }, productionReview);
  assert.equal(next.scenarioId, "extractor-nearly-full");
  const invalidSet = reduceProductionReviewState(first, {
    type: "SET_PRODUCTION_REVIEW_SCENARIO",
    scenarioId: "missing"
  }, productionReview);
  assert.equal(invalidSet.scenarioId, productionReview.defaultScenarioId);

  const inactive = { active: false, scenarioId: "smelter-running" };
  assert.equal(
    reduceProductionReviewState(inactive, { type: "NEXT_PRODUCTION_REVIEW_SCENARIO" }, productionReview),
    inactive,
    "inactive review state must remain untouched"
  );
});

test("production review input consumes only active case navigation and reset commands", () => {
  const canvas = createFakeCanvas();
  let active = false;
  const calls = [];
  const input = createProductionReviewInput({
    canvas,
    isActive: () => active,
    changeScenario: (direction) => calls.push(direction),
    resetScenario: () => calls.push("reset")
  });

  let event = canvas.dispatch("keydown", { code: "BracketRight" });
  assert.equal(event.defaultPrevented, false);
  assert.deepEqual(calls, []);
  active = true;
  event = canvas.dispatch("keydown", { code: "BracketRight" });
  assert.equal(event.defaultPrevented, true);
  canvas.dispatch("keydown", { code: "BracketLeft" });
  canvas.dispatch("keydown", { code: "KeyR", shiftKey: false });
  canvas.dispatch("keydown", { code: "KeyR", shiftKey: true });
  assert.deepEqual(calls, [1, -1, "reset"]);

  input.destroy();
  canvas.dispatch("keydown", { code: "BracketRight" });
  assert.deepEqual(calls, [1, -1, "reset"]);
});

test("cycle progress uses deterministic whole bitmap steps", () => {
  assert.equal(formatCycleProgress(0, 20), "[--------]");
  assert.equal(formatCycleProgress(1, 20), "[--------]");
  assert.equal(formatCycleProgress(4, 20), "[=-------]");
  assert.equal(formatCycleProgress(5, 20), "[==------]");
  assert.equal(formatCycleProgress(10, 20), "[====----]");
  assert.equal(formatCycleProgress(19, 20), "[=======-]");
  assert.equal(formatCycleProgress(20, 20), "[========]");
  assert.equal(formatCycleProgress(100, 20), "[========]");
  assert.equal(formatCycleProgress(-4, 20), "[--------]");
  assert.equal(formatCycleProgress(5.5, 20), "[--------]");
  assert.equal(formatCycleProgress(10, 20, 4), "[==--]");
  assert.equal(formatCycleProgress(10, 0), "");
});

test("selected machines expose exact compact production lines from real review worlds", () => {
  const extractorWorld = reviewWorld("extractor-empty");
  assert.deepEqual(formatSelectionInfo(selectedMachineInfo(extractorWorld, "generator"), extractorWorld), [
    "BIOMASS GENERATOR | ID placement-001",
    "ONLINE | SUPPLY 004",
    "NO FUEL CONSUMPTION"
  ]);
  assert.deepEqual(formatSelectionInfo(selectedMachineInfo(extractorWorld, "extractor"), extractorWorld), [
    "IRON EXTRACTOR | ID placement-002",
    "POWERED | RUNNING | [--------]",
    "OUT ORE 00/08"
  ]);

  const smelterWorld = reviewWorld("smelter-running");
  assert.deepEqual(formatSelectionInfo(selectedMachineInfo(smelterWorld, "smelter"), smelterWorld), [
    "SMELTER | ID placement-002",
    "POWERED | RUNNING | [==------]",
    "IN ORE 02/08 | OUT PLT 00/08"
  ]);

  const storageWorld = reviewWorld("storage-partial");
  assert.deepEqual(formatSelectionInfo(selectedMachineInfo(storageWorld, "storage"), storageWorld), [
    "STORAGE | ID placement-001",
    "PARTIALLY FILLED | TOTAL 08/32",
    "ORE 05 | PLT 03"
  ]);

  const ordinary = createWorld();
  const conveyorAnchor = firstValidAnchor(ordinary, "conveyor");
  assert.ok(conveyorAnchor, "ordinary world needs one valid Conveyor tile");
  const conveyorResult = confirmPlacement(ordinary, "conveyor", conveyorAnchor);
  assert.equal(conveyorResult.ok, true);
  assert.deepEqual(
    formatSelectionInfo(selectedMachineInfo(conveyorResult.state, "conveyor"), conveyorResult.state),
    [
      "CONVEYOR | ID placement-001",
      "EAST | EMPTY | [--------]",
      "EMPTY | TO NONE"
    ]
  );
});

test("selected warning states remain explicit and do not imply invisible transfer", () => {
  const starvedWorld = reviewWorld("smelter-starved");
  assert.deepEqual(formatSelectionInfo(selectedMachineInfo(starvedWorld, "smelter"), starvedWorld), [
    "SMELTER | ID placement-002",
    "POWERED | STARVED INPUT | [--------]",
    "IN ORE 00/08 | OUT PLT 00/08"
  ]);

  const unpoweredWorld = reviewWorld("machine-unpowered");
  assert.deepEqual(formatSelectionInfo(selectedMachineInfo(unpoweredWorld, "extractor"), unpoweredWorld), [
    "IRON EXTRACTOR | ID placement-001",
    "UNPOWERED | UNPOWERED | [--------]",
    "OUT ORE 00/08"
  ]);
});

test("machine status badge frames map every approved state with a two-step running pulse", () => {
  assert.equal(machineStatusBadgeFrame({ operationalState: "RUNNING" }, 0), 0);
  assert.equal(machineStatusBadgeFrame({ operationalState: "RUNNING" }, 1), 0);
  assert.equal(machineStatusBadgeFrame({ operationalState: "RUNNING" }, 2), 1);
  assert.equal(machineStatusBadgeFrame({ operationalState: "RUNNING" }, 3), 1);
  assert.equal(machineStatusBadgeFrame({ operationalState: "RUNNING" }, 4), 0);
  assert.equal(machineStatusBadgeFrame({ operationalState: "ONLINE" }, 0), 2);
  for (const state of ["IDLE", "EMPTY", "PARTIALLY FILLED"]) {
    assert.equal(machineStatusBadgeFrame({ operationalState: state }, 0), 3);
  }
  assert.equal(machineStatusBadgeFrame({ operationalState: "UNPOWERED" }, 0), 4);
  assert.equal(machineStatusBadgeFrame({ operationalState: "STARVED INPUT" }, 0), 5);
  assert.equal(machineStatusBadgeFrame({ operationalState: "BLOCKED OUTPUT" }, 0), 6);
  assert.equal(machineStatusBadgeFrame({ operationalState: "FULL" }, 0), 6);
  assert.equal(machineStatusBadgeFrame({ operationalState: "LOGISTICS NOT CONNECTED" }, 0), 7);
  assert.equal(machineStatusBadgeFrame({ operationalState: "UNKNOWN" }, 0), null);
  assert.equal(machineStatusBadgeFrame(null, 0), null);
});

test("status badge sheet is registered at its exact native eight-frame dimensions", async () => {
  assert.equal(ASSET_PATHS.statusBadges, "assets/visual/ui/status_badges.png");
  const buffer = await readFile(ASSET_PATHS.statusBadges);
  assert.deepEqual([...buffer.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(buffer.readUInt32BE(16), 80);
  assert.equal(buffer.readUInt32BE(20), 10);
});
