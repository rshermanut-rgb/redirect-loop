import assert from "node:assert/strict";
import test from "node:test";

import {
  OBJECTIVE_STAGES,
  createObjectiveState,
  currentObjective,
  deriveObjectiveIndex,
  toggleObjectiveVisibility,
  updateObjectiveState
} from "../src/ui/objectives.js";

function inventory(resourceId, quantity) {
  return { entries: [{ resourceId, quantity }] };
}

function world(overrides = {}) {
  return {
    placements: [],
    trade: { status: "LOCKED" },
    research: { status: "MONITORING" },
    warnings: { status: "CALM" },
    ...overrides
  };
}

test("objectives derive only from authoritative production, trade, Research, and warning state", () => {
  assert.equal(deriveObjectiveIndex(world()), 0);
  assert.equal(deriveObjectiveIndex(world({ placements: [{ buildingType: "generator" }] })), 1);
  const production = [
    { buildingType: "generator" },
    { buildingType: "extractor" },
    { buildingType: "smelter", machineState: { inventories: { input: inventory("iron-ore", 1) } } },
    { buildingType: "storage", machineState: { inventories: { contents: inventory("metal-plates", 1) } } }
  ];
  assert.equal(deriveObjectiveIndex(world({ placements: production })), 4);
  assert.equal(deriveObjectiveIndex(world({ placements: production, trade: { status: "OFFER_AVAILABLE" } })), 5);
  assert.equal(deriveObjectiveIndex(world({ placements: production, trade: { status: "ACCEPTED/LOADING" } })), 6);
  assert.equal(deriveObjectiveIndex(world({ placements: production, trade: { status: "COMPLETED" } })), 7);
  assert.equal(deriveObjectiveIndex(world({
    placements: production,
    trade: { status: "COMPLETED" },
    research: { status: "UNUSUAL_READING" }
  })), 8);
  assert.equal(deriveObjectiveIndex(world({
    placements: production,
    trade: { status: "COMPLETED" },
    research: { status: "UNUSUAL_READING" },
    warnings: { status: "SENSOR_PULSE" }
  })), 9);
  assert.equal(OBJECTIVE_STAGES[9].text, "CONTINUE OPERATIONS");
});

test("objective progress is monotonic and presentation-only hiding persists", () => {
  const laterWorld = world({
    placements: [{ buildingType: "generator" }],
    trade: { status: "OFFER_AVAILABLE" }
  });
  let state = updateObjectiveState(createObjectiveState(), laterWorld);
  assert.equal(state.highestIndex, 1, "missing extractor prevents a false trade-stage completion");
  state = { ...state, highestIndex: 8 };
  const regressed = updateObjectiveState(state, world());
  assert.equal(regressed.highestIndex, 8);
  const hidden = toggleObjectiveVisibility(regressed);
  assert.equal(currentObjective(hidden), null);
  assert.equal(hidden.highestIndex, 8);
  assert.deepEqual(world(), world(), "objective state never mutates simulation state");
});

