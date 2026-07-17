# Redirect Loop — Ten-Minute Prototype Specification

## Prototype promise

`Redirect Loop` is a compact top-down factory and economic-simulation game. In one authored run, the player builds a tiny iron industry, watches two rival factions act on their own priorities, trades with the Foundry Compact, helps Meridian identify an anomaly, and witnesses an unavoidable asteroid catastrophe that ends the world.

The release proves one idea: a readable automated economy can make a small world feel alive enough that its loss matters. It is not a general sandbox, a full campaign, a faction-diplomacy game, or a playable time loop.

## Play space and controls

- One small handcrafted map, approximately 40 × 24 tiles. Ordinary play begins with only the player Headquarters, open buildable ground, one unused player-claimable iron patch, roads, and the two compact faction districts. There is no prebuilt player production machinery. Distant ore traces may serve as non-claimable map landmarks without adding production branches.
- One fixed scenario seed so timing and outcomes are easy to test.
- A restrained opening screen contains only the title, subtitle, `NEW GAME`, `CONTROLS`, and `AUDIO / ACCESSIBILITY`. The canonical world remains at tick 0 until `NEW GAME` is chosen.
- Mouse-first controls cover pan, select, place, rotate, confirm, cancel, inspect, and the compact Pause/1×/2× clock controls. Keyboard shortcuts duplicate common actions.
- The pause menu contains only Resume, Controls, Audio/Accessibility, and a confirmed clean-new-game restart. It stops the authoritative clock while open.
- A small optional objective line guides the single run. `G` hides or shows it without entering simulation state. The player can pause, but authored story events use deterministic simulation ticks rather than wall-clock time.

The contextual objective sequence is:

1. `BUILD A BIOMASS GENERATOR`
2. `PLACE AN EXTRACTOR ON THE IRON DEPOSIT`
3. `CONNECT THE EXTRACTOR TO A SMELTER`
4. `ROUTE METAL PLATES TO STORAGE`
5. `MONITOR FOUNDRY TRANSMISSIONS`
6. `SELECT FOUNDRY / PRESS T TO ACCEPT`
7. `ROUTE 4 PLATES TO THE TRADE STATION`
8. `RESPOND TO MERIDIAN`
9. `SENSOR ARRAY ACTIVE`
10. `CONTINUE OPERATIONS`

Every transition reads authoritative structures, inventories, contract state, Research state, or warning state. Presentation remembers only the highest reached objective so guidance cannot regress or complete twice. It never predicts the destruction, and hiding it never changes the game.

## Deterministic simulation time

One authoritative integer clock advances at 10 ticks per simulation second, so each tick represents 100 ms. The browser-facing frame adapter clamps each incoming frame delta to 250 ms before applying the selected speed and adding time to the fixed-step accumulator. Simulation results therefore depend on processed tick count, not monitor refresh rate.

Pause processes no simulation ticks. At 1× and 2×, the same ordered ticks are processed at different real-world rates and produce the same state after the same tick count. Camera movement and pause-menu input remain responsive while paused. `Space` opens the pause menu; `1` selects 1× and `2` selects 2× only while the build menu is closed, leaving its numbered build shortcuts unchanged. Elapsed HUD time is derived from integer ticks. The Foundry expansion, fixed contract's 30-tick packet, Research response, four-stage warning escalation, and finale use this clock. Normal gameplay processors remain active through tick 4719 and stop exactly when `IMPACT` is processed at tick 4720. The catastrophe state may then advance to `DESTROYED` and `ENDING`, but the economy and player-command simulation remain frozen.

## Factory construction and automation

The player places a Biomass Generator, iron extractor, conveyors, smelter, storage building, and trade station. Buildings snap to the tile grid. Power enables production; conveyors move visible item sprites; storage accepts Metal Plate output. Placement is restricted to valid terrain and cannot overlap existing structures. For the 2 × 2 Iron Extractor, the unused player-claimable iron-deposit tile may occur anywhere inside the footprint; confirming placement marks that deposit as used so another extractor cannot claim it. The player patch is reserved against other building types so the introductory chain cannot be blocked permanently.

Only one production chain is playable:

`power → iron extractor → iron ore → conveyor → smelter → metal plates → storage/trade`

There are no belts with multiple lanes, inserters, pipes, fluids, crafting menus, demolition refunds, or production-chain branching in this prototype.

Milestone 08 transfers only visible physical Iron Ore and Metal Plate items through placed Conveyors and fixed building ports. Adjacency alone never transfers items, and there is no global, hidden, proximity-based, direct machine-to-machine, or player-facing manual transfer command.

## Construction inventory, costs, and power

The player construction ledger has exactly four resource IDs:

- Biomass: a fixed Generator construction ingredient in the prototype cost model; it is not burned as timed fuel.
- Iron Ore: tracked by the construction ledger, while produced Ore remains in local machine/Storage inventories or physical Conveyor slots and never enters that ledger automatically.
- Metal Plates: the general construction resource. Produced Plates remain in local machine, Storage, Conveyor, or Trade Station cargo state; the fixed contract can consume exactly 4 only after they physically reach the station.
- Circuits: the limited technical construction resource. Completing the fixed contract grants exactly 2 to this construction ledger.

`Metal Plates` is the canonical name for the resource earlier planning called `Iron Plates`. `Circuits` is the same prototype resource earlier called `Sensor Components`. These are naming clarifications, not additional resources; there is no fifth inventory resource.

The headquarters supplies the opening balances: Biomass 8, Iron Ore 0, Metal Plates 48, and Circuits 3. Fixed construction costs are:

| Buildable | Cost |
|---|---|
| Biomass Generator | 8 Metal Plates, 6 Biomass, 2 Circuits |
| Iron Extractor | 8 Metal Plates, 1 Circuit |
| Smelter | 8 Metal Plates |
| Storage | 6 Metal Plates |
| Conveyor | 1 Metal Plate |
| Trade Station | 4 Metal Plates |

Power is a separate capacity/usage total, not inventory, a cable network, or a partially supplied state. Each Generator supplies 4 capacity. Each Extractor and Smelter demands 2. Storage, Conveyors, and the Trade Station demand 0 and report that power is not required. Player-owned structures receive all-or-nothing power in stable structure-ID order; a machine that cannot receive its full demand is `UNPOWERED` without displacing an earlier allocation.

The ordinary playable state begins with only the Headquarters at 0 used / 0 capacity. Placing the first Generator changes the display to 0/4; the Generator reports `ONLINE` and does not consume Biomass over time or own a fuel inventory. Placement may succeed without spare power because power shortage and construction affordability are separate rules.

Construction spending is atomic. An unaffordable confirmation changes neither balances nor the world; an affordable confirmation records one ordered transaction and deducts the full cost with the placement. The prototype supports exactly one required processing line and has no demolition or refund action, so a duplicate player Smelter or duplicate player Storage is rejected before spending or ID allocation. This narrow safeguard prevents an unrecoverable construction-wallet dead end without introducing a general recovery system. Development reset and either release restart reconstruct the starting balances, transaction sequence, Headquarters-only map, unused deposit, tick 0, 1× speed, unpaused clock, empty local inventories and progress, initial deterministic IDs, 0/0 power state, a locked unaccepted one-shot contract with zero Foundry standing, exact Meridian `MONITORING`, exact warning `CALM`, and the initial catastrophe state. No world or story fact persists into the new game.

The earlier 4/4 player-machine composition and its Milestone 06 screenshots are historical visual-review fixtures, not the playable start.

## Local machine inventories and production

Construction inventory and machine-local inventory are separate state domains. The main resource HUD always reports construction balances. Production processors can mutate only the owning machine's local inventory; they never add Ore or Plates to the construction ledger.

All local inventories use a reusable bounded model with a resource ID, current integer quantity, maximum capacity, and available space. Insertion and removal succeed only for a complete requested quantity. A rejected operation returns the original inventory without partial mutation. Inventory state serializes in deterministic order for tests and reset.

### Iron Extractor

- Requires its full 2-power allocation.
- Advances one cycle for 20 powered ticks, equal to 2 simulation seconds.
- Produces exactly 1 Iron Ore into its own capacity-8 output buffer.
- Stops at capacity, retains a deterministic state, and resumes when local space exists.
- Uses `RUNNING`, `UNPOWERED`, `BLOCKED OUTPUT`, and `IDLE` when applicable.

### Smelter

- Requires its full 2-power allocation.
- Owns a capacity-8 Iron Ore input buffer and a capacity-8 Metal Plate output buffer.
- At cycle start, atomically consumes exactly 2 Iron Ore after confirming room for the complete output.
- Processes for 30 powered ticks, equal to 3 simulation seconds, then atomically produces exactly 1 Metal Plate.
- Never consumes partial input or creates partial output. Losing power pauses cycle progress without losing or duplicating work; power restoration resumes the same cycle.
- Uses `RUNNING`, `STARVED INPUT`, `BLOCKED OUTPUT`, `UNPOWERED`, and `IDLE` when applicable.

An unconnected Smelter begins `STARVED INPUT`. A correctly oriented Milestone 08 Conveyor chain can deliver Ore through its fixed west input without changing the construction ledger.

### Storage, Trade Station, and logistics boundary

Storage has one bounded total capacity of 32 units across Iron Ore and Metal Plates. It uses `EMPTY`, `PARTIALLY FILLED`, and `FULL`. It accepts those resources only through its fixed west input. Milestone 10 adds its fixed east output for Metal Plates so a physical Conveyor route can feed the one player Trade Station.

The Trade Station is a 2 × 2, zero-power cargo structure with one capacity-4 inventory that accepts only player-owned Metal Plates through its fixed west input. The offer does not pull from Storage, the construction ledger, a nearby machine, or another owner. Until all 4 Plates are present, the accepted contract remains safely in `ACCEPTED/LOADING` and retains every item.

The selected-building HUD shows a machine's name and ID, separate power and operational states, integer-tick cycle progress, and relevant local quantity/capacity. Storage lists its contents only when non-empty. The compact display reads simulation state and never owns a duplicate quantity.

## Directional Conveyors and ports

Every Conveyor stores exactly one stable output direction: `NORTH`, `EAST`, `SOUTH`, or `WEST`. Beginning a Conveyor-placement session initializes `EAST`. `R` rotates clockwise (`NORTH → EAST → SOUTH → WEST → NORTH`) and `Shift+R` rotates counterclockwise. The ghost and HUD update immediately; repeated placements during that session keep and record the active direction. A new session and development reset restore `EAST`. Other buildings do not rotate. While the Conveyor ghost is active, counterclockwise rotation takes priority over the development-only `Shift+R` reset shortcut.

Each Conveyor has capacity for one optional item and stores its direction, deterministic Conveyor ID, current item or empty slot, integer movement progress, and operational state. Each item stores a deterministic item ID, either `iron-ore` or `metal-plates`, and its current Conveyor/source location. No DOM object represents an item.

Items take exactly 10 simulation ticks to cross one tile. Movement pauses with the fixed simulation clock and produces the same authoritative results at 1× or 2×, independent of refresh rate and camera position. Visual interpolation never mutates simulation state and is quantized to whole internal pixels.

### Fixed 2 × 2 machine ports

All relative coordinates use the building's upper-left anchor as `(0,0)`:

| Port | Building-side tile | External Conveyor target | Accepted/exported resource |
|---|---:|---:|---|
| Extractor output | `(+1,+1)` | `(+2,+1)` east | Exports Iron Ore |
| Smelter input | `(0,+1)` | `(-1,+1)` west | Accepts Iron Ore |
| Smelter output | `(+1,+1)` | `(+2,+1)` east | Exports Metal Plates |
| Storage input | `(0,+1)` | `(-1,+1)` west | Accepts Iron Ore or Metal Plates |
| Storage output | `(+1,+1)` | `(+2,+1)` east | Exports Metal Plates |
| Trade Station input | `(0,+1)` | `(-1,+1)` west | Accepts Metal Plates |

Generator and Headquarters have no item ports. Port markers appear only during Conveyor placement, when selecting the building, or in the development overlay. They do not permanently clutter ordinary play.

A machine output transfers exactly one item only when a Conveyor occupies its external target and can accept it. A machine input accepts exactly one item only from a Conveyor occupying its external target and pointing into the building-side tile; the current west inputs therefore require an eastbound delivery Conveyor. Non-port sides and direct machine adjacency never transfer, so at least one Conveyor tile is required between production machines.

### Deterministic transfer pipeline

Every simulation tick uses two phases. Phase A inspects one immutable authoritative snapshot and emits transfer intentions without mutating a destination. Phase B sorts contenders by stable source ID, accepts at most one intention per destination, and applies each accepted source removal/destination insertion atomically. If two sources target one destination, the lowest source ID wins and all other source items remain unchanged.

- Extractor output can offer one Iron Ore to its east output-target Conveyor.
- Smelter output can offer one Metal Plate to its east output-target Conveyor.
- A Conveyor item that completes 10 ticks may enter any available Conveyor in its output direction; the destination's own direction then controls its next tile, so differently oriented adjacent belts make corners.
- A Conveyor may deliver Iron Ore to the Smelter's west input if its capacity-8 input buffer has room.
- A Conveyor may deliver Iron Ore or Metal Plates to Storage's west input if its total capacity-32 inventory has room.
- Storage may offer one Metal Plate from its east output only to an available same-owner Conveyor.
- A Conveyor may deliver a Metal Plate to the Trade Station's west input if its capacity-4 player cargo inventory has room.

Occupied Conveyors, full valid destinations, and simultaneous losers report a blocked condition and retain their source item. Wrong resource types, wrong building sides, missing targets, blocked terrain, and cross-owner Trade Station delivery report an invalid output and also retain the item. Nothing is silently deleted, duplicated, rerouted, inserted partially, or consumed before the accepted contract has all four cargo Plates.

Conveyor operational states are `EMPTY`, `WAITING FOR INPUT`, `MOVING ORE`, `MOVING PLATE`, `BLOCKED`, and `INVALID OUTPUT`. `EMPTY` has no item or recognized upstream source; `WAITING FOR INPUT` is empty with a valid upstream source that has not offered an item. Moving states have an item below 10 ticks. `BLOCKED` has a completed item facing a valid but unavailable destination. `INVALID OUTPUT` has a completed item with no valid target, a non-port side, blocked terrain, or a rejected resource. Selection shows deterministic ID, direction, current item or `EMPTY`, 0–10 tick progress, target type (`CONVEYOR`, `SMELTER`, `STORAGE`, `TRADE STATION`, blocked terrain, or none), and state in the existing compact HUD.

### Ownership and conservation audit

Stable simulation owner IDs are `PLAYER`, `FOUNDRY`, and `MERIDIAN`. Every structure, Conveyor, local inventory, power pool, production process, and physical item retains one of those owners. Owner-specific structure, item, transaction, and faction-event sequences are deterministic and do not consume one another's IDs. Cross-owner transfer is rejected; in particular, Foundry activity cannot change the player construction ledger, player machine inventories, player Conveyor items, or player power.

A development-only audit verifies item conservation independently for `PLAYER` and `FOUNDRY` without displaying or mutating the player construction wallet. For Iron Ore within each owner:

`initial local Ore + Extractor-produced Ore = Ore in machine buffers + Ore on Conveyors + Ore in Storage + Ore consumed by recipes`

For Metal Plates:

`initial local Plates + completed Smelter output = Plates in machine buffers + Plates on Conveyors + Plates in Storage + Plates in Trade Station cargo + Plates atomically removed by completed trade dispatches`

Recipe counters, owner-stamped inventories, deterministic item IDs, and audited external trade removals make duplication or loss detectable across long runs. In-progress Smelter cycles remain represented by their recorded Ore consumption and cycle state. Quantities are never reconciled across owners, so an otherwise balanced global total cannot hide an illegal cross-faction transfer. The two-Circuit reward is a separate construction-ledger grant and never enters the Ore/Plate logistics equation.

### Development logistics review

The real Canvas application exposes `?debug=1&review=logistics&case=<id>` with `straight-eastbound`, `northbound-line`, `corner-path`, `extractor-output`, `conveyor-to-smelter`, `smelter-to-storage`, `blocked-destination`, `full-smelter-input`, `full-storage`, `invalid-resource-smelter`, `two-sources-one-destination`, and `complete-chain`. These isolated cases use the real fixed clock, production, ports, transfer arbitration, item model, conservation audit, and Canvas renderer. Cycling changes the deterministic fixture; reset restores the selected case rather than ordinary play.

### Development production review

The real Canvas application exposes isolated fixtures at `?debug=1&review=production&case=<id>`. Valid IDs are `extractor-empty`, `extractor-nearly-full`, `smelter-starved`, `smelter-running`, `smelter-output-full`, `machine-unpowered`, and `storage-partial`. These fixtures use the real clock, power allocation, inventories, and processors. Their seeded local contents are development data only and never create a transfer shortcut in ordinary play. Reset restores the selected fixture's own deterministic tick-0 snapshot.

## Rival AI-controlled economies

The prototype uses small, authored faction behavior rather than unrestricted planning AI. Milestone 09 implements the Foundry Compact's limited economy. Completed Milestone 11 adds only Meridian's one event-driven observation response, and Milestone 12 lets a separate warning state observe that canonical Research event. Neither addition gives Meridian a research tree, construction plan, resource economy, or autonomous AI.

### Foundry territory and approved sites

The Foundry owns a fixed compact district around its existing base. Its base rows are y=7 x=26–31; y=8 x=25–29 and x=31; y=9 x=25–31; y=10 x=30–31; and y=11–12 x=22–31. A predefined 2 × 2 export-yard annex at x=30–31/y=13–14 is reserved from the opening state, preventing player blockage, but becomes visibly claimed only in phase 3. Territory never expands beyond this authored annex during the prototype. Player placement in the protected area returns `FACTION TERRITORY — FOUNDRY`.

Every expansion site is editable faction data and uses `WAIT_FOR_CLEAR_SITE`; the Foundry pauses at its approved location rather than relocating, overwriting, or deleting a player structure:

| Site | Phase | Anchor | Footprint/direction | Ordinary duration |
|---|---:|---:|---|---:|
| Foundry Extractor | 1 | `(22,11)` | 2 × 2, Ore node `(23,12)` | 40 ticks |
| Ore Conveyor | 1 | `(24,12)` | 1 × 1, `EAST` | 20 ticks |
| Foundry Smelter | 2 | `(25,11)` | 2 × 2 | 60 ticks |
| Plate Conveyor | 2 | `(27,12)` | 1 × 1, `EAST` | 20 ticks |
| Foundry Storage | 3 | `(28,11)` | 2 × 2 | 60 ticks |
| Export-yard annex | 3 | `(30,13)` | 2 × 2 | 80 ticks |

### Foundry phase sequence

| Phase | Ordinary trigger | Accelerated review trigger | Authoritative result |
|---|---:|---:|---|
| 0 — Core Online | Initial state | Initial state | Existing headquarters/core, owner-local stockpile, and 4 Foundry power |
| 1 — Extraction Expansion | Tick 450 (`00:45`) | Tick 10 | Begin the Extractor and Ore-Conveyor sites |
| 2 — Processing Expansion | Tick 1050 (`01:45`) | Tick 60 | Begin the Smelter and Plate-Conveyor sites |
| 3 — Storage and Annex | Tick 1800 (`03:00`) | Tick 140 | Begin Storage and the predefined export yard |
| 4 — Trade Ready | Tick 2400 (`04:00`) or later and at least 3 Metal Plates in Foundry Storage | Tick 240 or later with the same quantity threshold | Emit `FOUNDRY_TRADE_READY` once |

Accelerated review overrides every site construction duration to 10 ticks. Ordinary and accelerated modes use the same production, logistics, ownership, and event rules. Pause freezes phase and construction progress; 2× changes only real-world duration and produces the same state at the same authoritative tick.

The resulting Foundry economy is deliberately small but real. Its 4-power pool supplies its own Extractor and Smelter, its bounded local inventories hold only Iron Ore and Metal Plates, and its eastbound one-slot Conveyors carry owner-stamped physical items through the same atomic transfer architecture as the player. Storage receiving real Plates—not a decorative counter—satisfies the final threshold. The Foundry does not need or mutate a player-style construction wallet.

The simulation-owned faction log records the deterministic ID, simulation tick, faction ID, event type, and relevant structure/site references for `FOUNDRY_CORE_ONLINE`, `FOUNDRY_EXTRACTION_STARTED`, `FOUNDRY_PROCESSING_STARTED`, `FOUNDRY_ANNEX_COMPLETED`, and `FOUNDRY_TRADE_READY`. Core Online is emitted at tick 1 after a start/reset, leaving the tick-0 snapshot's expansion log empty. With all protected sites clear in ordinary mode, extraction and processing events occur at ticks 450 and 1050, and the 80-tick annex completes at tick 1880. Trade Ready occurs at the first tick at or after 2400 when Foundry Storage holds at least 3 Plates. The annex event may surface as `FOUNDRY ANNEX: EXPORT YARD ONLINE`; short retro notifications may summarize other entries. The log, not presentation text, is the authority that unlocks the Milestone 10 offer exactly once.

Selecting a Foundry machine shows faction, structure, operational state, phase, local inventory, and owner-local power where relevant. Selecting the central structure shows phase, Foundry power use/capacity, total Ore and Plates, next objective, and whether its trade channel is ready. Territory markers remain subtle and conditional: nearby placement, development overlay, or selected Foundry structure only.

The development route `?debug=1&review=foundry&case=<id>` supplies ten real-simulation cases: `phase-0-core`, `construction-site-active`, `phase-1-extraction`, `phase-2-processing`, `ore-moving`, `phase-3-annex`, `storage-receiving-plates`, `phase-4-trade-ready`, `paused-mid-construction`, and `reset-phase-0`. Cycling changes only the deterministic review fixture. Reset restores the exact selected fixture; ordinary reset restores the Headquarters-only player state plus Foundry phase 0, original base, initial stockpile/power/IDs, no expansion state, and an empty expansion-event log.

The Meridian Research Directorate operates its existing sensor array and, in completed Milestone 11, performs one authored transition from `MONITORING` to `UNUSUAL_READING` after the canonical Foundry trade completes. This is an observation story beat, not a second production chain or research technology tree. Neither faction uses unrestricted pathfinding, procedural construction, combat, hostile territorial growth, or a full market simulation.

## Trading

Milestone 10 implements exactly one authored, one-shot contract, `foundry-plates-01`. The authoritative `FOUNDRY_TRADE_READY` event changes it from `LOCKED` to `OFFER_AVAILABLE`, but does not unlock Trade Station placement. The player selects any Foundry-owned structure and either presses `T` or clicks `T ACCEPT CONTRACT` in the bottom HUD; the concise offer reads `4 PLT > 2 CIR +1`. Acceptance is explicit and idempotent.

Accepting the offer unlocks exactly one Trade Station, selected with build shortcut `6`. It costs 4 construction-ledger Metal Plates, requires no power, owns a capacity-4 Metal Plate cargo inventory, and receives physical same-owner Plates through its west port. Placement rejects the station before acceptance and after dispatch/completion, and a second station is never allowed. The contract remains `ACCEPTED/LOADING` until the station contains all 4. Insufficient cargo changes no quantities; excess local production remains outside the station. Once ready, exactly 4 station Plates are atomically removed and one visible packet enters `IN_TRANSIT` for exactly 30 processed simulation ticks. Pause freezes this progress, while 1× and 2× reach the same result on the same tick.

At packet arrival the contract becomes `COMPLETED`, grants exactly 2 Circuits to the player construction ledger, and increases Foundry standing from 0 to 1. Completion, cargo removal, reward, and standing can occur only once. Foundry standing is a story/progression variable and display value only. It is not a construction resource, price or currency, placement condition, power or production modifier, discount, autonomous-AI input, or general diplomacy/reputation system; it unlocks nothing in Milestone 11. The trade event log records `TRADE_OFFER_AVAILABLE`, `TRADE_CONTRACT_ACCEPTED`, `TRADE_CARGO_DISPATCHED`, and `TRADE_CONTRACT_COMPLETED` with deterministic IDs and ticks. Development reset and ordinary restart restore the exact locked state, zero standing, empty trade log/sequences, starting construction resources, and no player Trade Station or cargo.

The five authoritative contract states are `LOCKED`, `OFFER_AVAILABLE`, `ACCEPTED/LOADING`, `IN_TRANSIT`, and `COMPLETED`. There are no fluctuating prices, currency, auctions, negotiation, repeatable contracts, multiple offers, inventory catalog, autonomous merchant logic, or general market. The received Circuits are the sensor-grade components that later connect this fixed trade to Meridian's detection story without introducing another resource type.

The real Canvas application exposes `?debug=1&review=trade&case=<id>` for `offer-locked`, `offer-available`, `contract-accepted`, `station-loading`, `station-ready`, `packet-in-transit`, `trade-completed`, `insufficient-cargo`, `paused-in-transit`, and `reset-offer-locked`. These cases use the real Foundry readiness signal, Trade Station placement/cargo, physical Conveyor route, contract state machine, packet timing, reward ledger, standing, pause, reset, and renderer. `[` and `]` cycle cases; `Shift+R` restores the selected case.

## Meridian Research response

Completed Milestone 11 implements the smallest authored Research behavior. Meridian begins in `MONITORING` with no observed source, no scheduled response, no detected tick, an empty Research event log, and deterministic event sequence 1. Its quiet sensor sweep is presentation driven by authoritative ticks; it does not create simulation events or imply a resource economy.

Meridian observes only a fully consistent canonical completion of `foundry-plates-01`: the contract must be `COMPLETED`, completion count must be exactly 1, and the trade log must contain exactly one matching `TRADE_CONTRACT_COMPLETED` event from `FOUNDRY` at the authoritative completion tick. Incomplete, duplicate, wrong-owner, or merely similar presentation state does nothing. Foundry standing is neither the prerequisite nor an additional trigger.

Once that completion is observed, the response tick is exactly `max(3600, trade completion tick + 20)`. An early completion therefore waits until tick 3600 (`06:00`); a completion after tick 3580 waits exactly 20 ticks. Without the canonical completion, Meridian remains `MONITORING` indefinitely. Pause advances no ticks, and 1×/2× speed cannot change the resulting response tick.

At the response tick Meridian changes once to `UNUSUAL_READING` and records exactly one `MERIDIAN_ANOMALY_DETECTED` event. The event stores its deterministic Research ID, exact tick, `MERIDIAN` faction identity, source contract, source trade-event ID, and source completion tick. Repeated processing cannot duplicate it. The sensor holds its authored confirmed-reading frame; selecting it reports `NOISY RETURN | SOURCE UNKNOWN`; and an eighty-tick non-blocking scientist report reads `NOISY HIGH-ALT RETURN / SOURCE UNRESOLVED` in the existing bottom equipment panel.

This transition mutates only Research state. It changes no construction resources, local inventories, transactions, Foundry standing, structures, power, production, logistics, cargo, trade status, faction expansion, or AI plan. Reset restores exact tick-0 `MONITORING`, null source/schedule/detection fields, an empty event log, and Research event sequence 1.

The real Canvas application exposes `?debug=1&review=research&case=<id>` for `monitoring`, `waiting-for-trade`, `scheduled-response`, `unusual-reading`, `paused-before-detection`, `late-trade-response`, and `reset`. These cases use the real Research state machine, clock, sensor presentation, selection status, notification, and reset. `[` and `]` cycle cases; `Shift+R` restores the selected case. Warning escalation is deliberately supplied by the separate Milestone 12 state machine described below, while the catastrophe remains isolated to Milestone 13.

## Pre-catastrophe warning escalation

Completed Milestone 12 supplies the warning state and canonical Research-provenance path. Milestone 14 locks that state to the release's unavoidable deadline. Meridian's internally consistent `UNUSUAL_READING` / `MERIDIAN_ANOMALY_DETECTED` event derived from `foundry-plates-01`, when present by tick 4200, is retained as the warning source. Missing, duplicate, malformed, wrong-faction, future-dated, or post-deadline Research data cannot become provenance; the ordinary release instead activates the explicit deadline source without mutating or fabricating Trade or Research state.

The first warning tick is always 4200. Later stages use fixed offsets from that scheduled start:

| Stage | Offset | Canonical tick/time | Deterministic event | Presentation |
|---|---:|---:|---|---|
| `SENSOR_PULSE` | 0 | 4200 / 07:00 | `WARNING_SENSOR_PULSE` | Six-frame cyan pulse at the Meridian sensor, first anomaly-layer mix, compact Research notice |
| `SKY_SHIFT` | 150 | 4350 / 07:15 | `WARNING_SKY_SHIFT` | Restrained authored amber warning-light frame and conflicting report |
| `SHADOW_PASS` | 300 | 4500 / 07:30 | `WARNING_SHADOW_PASS` | Four-frame airborne terrain shadow and distant low rumble |
| `SIGNAL_BREAKUP` | 450 | 4650 / 07:45 | `WARNING_SIGNAL_BREAKUP` | Localized scanlines, occasional whole-pixel row displacement, authored glitch strips, and stronger anomaly/rumble mix |

The intended route reaches Meridian detection at tick 3600. Its four warning events retain the Research event ID, detection tick, source trade-event ID, contract ID, and completion tick. If that route is incomplete at the deadline, the same deterministic event IDs and ticks instead retain only `sourceDeadlineTick: 4200`; they do not add a Research event, complete the contract, grant standing, or advance an objective. Once selected, warning provenance cannot change. Pause advances nothing; 1× and 2× reach identical stage state at identical ticks. Warning advancement mutates only warning state and cannot alter construction resources, inventories, transactions, standing, structures, power, production, physical items, trade, faction expansion, or AI plans.

Presentation uses authored, master-palette, hard-alpha assets rather than runtime warning primitives. Ordinary production stays quiet under `factory_day_loop.wav`; `anomaly_layer.wav` rises by stage; one `sensor_ping.wav` is pitch-raised for the four unique events; and looping `warning_rumble.wav` begins only at `SHADOW_PASS`. Milestone 14 adds `faction_communication.wav` for selected Foundry/trade events and `meridian_scan.wav` for the one anomaly-detection event. Playback unlocks after a player gesture, respects independent music/SFX volume, mute, pause, and reset, and consumes each event ID at most once. These mono 22.05 kHz 16-bit PCM WAV files are reproducible prototype masters. Final OGG/MP3 packaging is deferred.

Music volume and sound-effect volume use independent 0/25/50/75/100 steps. Reduced flash caps warning-light intensity; reduced motion holds a representative pulse/shadow pose and suppresses row displacement. These are interface/presentation preferences, not simulation fields: they never alter the warning schedule, event log, economy, or map. Development reset and clean restart may preserve them. Warning reset independently restores exact tick-0 `CALM`, null observed Research/deadline sources, fixed `scheduledStartTick: 4200`, a null current stage, empty completed-stage and event arrays, and event sequence 1.

The real Canvas application exposes `?debug=1&review=warnings&case=<id>` for `calm`, `awaiting-warning`, `sensor-pulse`, `sky-shift`, `shadow-pass`, `signal-breakup`, `paused-before-shadow`, and `reset`. These cases seed the real Research prerequisite and warning state while leaving the trade reward, resources, map, and faction economies untouched. `[` and `]` cycle cases; `Shift+R` restores the selected case. The awaiting/stage/paused fixtures remain frozen for stable comparison.

Milestone 12 ends at `SIGNAL_BREAKUP`. It does not draw or schedule the asteroid, enter impact, lock controls, damage buildings, or destroy the world; those belong only to the separate completed Milestone 13 layer. No milestone in the approved release resets the narrative, retains knowledge, changes trust, or enables persuasion.

## Asteroid catastrophe and tragic ending

Milestone 13 is the completed and verified release finale. It uses a strict authored schedule with no tutorial grace period and no player-progress gate:

| Tick/time | Catastrophe state | Required result |
|---:|---|---|
| 4650 / 07:45 | Existing `SIGNAL_BREAKUP` warning | Preserve the completed Milestone 12 state/event exactly; normal gameplay continues |
| 4660 / 07:46 | `ASTEROID_VISIBLE` | Reveal the hand-authored diagonal asteroid approach and begin the catastrophe audio escalation |
| 4680 / 07:48 | `INCOMING_CONFIRMED` | Show Meridian's compact trajectory confirmation without a blocking dialogue or choice |
| 4700 / 07:50 | `SYSTEM_FAILURE` | Escalate authored interface/machine interference while every normal gameplay processor remains authoritative |
| 4715 / 07:51.5 | `NEAR_IMPACT` | Present the final approach at readable, reduced-effects-safe intensity; gameplay remains active through tick 4719 |
| 4720 / 07:52 | `IMPACT` | Emit impact once, stop normal gameplay exactly here, and begin contact flash, shock front, debris, smoke, destruction, and impact audio |
| 4724 / 07:52.4 | `DESTROYED` | Hold the terminal destroyed world; no economy, command, story, or warning processor resumes |
| 4730 / 07:53 | `ENDING` | Show the tragic ending screen and the single ordinary restart action |

The fixed catastrophe ticks are not shifted by when the player builds, trades, or completes objectives. Pause still processes no ticks before impact, and 1×/2× change real-world pacing only. Camera, placement, production, logistics, faction expansion, trade, Research, warnings, and ordinary interface commands all remain active through tick 4719. Processing `IMPACT` at 4720 freezes those systems and player commands; only the short authored catastrophe state advances to `DESTROYED` and `ENDING`.

The presentation keeps the map visible during approach: dark core, stepped orange trail, cream-hot leading edge, increasingly severe but legible interference, and no gore. At impact, reduced flash caps the contact frame and reduced motion limits shake/displacement without changing the state timeline. The destroyed state remains readable long enough to register the loss before the ending screen replaces gameplay. The ending uses the same equipment-frame language and bitmap font, contains no dialogue choice or continuation promise, and offers only a clean restart. The coordinated final runtime family is `asteroid_entry.png`, `impact_sequence.png`, `final_debris.png`, `destroyed_world.png`, and `ending_signal_lost.png`; the four reproducible finale WAV masters are `asteroid_approach.wav`, `finale_escalation.wav`, `impact.wav`, and `terminal_signal_loss.wav`.

Restart is not a time loop. It reconstructs the canonical opening game: Headquarters-only player world, starting resources and IDs, unused deposit, 0/0 player power, Foundry phase 0, locked trade and zero standing, Meridian `MONITORING`, warning `CALM`, initial catastrophe state, tick 0, 1×, and unpaused. No building, item, resource, event, standing, discovery, knowledge, trust, alternate-timeline marker, or ending flag persists. Music/SFX volume, reduced-effects preferences, and the player's choice to hide objectives may persist because they are presentation settings rather than world/story state.

## Release integration

Milestone 14 packages the existing game without adding a new economy or story system. `npm run build` deterministically creates `dist/`; `npm run preview` serves that directory over local HTTP. The release allowlist contains only the root runtime files, the production module graph, production data, final PNG assets, and final WAV masters. Development review modules/data, generated source sheets, prompts, references, screenshots, tests, work files, audit output, and extraction/generation scripts remain in development source and are excluded from `dist/`.

Development fixtures require both the development build marker and explicit `?debug=1`. The production entry has no review-query parser, fixture loader, review keyboard route, or debug state exposure. Reviews remain useful for testing the same simulation and Canvas renderer, but they cannot activate from ordinary release input or mutate an ordinary release run.

The ordinary command audit targets public actions near ticks 600, 1200, 1800, 2400, and 3000. In the certified live browser run, input landed at Generator tick 605, Extractor tick 1206, functioning factory tick 1869, Foundry acceptance tick 2409, visible Trade Station cargo tick 3026, contract completion tick 3078, and Meridian detection tick 3600. The final ending remains exactly tick 4730. The uninterrupted 2× run took 236.350 seconds of gameplay and 236.847 seconds from opening to ending; the authored 1× timeline remains `07:53`. First-time reading and placement add real-world time without changing the fixed warning or finale ticks.

## Completion state

The Milestone 14 release candidate completes at `ENDING`, tick 4730 (`07:53`) of simulation time. The result is intentionally tragic and final for that run. The opening, controls reference, optional objectives, audio/accessibility screen, pause menu, confirmed pause-menu restart, terminal restart, deterministic release build, and development/release separation are presentation and packaging around the canonical Milestones 1–13 simulation. There is no automatic reset or playable post-impact state. An optional time-loop expansion may be considered only as a separately approved future version; this release neither implements nor promises it.

## Explicitly out of scope

- Saving and loading, accounts, networking, multiplayer, or backend services.
- Procedural maps, free-play mode, multiple resource tiers, combat, pollution, logistics vehicles, or worker units.
- A preventable impact, evacuation, asteroid deflection, planetary defense, faction alliances, or any post-impact recovery.
- Mobile controls and gamepad support.
- A dynamic market, deep diplomacy, or autonomous general-purpose faction AI.
- Splitters, special merger buildings, underground belts, crossings, multiple Conveyor lanes, drag-to-build paths, or building rotation.
- Direct/manual/global item transfer, construction-wallet collection from logistics, or Generator fuel consumption.
- More Foundry sites, dynamic or hostile territory growth, procedural faction construction, generalized faction planning, a repeatable or dynamic market beyond the one Milestone 10 contract, or broader Meridian behavior beyond the one approved Milestone 11 observation response, Milestone 12 warning source, and compact Milestone 13 confirmation.
- Automatic or narrative time-loop reset, retained knowledge or inventory, trust/persuasion systems, alternate timelines or endings, dialogue branches, and any post-impact progression. A possible future time-loop version requires separate approval and is not promised by this release.
