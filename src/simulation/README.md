# Simulation boundary

This folder owns deterministic game rules. Its modules do not read the DOM or Canvas, play audio, or query real-world time. Rendering receives read-only state for display, and interface code translates player input into simulation commands.

## Canonical ordinary start

Ordinary play contains only the player Headquarters, open construction space, one unused claimable iron deposit, the approved Foundry phase-0 base and Meridian structures, and the starting player construction ledger:

- Biomass 8
- Iron Ore 0
- Metal Plates 48
- Circuits 3

There is no player Generator, Extractor, Smelter, Storage, Conveyor, or Trade Station. Initial player power is 0 used / 0 capacity. Placing the first player Generator changes only the `PLAYER` pool to 0/4. The Foundry begins separately in phase 0 with its headquarters/core, 4-capacity power pool, and owner-local capacity-8 stockpile containing 2 Iron Ore and 1 Metal Plate. The fixed trade begins `LOCKED` with zero standing and no events. Meridian begins `MONITORING` with no observed trade completion, response schedule, detected tick, or Research event. Warnings begin exact `CALM` with null observed Research/deadline sources, fixed `scheduledStartTick: 4200`, a null current stage, empty completed-stage and event arrays, and event sequence 1. Finale state begins exact `DORMANT` at tick 0, with null source warning/current stage/gameplay-stop/destruction/ending ticks, empty completed-stage and event arrays, `terminal` false, and `nextEventSequence` 1. The earlier authored player-machine composition is retained only by development/review fixtures.

The Milestone 14 opening screen is presentation state outside this folder. While it is visible, the frame adapter supplies no ordinary advancement. Choosing New Game reconstructs this exact tick-0 state before play; the objective line and its hidden flag also remain presentation-only.

## Fixed simulation clock

Simulation state stores an integer tick count. One tick represents 100 ms, giving a fixed rate of 10 ticks per simulation second. Core production processors receive ordered ticks; they never inspect browser timestamps or monitor refresh rate.

The browser-facing frame adapter clamps each incoming frame delta to 250 ms before applying pause, 1×, or 2× speed and feeding the fixed-step accumulator. Pause produces no ticks. Speed changes alter how quickly ticks are scheduled, not what a tick does. Camera and interface updates remain outside this pause boundary. Elapsed HUD time derives from the integer tick count. The Foundry phase processor, fixed trade packet, Research response, warning processor, and finale processor receive each exact tick in order. The finale applies strict transitions at ticks 4660, 4680, 4700, 4715, 4720, 4724, and 4730. Normal gameplay processors remain active through 4719 and stop exactly after processing `IMPACT` at 4720; only catastrophe-state advancement may continue to the terminal ending.

Development reset and ordinary restart restore tick 0, 1× speed, and an unpaused clock. Presentation preferences are owned outside simulation and may persist.

## Construction ledger

`data/economy.json` remains the authority for starting construction balances, fixed building costs, and basic power supply/demand values:

- Generator: 8 Metal Plates, 6 Biomass, 2 Circuits; supplies 4 power.
- Extractor: 8 Metal Plates, 1 Circuit; demands 2 power.
- Smelter: 8 Metal Plates; demands 2 power.
- Storage: 6 Metal Plates; requires no power.
- Conveyor: 1 Metal Plate; requires no power.
- Trade Station: 4 Metal Plates; requires no power.

`resource-ledger.js` validates the authored resource order, evaluates affordability, makes immutable full-cost deductions, assigns ordered transaction IDs, and restores the opening ledger. `building-placement.js` combines spatial and affordability validation, so one successful confirmation creates both the placement and its construction transaction. Any failed confirmation returns the original world state unchanged. The finished prototype has one required processing line and no demolition/refund system, so `building-placement.js` also rejects a second player Smelter or second player Storage before spending or allocating an ID. This is a narrow progression-safety rule, not a reusable building-cap system.

`power-allocation.js` processes stable IDs independently within the canonical owner order `PLAYER`, `FOUNDRY`, and `MERIDIAN`. It gives each same-owner machine either its full demand or none and reports `POWERED`, `UNPOWERED`, or `NOT REQUIRED`. The existing player `power` value is a compatibility projection of `powerByOwner.PLAYER`; Foundry supply/demand lives only in `powerByOwner.FOUNDRY` and cannot satisfy player demand.

## Local bounded inventories

Machine-local inventories and the player construction ledger are separate. Every inventory retains an `ownerId`, and a production processor may mutate only local state owned by the same structure/process. Produced Ore and Plates never enter the player construction ledger automatically. Foundry inventories and production never change player balances or local quantities.

The reusable bounded-inventory model stores resource ID, current integer quantity, maximum capacity, and available space. Insertions and removals are atomic: a complete requested quantity succeeds, or the operation returns the original state with no partial mutation. Serialization preserves stable resource order for deterministic tests and reset.

Storage applies the same atomic rules across its data-approved transferable resources while enforcing one total capacity of 32 units.

## Production processors

### Iron Extractor

- Requires 2 allocated power.
- Advances only while fully powered and its output has room.
- Completes a cycle after 20 powered ticks and inserts exactly 1 Iron Ore.
- Owns one capacity-8 Iron Ore output buffer.
- Stops at capacity and resumes when local space becomes available.
- Operational states: `RUNNING`, `UNPOWERED`, `BLOCKED OUTPUT`, and `IDLE` when applicable.

### Smelter

- Requires 2 allocated power.
- Owns a capacity-8 Iron Ore input buffer and a capacity-8 Metal Plate output buffer.
- Starts only with at least 2 Iron Ore and room for the complete 1-Plate output.
- Atomically removes exactly 2 Iron Ore when a cycle begins.
- Completes after 30 powered ticks and atomically inserts exactly 1 Metal Plate.
- Preserves partial cycle progress while unpowered and resumes without duplicate output or lost work.
- Operational states: `RUNNING`, `STARVED INPUT`, `BLOCKED OUTPUT`, `UNPOWERED`, and `IDLE` when applicable.

### Storage, Generator, Conveyor, and Trade Station

- Storage has total capacity 32 and reports `EMPTY`, `PARTIALLY FILLED`, or `FULL`.
- Generator supplies 4 power, reports `ONLINE`, and owns no fuel inventory.
- Conveyor stores one owner, one cardinal direction, and at most one same-owner physical `iron-ore` or `metal-plates` item. It requires no power.
- Trade Station stores one `PLAYER` owner and a capacity-4 cargo inventory that accepts only `metal-plates` through logistics. It reports ordinary cargo fill state separately from the contract state and requires no power.

Power state and operational state remain separate fields. The selected-building HUD reads these fields, integer cycle progress, and local quantities; it does not maintain duplicate simulation state.

## Directional logistics

### Direction and placement state

Stable direction IDs are `NORTH`, `EAST`, `SOUTH`, and `WEST`. Beginning a Conveyor-placement session initializes `EAST`. Clockwise rotation is `NORTH → EAST → SOUTH → WEST → NORTH`; counterclockwise rotation is the reverse. `R` issues the clockwise command and `Shift+R` the counterclockwise command only for active Conveyor placement; that context takes priority over the development reset shortcut. Repeated placements keep the active direction, and each placed Conveyor permanently records it. Ending and beginning a new session or performing ordinary reset restores placement direction `EAST`.

Buildings do not rotate. Each Conveyor keeps one `ownerId`, one item slot, optional current item, integer movement progress, and operational state. An item record includes its owner, an owner-specific deterministic item ID, resource ID, current Conveyor ID or source location, and movement progress. Only `iron-ore` and `metal-plates` are valid physical logistics resources. Transfer intention creation and atomic application reject any source, item, Conveyor, machine, or destination whose owners do not match.

### Fixed ports

All relative coordinates use the upper-left anchor of a 2 × 2 building:

| Port | Building-side tile | External target tile | Resource rule |
|---|---:|---:|---|
| Extractor output | `(+1,+1)` | `(+2,+1)` | Exports `iron-ore` |
| Smelter input | `(0,+1)` | `(-1,+1)` | Accepts `iron-ore` |
| Smelter output | `(+1,+1)` | `(+2,+1)` | Exports `metal-plates` |
| Storage input | `(0,+1)` | `(-1,+1)` | Accepts `iron-ore` or `metal-plates` |
| Storage output | `(+1,+1)` | `(+2,+1)` | Exports `metal-plates` |
| Trade Station input | `(0,+1)` | `(-1,+1)` | Accepts `metal-plates` |

Generator and Headquarters have no item ports. Direct machine adjacency and non-port sides never transfer. A machine output requires an accepting Conveyor on its external target. A machine input requires a completed item on the Conveyor occupying its external target, with that Conveyor pointing into the building-side tile; the current west inputs therefore require an `EAST` delivery direction.

### Movement and transfer arbitration

Crossing one Conveyor tile requires exactly 10 simulation ticks. Authoritative progress is integer simulation state. Rendering may interpolate a visual position, but cannot mutate progress and must quantize the final Canvas coordinates to whole internal pixels.

Every tick resolves logistics in two phases:

1. Inspect one immutable snapshot and emit all eligible transfer intentions.
2. Sort contenders by stable source ID, accept at most one intention per destination, and atomically apply accepted source removals and destination insertions.

No destination is mutated while sources are scanned. If multiple sources target one destination, only the lowest source ID succeeds; every losing source retains its item and progress. This prevents scan-order outcomes, duplication, loss, and partial transfer.

- Extractor offers exactly one Ore from its output buffer only to an available Conveyor at `(+2,+1)`.
- Smelter offers exactly one Plate from its output buffer only to an available Conveyor at `(+2,+1)`.
- A completed Conveyor item may enter an empty Conveyor in its stored direction. The destination Conveyor's independent direction controls its next move, allowing corners.
- A Conveyor may deliver Ore only to the Smelter's west input when capacity exists.
- A Conveyor may deliver Ore or Plates only to Storage's west input when total capacity exists.
- Storage may offer one Plate only through its east output to an available same-owner Conveyor.
- A Conveyor may deliver a player-owned Plate only to the Trade Station's west input while its capacity-4 cargo inventory has room.

Occupied Conveyors and full valid destinations retain the source item and report `BLOCKED`. Wrong resources, owners, sides, missing destinations, or terrain that is not a valid target retain the item and report `INVALID OUTPUT`. There is no deletion, rerouting, direct/manual/global transfer, or construction-ledger mutation except the explicit two-Circuit reward after a completed contract.

Conveyor operational states are `EMPTY`, `WAITING FOR INPUT`, `MOVING ORE`, `MOVING PLATE`, `BLOCKED`, and `INVALID OUTPUT`. `EMPTY` has no item or recognized upstream source; `WAITING FOR INPUT` is empty with a valid upstream source that has not offered an item. Moving states have an item below 10 ticks. `BLOCKED` has a completed item and valid but unavailable destination. `INVALID OUTPUT` has a completed item with no valid target, wrong owner/building side, blocked terrain, or rejected resource. Selection reads deterministic ID, direction, current item or empty slot, 0–10 progress, target classification, and state directly from simulation.

### Ownership-separated conservation audit

The development audit reconciles quantities independently for each owner without appearing in ordinary play:

- Ore: initial local Ore + Extractor output = Ore in machine buffers + Ore on Conveyors + Ore in Storage + Ore consumed by Smelter cycles.
- Plates: initial local Plates + completed Smelter output = Plates in machine buffers + Plates on Conveyors + Plates in Storage + Plates in Trade Station cargo + Plates recorded as externally removed by dispatch.

Recipe counters, production counters, owner-specific stable item IDs, serialized owner/location fields, and `externalRemoved` dispatch counters make duplication or loss detectable. `PLAYER` and `FOUNDRY` receive separate Ore/Plate equations; totals are never pooled across them. The player construction ledger is deliberately excluded from this audit; only the separate successful contract completion may grant its fixed two-Circuit reward through the ledger's atomic transaction path.

## Foundry Compact scripted expansion

`data/foundry.json` is authoritative for the faction identity, timing modes, five phase definitions, phase-0 economy, territory, six reserved sites, construction durations, fallback behavior, and three-Plate trade-readiness threshold. `foundry.js` owns the deterministic state machine and event log; rendering reads this state and never initiates construction, production, annexing, or phase changes.

Stable owner IDs are exactly `PLAYER`, `FOUNDRY`, and `MERIDIAN`. Foundry expansion structures use their own `foundry-structure-*` sequence, physical items use their own Foundry item sequence, and faction events use their own deterministic event sequence. None consumes the player's placement, item, transaction, inventory, audit, or power state.

### Territory and reserved sites

The fixed Foundry base territory is authored as row ranges:

- y=7: x=26–31
- y=8: x=25–29 and x=31
- y=9: x=25–31
- y=10: x=30–31
- y=11–12: x=22–31

The export-yard annex at x=30–31/y=13–14 is reserved from tick 0 so player placement cannot block it, but it is not visibly claimed until phase 3. `foundryTerritoryAt` and player placement validation return `FACTION TERRITORY — FOUNDRY` for protected tiles. Territory is otherwise static during Milestone 09.

Every site is fixed data and uses `WAIT_FOR_CLEAR_SITE`; an unavailable site becomes blocked and retries at the same anchor. It is never moved, procedurally replaced, or allowed to overwrite/delete a player structure.

| Site ID | Phase | Anchor | Footprint/direction | Ordinary duration |
|---|---:|---:|---|---:|
| `foundry-extractor` | 1 | `(22,11)` | 2 × 2; Foundry Ore node `(23,12)` | 40 ticks |
| `foundry-ore-belt` | 1 | `(24,12)` | 1 × 1; `EAST` | 20 ticks |
| `foundry-smelter` | 2 | `(25,11)` | 2 × 2 | 60 ticks |
| `foundry-plate-belt` | 2 | `(27,12)` | 1 × 1; `EAST` | 20 ticks |
| `foundry-storage` | 3 | `(28,11)` | 2 × 2 | 60 ticks |
| `foundry-export-annex` | 3 | `(30,13)` | 2 × 2 | 80 ticks |

### Phases, triggers, and economy

| Phase | Ordinary trigger | Accelerated trigger | State change |
|---|---:|---:|---|
| 0 `CORE_ONLINE` | Initial state | Initial state | Base core, 4 Foundry power, local stockpile |
| 1 `EXTRACTION_EXPANSION` | Tick 450 | Tick 10 | Start Extractor and Ore Conveyor |
| 2 `PROCESSING_EXPANSION` | Tick 1050 | Tick 60 | Start Smelter and Plate Conveyor |
| 3 `STORAGE_AND_ANNEX` | Tick 1800 | Tick 140 | Start Storage and export-yard annex |
| 4 `TRADE_READY` | Tick ≥2400 plus Foundry Storage ≥3 Metal Plates | Tick ≥240 plus the same threshold | Set readiness and emit the signal once |

Accelerated mode overrides each construction duration to 10 ticks. Ordinary mode uses each site's tabled duration. Phase triggers depend only on authoritative ticks and owner-local storage, so pausing produces no progress and 1×/2× reach identical state at the same tick.

The phase-0 Foundry supply is 4. Once active, its Extractor and Smelter each demand 2, yielding an owner-local 4/4 production line. The Extractor, bounded inventories, Smelter recipe, directional one-slot Conveyors, physical Ore/Plate items, Storage, atomic transfer, and conservation counters reuse the general simulation architecture. Foundry state does not own a player-style construction wallet.

Phase 3 completes one non-hostile predefined export-yard annex. Its completion records the annex event and may surface `FOUNDRY ANNEX: EXPORT YARD ONLINE`; it has no combat, diplomacy, or dynamic-territory consequence. Phase 4 emits only `FOUNDRY_TRADE_READY`. The separate Milestone 10 trade processor consumes that authoritative event to expose its one fixed offer; Foundry expansion itself still does not reserve/remove player goods, grant Circuits, or change standing.

### Faction event log

The Foundry event log is authoritative simulation state. Each entry has a monotonic deterministic event ID, exact simulation tick, `FOUNDRY` faction ID, event type, and relevant site/structure ID when applicable. Each of these types may occur at most once per run:

- `FOUNDRY_CORE_ONLINE`
- `FOUNDRY_EXTRACTION_STARTED`
- `FOUNDRY_PROCESSING_STARTED`
- `FOUNDRY_ANNEX_COMPLETED`
- `FOUNDRY_TRADE_READY`

The ordinary clear-site event schedule is: Core Online at tick 1, Extraction Started at tick 450, Processing Started at tick 1050, and Annex Completed at tick 1880. Accelerated review uses ticks 1, 10, 60, and 150 for those same entries. Trade Ready occurs at the first tick at or after the mode's minimum (2400 ordinary; 240 accelerated) for which Foundry Storage has at least 3 Metal Plates. A blocked approved site delays only its site-dependent completion event; it cannot duplicate an event or change the authored anchor.

The UI may derive temporary notifications from these records, but presentation does not own or duplicate event authority. Reset clears the expansion log and restores its initial deterministic sequence; the core event is emitted again at tick 1 through the normal phase-0 path.

## Fixed one-shot Foundry trade

`data/trade.json` is authoritative for the prototype's only contract. `trade.js` owns its pure deterministic state machine and event log; `trade-world.js` connects that state to the Foundry event log, one player Trade Station, the player construction ledger, and owner-separated logistics without adding DOM, Canvas, audio, or real-time dependencies.

The normalized data must contain exactly one `foundry-plates-01` contract with these fixed terms:

- Unlock signal: `FOUNDRY_TRADE_READY` from owner `FOUNDRY`.
- Station: one `PLAYER`-owned `trade-station` with a capacity-4 `metal-plates` cargo inventory.
- Required cargo: exactly 4 Metal Plates.
- Reward: exactly 2 Circuits granted to the player construction ledger.
- Standing: exactly +1 for Foundry, from the initial value 0. This is a story/progression variable only, not currency, price, construction state, power/production input, discount, AI driver, or general diplomacy system.
- Transit: exactly 30 processed simulation ticks.
- Completion limit: one.

The authoritative status sequence is `LOCKED` → `OFFER_AVAILABLE` → `ACCEPTED/LOADING` → `IN_TRANSIT` → `COMPLETED`. Synchronization while locked scans the simulation-owned Foundry log for the matching readiness event. A wrong-owner or merely similar presentation message cannot unlock the offer. `OFFER_AVAILABLE` does not unlock the Trade Station. Acceptance is an explicit command and is idempotent; it changes no inventory and unlocks placement of exactly one player Trade Station during `ACCEPTED/LOADING`. Placement rejects the Station before acceptance, after dispatch or completion, and whenever the unique station already exists.

While loading, the processor reads only the active player's Trade Station cargo inventory. Missing station cargo, fewer than 4 Plates, a wrong owner, or a wrong resource leaves trade and inventory unchanged with a stable failure reason. Once 4 or more valid cargo units are available, the trade core emits one exact four-Plate removal intention. `trade-world.js` applies that removal atomically to the matching station, records the quantity as an audited external logistics removal, and returns a matching result before dispatch can begin. A rejected or mismatched result cannot advance the contract.

Successful removal records one dispatch, sets `dispatchedTick`, derives `arrivalTick = dispatchedTick + 30`, and enters `IN_TRANSIT`. No processed tick means no progress. At the first processed tick at or beyond arrival, completion uses the resource ledger's atomic grant path to add exactly 2 Circuits, records one reward transaction, increments Foundry standing to 1, and sets completion count to 1. Repeated ticks, acceptance, removal results, or dispatch requests cannot spend cargo or grant reward twice.

The deterministic trade event types are:

- `TRADE_OFFER_AVAILABLE`
- `TRADE_CONTRACT_ACCEPTED`
- `TRADE_CARGO_DISPATCHED`
- `TRADE_CONTRACT_COMPLETED`

Each event has one monotonic trade-event ID, exact tick, contract/faction identity, and relevant station, removal-intention, or reward-transaction reference. Trade IDs are separate from Foundry faction-event IDs, physical item IDs, and player placement IDs.

Reset reconstructs the normalized contract at `LOCKED`, clears offered/accepted/dispatched/arrival/completed ticks, pending removal, completed dispatch, reward reference, standing, completion count, event log, and deterministic trade sequences. The surrounding ordinary world reset separately removes the session Trade Station, cargo, Conveyors, and reward transaction and restores the starting construction ledger.

There is intentionally no contract list, price calculation, currency, negotiation, repeatability, second offer, autonomous merchant behavior, or market simulation.

## Meridian Research response

`data/research.json` is authoritative for the single Milestone 11 Research response. `research.js` owns the pure deterministic state machine and event sequence; `research-world.js` validates the canonical trade completion and connects it to the ordinary world without adding DOM, Canvas, audio, or real-time dependencies.

Initial Research state is exactly:

- Owner `MERIDIAN`, display name `Meridian Research Directorate`.
- Status `MONITORING` at tick 0.
- `sourceTradeCompletion`, `scheduledResponseTick`, and `detectedTick` null.
- Empty Research event log and `nextEventSequence` 1.

The world adapter exposes a prerequisite only when trade status is `COMPLETED`, contract ID is `foundry-plates-01`, completion count is exactly 1, `completedTick` is a non-negative integer, and the trade log contains exactly one `TRADE_CONTRACT_COMPLETED` entry for `FOUNDRY` at that same tick. Incomplete state, wrong owner, wrong contract, duplicate or missing matching events, similar UI text, and Foundry standing alone are ignored.

When that canonical completion is first observed, the response tick is:

`max(3600, trade completed tick + 20)`

Without the completion, Research remains `MONITORING` indefinitely. An early completion waits until tick 3600; a late completion waits exactly 20 ticks. The source completion cannot change after observation. Since advancement receives processed simulation ticks only, pause freezes it and 1×/2× reach identical state at the same tick.

At the response tick, status changes once to `UNUSUAL_READING`, `detectedTick` records the scheduled tick, and one event is appended:

- ID `research-event-001` on the first run.
- Type `MERIDIAN_ANOMALY_DETECTED`.
- Faction `MERIDIAN`.
- Exact response tick, source contract ID, source trade-event ID, and source completed tick.

Repeated processing cannot append another event or advance `nextEventSequence` again. The adapter returns a world with only its `research` field changed; resources, transactions, Foundry standing, structures, power, production, logistics, cargo, trade state, and faction expansion remain byte-for-byte equivalent at this boundary. Standing therefore unlocks or modifies nothing in Milestone 11.

Reset reconstructs exact tick-0 `MONITORING`, clears the observed source, schedule, detection, and event log, and restores `nextEventSequence` 1. Warning escalation remains a separate simulation module; presentation, audio, asteroid, destruction, ending, and restart do not belong to the Research module.

## Pre-catastrophe warning state

`data/warnings.json` is authoritative for the completed Milestone 12 warning state. `warnings.js` owns its pure deterministic state/event sequence and `warnings-world.js` validates the canonical Research source without adding DOM, Canvas, audio, or real-time dependencies.

Initial warning state is exact `CALM`: tick 0; null `sourceResearchDetection`, null `sourceDeadlineTick`, fixed `scheduledStartTick: 4200`, and null `currentStageId`; empty `completedStageIds` and event log; `nextEventSequence` 1. The internally consistent Meridian `UNUSUAL_READING` / `MERIDIAN_ANOMALY_DETECTED` source derived from `foundry-plates-01` is retained when observed by tick 4200. Otherwise the ordinary release selects `sourceDeadlineTick: 4200` at that boundary. It does not create or change Research/trade state. Later stages follow at offsets 150, 300, and 450:

| Canonical tick/time | Stage | Event |
|---:|---|---|
| 4200 / 07:00 | `SENSOR_PULSE` | `WARNING_SENSOR_PULSE` |
| 4350 / 07:15 | `SKY_SHIFT` | `WARNING_SKY_SHIFT` |
| 4500 / 07:30 | `SHADOW_PASS` | `WARNING_SHADOW_PASS` |
| 4650 / 07:45 | `SIGNAL_BREAKUP` | `WARNING_SIGNAL_BREAKUP` |

Each event occurs once with a deterministic ID. Canonical progression events retain full Research/trade provenance; deadline-fallback events retain only the fixed deadline and never pretend the contract or Research response occurred. Missing, late, or malformed Research therefore cannot bypass or move the release catastrophe. Warning advancement changes only the warning field; it cannot mutate economy, map, trade, Research, faction, objectives, or AI state. Reset reconstructs exact initial `CALM` with its fixed future schedule and no active source. Reduced flash, reduced motion, and volume are presentation preferences and must never enter this state machine.

## Canonical release catastrophe boundary

The simulation contract established in Milestone 13 and locked for the Milestone 14 release is fixed: existing `SIGNAL_BREAKUP` 4650; `ASTEROID_VISIBLE` 4660; `INCOMING_CONFIRMED` 4680; `SYSTEM_FAILURE` 4700; `NEAR_IMPACT` 4715; `IMPACT` 4720; `DESTROYED` 4724; and `ENDING` 4730. These ticks do not wait for player objectives.

Before impact, the catastrophe processor may change only its own state/event log; all normal gameplay processors and commands continue through tick 4719. Processing `IMPACT` exactly once at 4720 freezes placement, production, logistics, faction, trade, Research, warning, and ordinary player-command processing. The catastrophe state alone may then reach `DESTROYED` and `ENDING`. No gameplay mutation is valid after impact.

The ending restart is a clean-new-game reconstruction, not a story loop. It must restore every world/story module and deterministic sequence to the canonical opening state, including catastrophe state, while leaving presentation preferences outside simulation. No retained knowledge, trust, persuasion, defense, alternate-timeline, branching-dialogue, alternate-ending, or post-impact state belongs in this module. A possible future time-loop version requires separate approval and is not promised.

## Development review separation

Every review described below requires the development build and explicit `?debug=1`. Review modules and `*-review.json` data are excluded from `dist/`; the production entry has no review query/input path or debug snapshot. These fixtures exercise the real simulation and Canvas presentation in development without becoming release state.

### Development trade review

`?debug=1&review=trade&case=<id>` uses the real accelerated Foundry signal, placement world, Storage output, Conveyors, Trade Station cargo, contract processor, packet timing, construction ledger, standing, reset, and Canvas presentation. Supported IDs are:

- `offer-locked`
- `offer-available`
- `contract-accepted`
- `station-loading`
- `station-ready`
- `packet-in-transit`
- `trade-completed`
- `insufficient-cargo`
- `paused-in-transit`
- `reset-offer-locked`

`[` and `]` cycle the deterministic cases. Review reset restores the selected case, including Foundry readiness, acceptance, physical Plate/cargo quantities, optional Conveyor item/progress, packet progress, clock pause, reward, standing, events, and IDs. Review seeds are authoritative simulation records, not decorative cargo or packet art.

### Development Research review

`?debug=1&review=research&case=<id>` uses the real Research state machine, authoritative clock shape, sensor/status presentation, notification, and reset boundary. Supported IDs are:

- `monitoring`
- `waiting-for-trade`
- `scheduled-response`
- `unusual-reading`
- `paused-before-detection`
- `late-trade-response`
- `reset`

`[` and `]` cycle the deterministic cases. Review reset restores the selected case exactly, including tick, pause, source completion, scheduled response, status, event log, and Research event sequence. Review prerequisites are deterministic simulation records, not decorative message triggers; they do not grant rewards, standing, structures, or broader faction behavior.

### Development warning review

`?debug=1&review=warnings&case=<id>` uses the real Research prerequisite, warning state machine, clock, event provenance, renderer, options, audio controller, and reset boundary. Supported IDs are `calm`, `awaiting-warning`, `sensor-pulse`, `sky-shift`, `shadow-pass`, `signal-breakup`, `paused-before-shadow`, and `reset`. `[` and `]` cycle cases; `Shift+R` restores the selected fixture. Awaiting/stage/paused cases are frozen for stable visual verification, and their seeds do not grant trade rewards or mutate resources, structures, standing, or faction economies.

### Development finale review

`?debug=1&review=finale&case=<id>` uses the real canonical Research prerequisite, completed warning chain, finale state machine, clock, provenance, renderer, options, finale audio controller, and reset boundary. Supported IDs are `asteroid-visible`, `incoming-confirmed`, `near-impact`, `impact`, `destroyed`, `ending`, `ending-reduced-motion`, and `ending-reduced-flash`. All eight are frozen at their exact authored ticks. `[` and `]` cycle cases; `Shift+R` reconstructs the selected fixture with the same deterministic IDs and presentation-only override. Reduced motion and reduced flash never enter simulation state.

`?debug=1&acceptance=finale` is a debug-only continuous acceptance route. It begins from the canonical real `ASTEROID_VISIBLE` state at tick 4660, removes review metadata, unpauses the ordinary clock, and advances through the real processors to `ENDING`. Its Enter action calls the normal clean-new-game restart handler. It is verification infrastructure, not an ordinary-play shortcut, alternate simulation, or second renderer.

### Development Foundry review

`?debug=1&review=foundry&case=<id>` loads the real Foundry state machine, clock, ownership, power, production, logistics, event log, audit, and Canvas presentation. Supported IDs are:

- `phase-0-core`
- `construction-site-active`
- `phase-1-extraction`
- `phase-2-processing`
- `ore-moving`
- `phase-3-annex`
- `storage-receiving-plates`
- `phase-4-trade-ready`
- `paused-mid-construction`
- `reset-phase-0`

`[` and `]` cycle the deterministic cases. Review seeds are authoritative owner-stamped machine/item state, not decorative movement. Review reset restores the selected case exactly, including Foundry timing mode, phase, sites, structures, power, inventories, items, events, IDs, tick, pause/speed state, and default Conveyor direction.

### Development production review

`?debug=1&review=production&case=<id>` loads the real simulation and Canvas with an isolated deterministic fixture. Supported IDs are:

- `extractor-empty`
- `extractor-nearly-full`
- `smelter-starved`
- `smelter-running`
- `smelter-output-full`
- `machine-unpowered`
- `storage-partial`

Review fixtures may seed local inventories and power assignments solely for verification. They do not expose a direct, manual, or global transfer shortcut. Review reset restores the chosen fixture's tick-0 snapshot; the complete ordinary clean-restart contract is specified below.

### Development logistics review

`?debug=1&review=logistics&case=<id>` loads the real fixed clock, production, ports, one-slot items, transfer pipeline, audit, and Canvas presentation. Supported IDs are:

- `straight-eastbound`
- `northbound-line`
- `corner-path`
- `extractor-output`
- `conveyor-to-smelter`
- `smelter-to-storage`
- `blocked-destination`
- `full-smelter-input`
- `full-storage`
- `invalid-resource-smelter`
- `two-sources-one-destination`
- `complete-chain`

Logistics-review reset restores the selected scenario's deterministic items, inventories, belt progress, audit counters, IDs, clock, speed, power, and placement direction.

Ordinary development reset restores Headquarters-only player play, starting construction balances, no player session buildings, Trade Station, Conveyors, cargo, packet, or physical items, empty player machine inventories/progress, initial player building/item/transaction IDs and audit counters, the unused player deposit, `EAST` placement direction, tick 0/`00:00`, 1×, unpaused, and player power 0/0. It also restores Foundry phase 0, the original Foundry base structures, initial owner-local 4-power pool and stockpile, no expansion structures/items, empty expansion-event log, and initial Foundry structure/item/event IDs. The fixed contract returns to `LOCKED` with zero standing/completions, no offer acceptance, pending removal, dispatch, reward reference, or trade events, and initial trade sequences. Meridian's structures remain authored in place while Research state returns to exact `MONITORING`, null source/schedule/detection fields, an empty event log, and `nextEventSequence` 1. Warnings return to exact `CALM`, null observed Research/deadline sources, fixed scheduled tick 4200, null current stage, empty completed-stage/event arrays, and event sequence 1. Finale returns to exact `DORMANT`, null source/current/terminal-boundary fields, empty completed-stage/event arrays, `terminal` false, and event sequence 1. The ending screen's restart uses this clean reconstruction; it preserves no world or story state. Presentation preferences may persist because they are not simulation fields.

## Current boundary and exclusions

Milestone 14 is the finished single-playthrough MVP release-candidate boundary. Its opening, controls, objectives, pause/restart menu, accessibility controls, release builder, and development/release separation remain outside deterministic world state. The underlying approved simulation path is still the single strict factory-to-trade-to-Research-to-warning-to-catastrophe sequence ending at tick 4730.

The ordinary public-command audit targets actions near ticks 600, 1200, 1800, 2400, and 3000. The certified browser run observed Generator placement at 605, Extractor placement at 1206, a functioning Smelter/Storage route at 1869, contract acceptance at 2409, visible station cargo at 3026, reward at 3078, and detection at 3600 before reaching the exact warning and finale ticks. It completed 2× gameplay in 236.350 seconds; the authored 1× timeline remains `07:53`. None of these audit points are automatic completion or fixture state.

The release does not add a Meridian economy, research technology tree, autonomous Research AI, standing-based unlock, changing prices, currency, negotiation, multiple/repeatable contracts, a general market, autonomous merchant/planning AI, procedural faction construction, hostile territorial expansion, or combat. It also does not add splitters, special merger structures, underground belts, crossings, multiple lanes, drag-to-build paths, building rotation, direct machine-to-machine transfer, player-facing manual transfer, global/invisible proximity transfer, construction-wallet collection beyond the explicit two-Circuit completion reward, Generator fuel, player construction timing, or demolition/refunds.

Automatic/narrative time-loop reset, retained knowledge, trust, persuasion, planetary defense, alternate timelines/endings, branching dialogue, and post-impact progression are excluded from this release rather than deferred implementation tasks. A possible time-loop expansion would be a separately approved future version and is not promised.

`Metal Plates` formally supersedes the old `Iron Plates` wording. `Circuits` is the same prototype resource formerly called `Sensor Components`; no fifth resource was added.
