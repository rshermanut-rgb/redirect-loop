import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createPlacementWorldState } from "../src/simulation/building-placement.js";
import {
  createResearchReviewWorld,
  resetResearchReviewWorld
} from "../src/simulation/research-review.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [scene, catalog, economy, production, logistics, foundry, trade, research, reviews] =
  await Promise.all([
    "data/demo-scene.json",
    "data/placement-review.json",
    "data/economy.json",
    "data/production.json",
    "data/logistics.json",
    "data/foundry.json",
    "data/trade.json",
    "data/research.json",
    "data/research-review.json"
  ].map(readJson));

function baseWorld() {
  return createPlacementWorldState(
    scene,
    catalog.items,
    economy,
    production,
    logistics,
    foundry,
    { foundryTimingMode: "accelerated", tradeData: trade, researchData: research }
  );
}

test("all seven Research review worlds use the authored deterministic response", () => {
  for (const scenario of reviews.scenarios) {
    const world = createResearchReviewWorld(baseWorld(), reviews, scenario.id);
    assert.equal(world.clock.tick, scenario.targetTick, scenario.id);
    assert.equal(world.clock.paused, scenario.paused, scenario.id);
    assert.equal(world.research.status, scenario.expectedStatus, scenario.id);
    assert.equal(world.research.scheduledResponseTick, scenario.expectedResponseTick, scenario.id);
    assert.deepEqual(world.research.eventLog.map((event) => event.type),
      scenario.expectedEventTypes, scenario.id);
    assert.deepEqual(world.research.review, { active: true, scenarioId: scenario.id });
    assert.equal(world.trade.status, "LOCKED", `${scenario.id} does not fake a live contract`);
    assert.equal(world.trade.standingByFaction.FOUNDRY, 0, scenario.id);
  }
});

test("Research review reset reconstructs the same scenario and deterministic event ID", () => {
  const world = createResearchReviewWorld(baseWorld(), reviews, "unusual-reading");
  assert.equal(world.research.eventLog[0].id, "research-event-001");
  const reset = resetResearchReviewWorld(world, reviews);
  assert.equal(reset.research.review.scenarioId, "unusual-reading");
  assert.equal(reset.research.eventLog[0].id, "research-event-001");
  assert.equal(reset.research.detectedTick, 3600);
});

