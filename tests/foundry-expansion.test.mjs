import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  FOUNDRY_EVENT_TYPES,
  FOUNDRY_SITE_STATES,
  OWNER_IDS,
  advanceFoundryTick,
  applyFoundryReviewCase,
  createFoundryState,
  foundrySiteProgress,
  foundryTerritoryAt,
  normalizeFoundryData,
  resetFoundryState
} from "../src/simulation/foundry.js";

const data = JSON.parse(await readFile("data/foundry.json", "utf8"));
const review = JSON.parse(await readFile("data/foundry-review.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

test("Foundry data normalizes the exact owner, timing, site, and threshold contract", () => {
  const normalized = normalizeFoundryData(data);
  assert.deepEqual(normalized.ownerIds, ["PLAYER", "FOUNDRY", "MERIDIAN"]);
  assert.deepEqual(normalized.timingModes.map((entry) => [
    entry.id,
    entry.phase1Tick,
    entry.phase2Tick,
    entry.phase3Tick,
    entry.phase4MinimumTick,
    entry.constructionDurationOverrideTicks
  ]), [
    ["ordinary", 450, 1050, 1800, 2400, null],
    ["accelerated", 10, 60, 140, 240, 10]
  ]);
  assert.equal(normalized.tradeReady.storageSiteId, "foundry-storage");
  assert.equal(normalized.tradeReady.requiredQuantity, 3);
});

test("the six audited sites use fixed anchors, directions, durations, and private power demand", () => {
  assert.deepEqual(data.sites.map((site) => ({
    id: site.id,
    phase: site.phase,
    type: site.buildingType,
    anchor: site.anchor,
    footprint: site.footprint,
    direction: site.direction,
    duration: site.constructionDurationTicks,
    demand: site.powerDemand
  })), [
    { id: "foundry-extractor", phase: 1, type: "extractor", anchor: { x: 22, y: 11 }, footprint: { width: 2, height: 2 }, direction: null, duration: 40, demand: 2 },
    { id: "foundry-ore-belt", phase: 1, type: "conveyor", anchor: { x: 24, y: 12 }, footprint: { width: 1, height: 1 }, direction: "EAST", duration: 20, demand: 0 },
    { id: "foundry-smelter", phase: 2, type: "smelter", anchor: { x: 25, y: 11 }, footprint: { width: 2, height: 2 }, direction: null, duration: 60, demand: 2 },
    { id: "foundry-plate-belt", phase: 2, type: "conveyor", anchor: { x: 27, y: 12 }, footprint: { width: 1, height: 1 }, direction: "EAST", duration: 20, demand: 0 },
    { id: "foundry-storage", phase: 3, type: "storage", anchor: { x: 28, y: 11 }, footprint: { width: 2, height: 2 }, direction: null, duration: 60, demand: 0 },
    { id: "foundry-export-annex", phase: 3, type: "annex", anchor: { x: 30, y: 13 }, footprint: { width: 2, height: 2 }, direction: null, duration: 80, demand: 0 }
  ]);
  assert.deepEqual(data.sites[0].resourceNode, { resourceId: "iron-ore", tile: { x: 23, y: 12 } });
});

test("initial state is Phase 0 with owner-separated stockpile, power, IDs, and an empty event log", () => {
  const state = createFoundryState(data);
  assert.equal(state.factionId, OWNER_IDS.FOUNDRY);
  assert.equal(state.phase, 0);
  assert.equal(state.phaseId, "CORE_ONLINE");
  assert.equal(state.tradeReady, false);
  assert.equal(state.power.ownerId, OWNER_IDS.FOUNDRY);
  assert.equal(state.power.totalSupply, 4);
  assert.equal(state.power.totalDemand, 0);
  assert.equal(state.stockpile.ownerId, OWNER_IDS.FOUNDRY);
  assert.deepEqual(state.stockpile.quantities, { "iron-ore": 2, "metal-plates": 1 });
  assert.deepEqual(state.eventLog, []);
  assert.deepEqual(advanceFoundryTick(state, { tick: 1 }).eventLog, [{
    id: "foundry-event-001",
    tick: 1,
    factionId: "FOUNDRY",
    type: "FOUNDRY_CORE_ONLINE",
    structureId: null,
    siteId: null
  }]);
  assert.equal(state.nextStructureSequence, 1);
  assert.equal(state.nextItemSequence, 1);
});

test("territory rows reserve every expansion footprint and return the exact placement message", () => {
  const state = createFoundryState(data);
  for (const site of state.sites) {
    for (let y = 0; y < site.footprint.height; y += 1) {
      for (let x = 0; x < site.footprint.width; x += 1) {
        assert.deepEqual(foundryTerritoryAt(state, { x: site.anchor.x + x, y: site.anchor.y + y }), {
          territoryId: "foundry-core-territory",
          ownerId: "FOUNDRY",
          message: "FACTION TERRITORY — FOUNDRY"
        });
      }
    }
  }
  assert.equal(foundryTerritoryAt(state, { x: 16, y: 14 }), null);
  assert.equal(foundryTerritoryAt(state, { x: 30, y: 8 }), null, "the authored tree gap stays excluded");
});

test("ordinary Phase 1 starts at tick 450 and completes its 20/40-tick sites exactly once", () => {
  const initial = createFoundryState(data);
  assert.equal(advanceFoundryTick(initial, { tick: 449 }).phase, 0);
  const started = advanceFoundryTick(initial, { tick: 450 });
  assert.equal(started.phase, 1);
  assert.deepEqual(started.sites.filter((site) => site.phase === 1).map((site) => [
    site.id, site.status, site.startedTick, site.completesTick, site.structureId
  ]), [
    ["foundry-extractor", "CONSTRUCTING", 450, 490, "foundry-structure-001"],
    ["foundry-ore-belt", "CONSTRUCTING", 450, 470, "foundry-structure-002"]
  ]);
  const complete = advanceFoundryTick(started, { tick: 490 });
  assert.equal(complete.sites.filter((site) => site.phase === 1).every((site) => site.status === "ACTIVE"), true);
  assert.equal(complete.structures.length, 2);
  assert.equal(complete.power.totalDemand, 2);
  assert.equal(complete.eventLog.filter((event) => event.type === FOUNDRY_EVENT_TYPES.EXTRACTION_STARTED).length, 1);
  const repeated = advanceFoundryTick(complete, { tick: 900 });
  assert.deepEqual(repeated.structures, complete.structures);
  assert.deepEqual(repeated.eventLog, complete.eventLog);
  assert.equal(repeated.nextStructureSequence, complete.nextStructureSequence);
});

test("ordinary phases start at 1050/1800 and construction assigns stable Foundry-only IDs", () => {
  let state = createFoundryState(data);
  state = advanceFoundryTick(state, { tick: 1050 });
  assert.equal(state.phase, 2);
  assert.equal(state.sites.find((site) => site.id === "foundry-smelter").completesTick, 1110);
  state = advanceFoundryTick(state, { tick: 1110 });
  assert.equal(state.power.totalDemand, 4);
  assert.equal(state.power.allocatedDemand, 4);
  state = advanceFoundryTick(state, { tick: 1800 });
  assert.equal(state.phase, 3);
  assert.equal(state.sites.find((site) => site.id === "foundry-storage").completesTick, 1860);
  assert.equal(state.sites.find((site) => site.id === "foundry-export-annex").completesTick, 1880);
  state = advanceFoundryTick(state, { tick: 1880 });
  assert.deepEqual(state.structures.map((entry) => entry.id), [
    "foundry-structure-001",
    "foundry-structure-002",
    "foundry-structure-003",
    "foundry-structure-004",
    "foundry-structure-005",
    "foundry-structure-006"
  ]);
  assert.equal(state.eventLog.find((event) => event.type === FOUNDRY_EVENT_TYPES.ANNEX_COMPLETED).tick, 1880);
});

test("Phase 4 requires both the minimum tick and three real Storage Plates and emits once", () => {
  let state = advanceFoundryTick(createFoundryState(data), { tick: 2400, storageQuantity: 2 });
  assert.equal(state.phase, 3);
  assert.equal(state.tradeReady, false);
  state = advanceFoundryTick(state, { tick: 2401, storageQuantity: 3 });
  assert.equal(state.phase, 4);
  assert.equal(state.tradeReady, true);
  const event = state.eventLog.find((entry) => entry.type === FOUNDRY_EVENT_TYPES.TRADE_READY);
  assert.deepEqual({ tick: event.tick, siteId: event.siteId, structureId: event.structureId }, {
    tick: 2401,
    siteId: "foundry-storage",
    structureId: "foundry-structure-005"
  });
  state = advanceFoundryTick(state, { tick: 3000, storageQuantity: 30 });
  assert.equal(state.eventLog.filter((entry) => entry.type === FOUNDRY_EVENT_TYPES.TRADE_READY).length, 1);
});

test("accelerated timing changes only trigger/build ticks and preserves the ordered state machine", () => {
  let state = createFoundryState(data, { timingMode: "accelerated" });
  state = advanceFoundryTick(state, { tick: 10 });
  assert.equal(state.phase, 1);
  assert.ok(state.sites.filter((site) => site.phase === 1).every((site) => site.completesTick === 20));
  state = advanceFoundryTick(state, { tick: 70 });
  assert.equal(state.phase, 2);
  assert.ok(state.sites.filter((site) => site.phase === 2).every((site) => site.status === FOUNDRY_SITE_STATES.ACTIVE));
  state = advanceFoundryTick(state, { tick: 150 });
  assert.equal(state.phase, 3);
  state = advanceFoundryTick(state, { tick: 240, storageQuantity: 3 });
  assert.equal(state.phase, 4);
});

test("an unavailable reserved site waits without overwriting and starts when explicitly clear", () => {
  const initial = createFoundryState(data);
  let state = advanceFoundryTick(initial, {
    tick: 450,
    siteAvailability: { "foundry-extractor": false }
  });
  const blocked = state.sites.find((site) => site.id === "foundry-extractor");
  assert.equal(blocked.status, FOUNDRY_SITE_STATES.BLOCKED);
  assert.equal(blocked.structureId, null);
  state = advanceFoundryTick(state, { tick: 500, siteAvailability: { "foundry-extractor": true } });
  const constructing = state.sites.find((site) => site.id === "foundry-extractor");
  assert.equal(constructing.status, FOUNDRY_SITE_STATES.CONSTRUCTING);
  assert.equal(constructing.startedTick, 500);
  assert.equal(constructing.completesTick, 540);
});

test("site progress is integer-tick, bounded, and independent of presentation time", () => {
  const active = advanceFoundryTick(createFoundryState(data), { tick: 460 });
  const extractor = active.sites.find((site) => site.id === "foundry-extractor");
  assert.deepEqual(foundrySiteProgress(extractor, 460), { elapsedTicks: 10, totalTicks: 40 });
  assert.deepEqual(foundrySiteProgress(extractor, 999), { elapsedTicks: 40, totalTicks: 40 });
});

test("reset restores the exact deterministic Phase 0 state", () => {
  const initial = createFoundryState(data);
  const expanded = advanceFoundryTick(initial, { tick: 2500, storageQuantity: 3 });
  assert.deepEqual(resetFoundryState(expanded), initial);
});

test("all ten review cases build deterministic serializable phase snapshots", () => {
  const expectedIds = [
    "phase-0-core", "construction-site-active", "phase-1-extraction", "phase-2-processing",
    "ore-moving", "phase-3-annex", "storage-receiving-plates", "phase-4-trade-ready",
    "paused-mid-construction", "reset-phase-0"
  ];
  assert.deepEqual(review.scenarios.map((entry) => entry.id), expectedIds);
  for (const caseId of expectedIds) {
    const first = applyFoundryReviewCase(data, review, caseId);
    const second = applyFoundryReviewCase(data, review, caseId);
    assert.deepEqual(first, second, caseId);
    assert.equal(first.review.active, true);
    assert.equal(first.review.caseId, caseId);
    assert.doesNotThrow(() => JSON.stringify(first));
  }
  assert.equal(applyFoundryReviewCase(data, review, "construction-site-active").sites
    .some((site) => site.status === FOUNDRY_SITE_STATES.CONSTRUCTING), true);
  assert.equal(applyFoundryReviewCase(data, review, "phase-4-trade-ready").tradeReady, true);
  assert.equal(applyFoundryReviewCase(data, review, "paused-mid-construction").review.paused, true);
});

test("Foundry functions are immutable and contain no browser, rendering, trade, or catastrophe dependency", async () => {
  const initial = createFoundryState(data);
  const before = clone(initial);
  advanceFoundryTick(initial, { tick: 2000, storageQuantity: 0 });
  assert.deepEqual(initial, before);
  const source = await readFile("src/simulation/foundry.js", "utf8");
  assert.equal(/\b(document|window|canvas|getContext|requestAnimationFrame|performance|Date|setTimeout|setInterval)\b/.test(source), false);
  assert.equal(/dynamic market|negotiation|meridian behavior|asteroid|destruction|persuasion/i.test(source), false);
});
