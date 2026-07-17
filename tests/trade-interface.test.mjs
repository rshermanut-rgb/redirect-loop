import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createTradeInput, canAcceptSelectedFoundryContract } from "../src/input/trade-input.js";
import { createTradeReviewInput } from "../src/input/trade-review-input.js";
import { ASSET_PATHS } from "../src/rendering/assets.js";
import {
  drawTradePacket,
  drawTradeStation,
  tradePacketScreenState,
  tradeStationFrame
} from "../src/rendering/trade-rendering.js";
import {
  parseTradeReviewRequest,
  reduceTradeReviewState
} from "../src/review/trade-review-state.js";
import { createPlacementWorldState } from "../src/simulation/building-placement.js";
import { inventoryQuantity } from "../src/simulation/inventory.js";
import { auditLogisticsConservation } from "../src/simulation/logistics.js";
import { createTradeReviewWorld, resetTradeReviewWorld } from "../src/simulation/trade-review.js";
import { TRADE_STATUSES } from "../src/simulation/trade.js";
import { activeTradeStation } from "../src/simulation/trade-world.js";
import { currentTradeNotification } from "../src/ui/hud.js";
import { formatSelectionInfo } from "../src/ui/selection-info.js";
import { createViewState } from "../src/view/view-state.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [scene, placement, economy, production, logistics, foundry, trade, review] = await Promise.all([
  "data/demo-scene.json",
  "data/placement-review.json",
  "data/economy.json",
  "data/production.json",
  "data/logistics.json",
  "data/foundry.json",
  "data/trade.json",
  "data/trade-review.json"
].map(readJson));

const REVIEW_IDS = Object.freeze([
  "offer-locked",
  "offer-available",
  "contract-accepted",
  "station-loading",
  "station-ready",
  "packet-in-transit",
  "trade-completed",
  "insufficient-cargo",
  "paused-in-transit",
  "reset-offer-locked"
]);

function createBaseWorld() {
  return createPlacementWorldState(
    scene,
    placement.items,
    economy,
    production,
    logistics,
    foundry,
    { foundryTimingMode: "accelerated", tradeData: trade }
  );
}

let cachedReviewWorlds = null;
function reviewWorlds() {
  if (!cachedReviewWorlds) {
    const base = createBaseWorld();
    cachedReviewWorlds = Object.fromEntries(REVIEW_IDS.map((scenarioId) => [
      scenarioId,
      createTradeReviewWorld(base, review, scenarioId)
    ]));
  }
  return cachedReviewWorlds;
}

function resourceQuantity(world, resourceId) {
  return world.resources.find((entry) => entry.id === resourceId)?.quantity ?? null;
}

function placementOf(world, buildingType) {
  return world.placements.find((entry) => entry.buildingType === buildingType) ?? null;
}

function foundryCore(world) {
  return world.authoredStructures.find((entry) => entry.ownerId === "FOUNDRY" && entry.role === "CORE");
}

function selectionLines(world, building) {
  return formatSelectionInfo({ tile: building.anchor, building }, world);
}

async function pngAsset(name, path) {
  const buffer = await readFile(path);
  assert.equal(buffer.toString("ascii", 1, 4), "PNG");
  return {
    name,
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20)
  };
}

function recordingContext() {
  return {
    calls: [],
    drawImage(image, ...args) {
      this.calls.push({ image, args });
    }
  };
}

function fakeCanvas() {
  const listeners = new Map();
  return {
    width: 480,
    height: 270,
    addEventListener(type, listener) {
      const group = listeners.get(type) ?? [];
      group.push(listener);
      listeners.set(type, group);
    },
    removeEventListener(type, listener) {
      listeners.set(type, (listeners.get(type) ?? []).filter((candidate) => candidate !== listener));
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 960, height: 540 };
    },
    emit(type, event) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
    }
  };
}

function inputEvent(fields = {}) {
  return {
    button: 0,
    clientX: 0,
    clientY: 0,
    code: "",
    shiftKey: false,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() { this.defaultPrevented = true; },
    stopImmediatePropagation() { this.propagationStopped = true; },
    ...fields
  };
}

test("Trade review routing and input preserve the exact ten-case order", () => {
  assert.equal(review.defaultScenarioId, "offer-locked");
  assert.deepEqual(review.scenarios.map((entry) => entry.id), REVIEW_IDS);
  assert.deepEqual(parseTradeReviewRequest(
    new URLSearchParams("debug=1&review=trade&case=packet-in-transit"),
    review
  ), { active: true, scenarioId: "packet-in-transit" });
  assert.deepEqual(parseTradeReviewRequest(
    new URLSearchParams("debug=1&review=trade&case=unknown"),
    review
  ), { active: true, scenarioId: "offer-locked" });
  assert.equal(parseTradeReviewRequest(new URLSearchParams("review=trade"), review).active, false);

  let state = { active: true, scenarioId: "offer-locked" };
  state = reduceTradeReviewState(state, { type: "PREVIOUS_TRADE_REVIEW_SCENARIO" }, review);
  assert.equal(state.scenarioId, "reset-offer-locked");
  state = reduceTradeReviewState(state, { type: "NEXT_TRADE_REVIEW_SCENARIO" }, review);
  assert.equal(state.scenarioId, "offer-locked");

  const canvas = fakeCanvas();
  const changes = [];
  let resets = 0;
  let active = true;
  const input = createTradeReviewInput({
    canvas,
    isActive: () => active,
    changeScenario: (direction) => changes.push(direction),
    resetScenario: () => { resets += 1; }
  });
  const next = inputEvent({ code: "BracketRight" });
  const previous = inputEvent({ code: "BracketLeft" });
  const reset = inputEvent({ code: "KeyR", shiftKey: true });
  canvas.emit("keydown", next);
  canvas.emit("keydown", previous);
  canvas.emit("keydown", reset);
  assert.deepEqual(changes, [1, -1]);
  assert.equal(resets, 1);
  for (const event of [next, previous, reset]) {
    assert.equal(event.defaultPrevented, true);
    assert.equal(event.propagationStopped, true);
  }
  active = false;
  const inactive = inputEvent({ code: "BracketRight" });
  canvas.emit("keydown", inactive);
  assert.equal(inactive.defaultPrevented, false);
  input.destroy();
  canvas.emit("keydown", inputEvent({ code: "BracketRight" }));
  assert.deepEqual(changes, [1, -1]);
});

test("all ten review cases are real worlds with exact trade status, progress, reward, and reset state", () => {
  const worlds = reviewWorlds();
  const expected = {
    "offer-locked":        [TRADE_STATUSES.LOCKED,          0, false,  0, 0, 3, null, 0],
    "offer-available":     [TRADE_STATUSES.OFFER_AVAILABLE, 240, false, 0, 0, 3, null, 0],
    "contract-accepted":   [TRADE_STATUSES.LOADING,         240, false, 0, 0, 3, 0, 5],
    "station-loading":     [TRADE_STATUSES.LOADING,         240, false, 0, 0, 3, 2, 5],
    "station-ready":       [TRADE_STATUSES.LOADING,         240, true,  0, 0, 3, 4, 5],
    "packet-in-transit":   [TRADE_STATUSES.IN_TRANSIT,      256, false, 15, 0, 3, 0, 5],
    "trade-completed":     [TRADE_STATUSES.COMPLETED,       271, false, 30, 1, 5, 0, 5],
    "insufficient-cargo":  [TRADE_STATUSES.LOADING,         240, false, 0, 0, 3, 3, 5],
    "paused-in-transit":   [TRADE_STATUSES.IN_TRANSIT,      256, true,  15, 0, 3, 0, 5],
    "reset-offer-locked":  [TRADE_STATUSES.LOCKED,          0, false,  0, 0, 3, null, 0]
  };

  assert.deepEqual(Object.keys(worlds), REVIEW_IDS);
  for (const scenarioId of REVIEW_IDS) {
    const world = worlds[scenarioId];
    const [status, tick, paused, progress, standing, circuits, cargo, placementCount] = expected[scenarioId];
    const station = activeTradeStation(world);
    assert.equal(world.trade.review.active, true, scenarioId);
    assert.equal(world.trade.review.scenarioId, scenarioId, scenarioId);
    assert.equal(world.trade.status, status, scenarioId);
    assert.equal(world.clock.tick, tick, scenarioId);
    assert.equal(world.clock.paused, paused, scenarioId);
    assert.equal(world.trade.summary.packetProgressTicks, progress, scenarioId);
    assert.equal(world.trade.summary.packetDurationTicks, 30, scenarioId);
    assert.equal(world.trade.summary.standing, standing, scenarioId);
    assert.equal(resourceQuantity(world, "circuits"), circuits, scenarioId);
    assert.equal(world.placements.length, placementCount, scenarioId);
    assert.equal(station ? inventoryQuantity(station.machineState.inventories.cargo, "metal-plates") : null,
      cargo, scenarioId);
    assert.equal(auditLogisticsConservation(world).conserved, true, scenarioId);
  }

  const completed = worlds["trade-completed"];
  assert.equal(completed.trade.completionCount, 1);
  assert.equal(completed.transactions.filter((entry) => entry.type === "trade-reward").length, 1);
  assert.equal(completed.transactions.at(-1).grants[0].quantity, 2);
  const reset = worlds["reset-offer-locked"];
  assert.deepEqual(reset.transactions, []);
  assert.deepEqual(reset.trade.eventLog, []);
  assert.equal(reset.trade.nextEventSequence, 1);
  assert.equal(reset.trade.nextDispatchSequence, 1);
  assert.equal(reset.foundry.phase, 0);
});

test("review reset reconstructs the selected real scenario exactly", () => {
  const source = reviewWorlds()["paused-in-transit"];
  const restored = resetTradeReviewWorld(source, review);
  assert.deepEqual(restored, source);
});

test("Trade Station frames map every contract state and draw one native integer-aligned frame", async () => {
  const worlds = reviewWorlds();
  const stationAsset = await pngAsset("tradeStation", ASSET_PATHS.tradeStation);
  assert.deepEqual([stationAsset.width, stationAsset.height], [160, 32]);
  const fallbackStation = activeTradeStation(worlds["contract-accepted"]);
  const expectations = [
    ["offer-locked", fallbackStation, 0],
    ["offer-available", fallbackStation, 1],
    ["contract-accepted", activeTradeStation(worlds["contract-accepted"]), 1],
    ["station-loading", activeTradeStation(worlds["station-loading"]), 2],
    ["station-ready", activeTradeStation(worlds["station-ready"]), 3],
    ["packet-in-transit", activeTradeStation(worlds["packet-in-transit"]), 3],
    ["trade-completed", activeTradeStation(worlds["trade-completed"]), 4]
  ];

  for (const [scenarioId, station, expectedFrame] of expectations) {
    const world = worlds[scenarioId];
    assert.equal(tradeStationFrame(world, station), expectedFrame, scenarioId);
    const context = recordingContext();
    assert.equal(drawTradeStation(context, { tradeStation: stationAsset }, { x: 12.75, y: 20.9 }, station, world),
      true, scenarioId);
    assert.deepEqual(context.calls[0].args, [
      expectedFrame * 32, 0, 32, 32,
      12, 20, 32, 32
    ], scenarioId);
    assert.ok(context.calls[0].args.every(Number.isInteger), scenarioId);
  }
  assert.equal(drawTradeStation(recordingContext(), {}, { x: 0, y: 0 }, fallbackStation,
    worlds["contract-accepted"]), false);
});

test("the in-transit packet uses one native 8-pixel frame at an exact integer screen position", async () => {
  const worlds = reviewWorlds();
  const viewState = createViewState(scene);
  const inTransit = worlds["packet-in-transit"];
  assert.deepEqual(tradePacketScreenState(scene, viewState, inTransit), {
    x: 332,
    y: 132,
    frame: 2,
    progressTicks: 15,
    durationTicks: 30
  });
  assert.deepEqual(
    tradePacketScreenState(scene, viewState, worlds["paused-in-transit"]),
    tradePacketScreenState(scene, viewState, inTransit),
    "pause changed packet presentation without a simulation tick"
  );
  assert.equal(tradePacketScreenState(scene, viewState, worlds["station-ready"]), null);
  assert.equal(tradePacketScreenState(scene, viewState, worlds["trade-completed"]), null);

  const packetAsset = await pngAsset("tradePacket", ASSET_PATHS.tradePacket);
  assert.deepEqual([packetAsset.width, packetAsset.height], [32, 8]);
  const context = recordingContext();
  assert.equal(drawTradePacket(context, { tradePacket: packetAsset }, scene, viewState, inTransit), true);
  assert.deepEqual(context.calls[0].args, [16, 0, 8, 8, 332, 132, 8, 8]);
  assert.ok(context.calls[0].args.every(Number.isInteger));
  assert.equal(drawTradePacket(recordingContext(), {}, scene, viewState, inTransit), false);
});

test("Foundry and Trade Station selections expose the exact compact contract lines", () => {
  const worlds = reviewWorlds();
  assert.deepEqual(selectionLines(
    worlds["offer-available"],
    foundryCore(worlds["offer-available"])
  ), [
    "FOUNDRY COMPACT | PHASE 4",
    "POWER 04/04 | ORE 03 PLT 05",
    "4 PLT > 2 CIR +1 | T ACCEPT"
  ]);
  assert.deepEqual(selectionLines(
    worlds["contract-accepted"],
    activeTradeStation(worlds["contract-accepted"])
  ), [
    "TRADE STATION | ID placement-005",
    "ACCEPTED/LOADING | CARGO 00/04 PLT",
    "INPUT WEST | PLATES ONLY"
  ]);
  assert.deepEqual(selectionLines(
    worlds["station-ready"],
    activeTradeStation(worlds["station-ready"])
  ).slice(1), [
    "ACCEPTED/LOADING | CARGO 04/04 PLT",
    "READY TO DISPATCH"
  ]);
  assert.deepEqual(selectionLines(
    worlds["packet-in-transit"],
    activeTradeStation(worlds["packet-in-transit"])
  ).slice(1), [
    "IN TRANSIT | CARGO 00/04 PLT",
    "PACKET 15/30"
  ]);
  assert.deepEqual(selectionLines(
    worlds["trade-completed"],
    activeTradeStation(worlds["trade-completed"])
  ).slice(1), [
    "COMPLETED | CARGO 00/04 PLT",
    "DELIVERED | REWARD +2 CIR"
  ]);
  assert.equal(selectionLines(
    worlds["trade-completed"],
    foundryCore(worlds["trade-completed"])
  )[2], "TRADE COMPLETE | STAND 01");
});

test("trade notifications select the newest authoritative event and expire after forty ticks", () => {
  const worlds = reviewWorlds();
  const expected = {
    "offer-locked": null,
    "offer-available": ["TRADE_OFFER_AVAILABLE", "FIXED CONTRACT AVAILABLE"],
    "contract-accepted": ["TRADE_CONTRACT_ACCEPTED", "CONTRACT ACCEPTED"],
    "station-loading": ["TRADE_CONTRACT_ACCEPTED", "CONTRACT ACCEPTED"],
    "station-ready": ["TRADE_CONTRACT_ACCEPTED", "CONTRACT ACCEPTED"],
    "packet-in-transit": ["TRADE_CARGO_DISPATCHED", "FOUR PLATES DISPATCHED"],
    "trade-completed": ["TRADE_CONTRACT_COMPLETED", "TRADE COMPLETE  +2 CIRCUITS"],
    "insufficient-cargo": ["TRADE_CONTRACT_ACCEPTED", "CONTRACT ACCEPTED"],
    "paused-in-transit": ["TRADE_CARGO_DISPATCHED", "FOUR PLATES DISPATCHED"],
    "reset-offer-locked": null
  };
  for (const scenarioId of REVIEW_IDS) {
    const notification = currentTradeNotification(worlds[scenarioId]);
    assert.deepEqual(notification ? [notification.eventType, notification.text] : null,
      expected[scenarioId], scenarioId);
  }
  const transit = worlds["packet-in-transit"];
  const expired = { ...transit, clock: { ...transit.clock, tick: transit.trade.dispatchedTick + 40 } };
  assert.equal(currentTradeNotification(expired), null);
});

test("T and contract-area click accept only an eligible selected Foundry offer and consume only success", () => {
  const worlds = reviewWorlds();
  let world = worlds["offer-available"];
  let selectedInfo = { building: foundryCore(world) };
  let buildMenuOpen = false;
  let reviewActive = false;
  let acceptCalls = 0;
  const canvas = fakeCanvas();
  const input = createTradeInput({
    canvas,
    getWorld: () => world,
    getSelectedInfo: () => selectedInfo,
    isBuildMenuOpen: () => buildMenuOpen,
    isReviewActive: () => reviewActive,
    accept: () => { acceptCalls += 1; }
  });

  assert.equal(canAcceptSelectedFoundryContract(world, selectedInfo), true);
  assert.equal(canAcceptSelectedFoundryContract(worlds["offer-locked"], selectedInfo), false);
  assert.equal(canAcceptSelectedFoundryContract(world, {
    building: { ...selectedInfo.building, ownerId: "PLAYER" }
  }), false);

  const key = inputEvent({ code: "KeyT" });
  canvas.emit("keydown", key);
  assert.equal(acceptCalls, 1);
  assert.equal(key.defaultPrevented, true);
  assert.equal(key.propagationStopped, true);

  buildMenuOpen = true;
  const menuKey = inputEvent({ code: "KeyT" });
  canvas.emit("keydown", menuKey);
  assert.equal(acceptCalls, 1);
  assert.equal(menuKey.defaultPrevented, false);
  buildMenuOpen = false;

  reviewActive = true;
  const reviewKey = inputEvent({ code: "KeyT" });
  canvas.emit("keydown", reviewKey);
  assert.equal(acceptCalls, 1);
  assert.equal(reviewKey.defaultPrevented, false);
  reviewActive = false;

  selectedInfo = { building: activeTradeStation(worlds["contract-accepted"]) };
  const playerKey = inputEvent({ code: "KeyT" });
  canvas.emit("keydown", playerKey);
  assert.equal(acceptCalls, 1);
  assert.equal(playerKey.defaultPrevented, false);
  selectedInfo = { building: foundryCore(world) };

  const outside = inputEvent({ button: 0, clientX: 800, clientY: 440 });
  canvas.emit("click", outside);
  assert.equal(acceptCalls, 1);
  assert.equal(outside.defaultPrevented, false);
  const rightClick = inputEvent({ button: 2, clientX: 40, clientY: 440 });
  canvas.emit("click", rightClick);
  assert.equal(acceptCalls, 1);
  assert.equal(rightClick.defaultPrevented, false);

  const inside = inputEvent({ button: 0, clientX: 40, clientY: 440 });
  canvas.emit("click", inside);
  assert.equal(acceptCalls, 2);
  assert.equal(inside.defaultPrevented, true);
  assert.equal(inside.propagationStopped, true);

  world = worlds["contract-accepted"];
  const unavailable = inputEvent({ code: "KeyT" });
  canvas.emit("keydown", unavailable);
  assert.equal(acceptCalls, 2);
  assert.equal(unavailable.defaultPrevented, false);
  input.destroy();
  canvas.emit("keydown", inputEvent({ code: "KeyT" }));
  assert.equal(acceptCalls, 2);
});
