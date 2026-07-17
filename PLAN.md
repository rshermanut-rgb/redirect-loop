# Redirect Loop — Prototype Development Plan

Every milestone ends with a runnable browser build, appropriate tests, a plain-language change note, and a screenshot in `screenshots/` when visuals changed. Work stops at each approval boundary requested by the project owner.

The approved visual-foundation pass combines the non-interactive portions of milestones 1–4 into one reviewable static Canvas screen. This does not authorize building placement, production, conveyors, faction behavior, trading, warning timing, destruction, or reset logic.

**Visual-foundation status (2026-07-15):** The framework-free project shell, fixed-resolution Canvas, static authored map composition, coordinated foundation sheets, prompt archive, palette cleanup, automated pixel/rendering checks, and screenshot captured from the live Canvas page are complete. Sprite animation, asset loading error UI, and all simulation work remain deferred to their numbered milestones.

**Map-and-camera status (2026-07-15):** Milestone 3 is complete. The accepted visual-foundation composition now sits inside a fixed 40 × 24 authored map; keyboard and middle-drag camera navigation, clamped whole-pixel bounds, bitmap pointer states, hover, persistent tile selection, inspection text, and an off-by-default development overlay are integrated and verified on the real page. Its player machinery remains useful in development review fixtures but is not the ordinary playable starting state. No building placement, production, conveyor simulation, faction behavior, trade, warning schedule, impact, or loop state was added.

**Placement-asset status (2026-07-15):** Milestone 4 is complete for the owner-approved placement-facing scope. Five buildable-item icons, cancel, four slot states, four placement cursors, six footprint treatments, five native-size ghost sheets, concise metadata, and a non-mutating live Canvas review mode are integrated and verified. Narrative portraits, machine animation, faction effects, construction effects, and catastrophe art remain gated before the later features that consume them; they were not pulled into this milestone.

**Building-placement status (2026-07-15):** Milestone 5 is complete. The real build menu now selects exactly the five approved items through keyboard or mouse; one simulation-owned validator covers map bounds, water, roads, explicitly blocking scenery, authored and session occupancy, faction structures, and player-claimable, reserved, used, or unavailable deposits. Valid confirmation inserts immutable, deterministic static structure records; invalid and cancelled attempts are atomic; repeated placement, footprint selection, camera movement during placement, and a debug-only session reset are verified. Costs and basic power were deliberately excluded from Milestone 5 and are added by Milestone 6. Production, logistics, trade, factions, warnings, and catastrophe work belong to their later documented milestones; a narrative loop reset is not part of the current release.

**Resource-cost and power status (2026-07-16):** Milestone 6 is approved for its authoritative resource ledger, fixed building costs, affordability feedback, atomic deductions, deterministic global power capacity, and compact HUD/build-menu presentation. Its automated suite and real Canvas live-browser sequence passed, including exact reset and five acceptance captures. Those captures preserve the earlier 4/4 visual-foundation fixture for historical review; Milestone 7 supersedes it as an ordinary start with Headquarters only and `POWER 0/0`. Resource production, recipes, storage behavior, conveyor direction or item movement, construction timing, faction economies, trade, warnings, impact, and loop mechanics were not part of Milestone 6.

The old combined “resource production” Milestone 6 was split at the current acceptance boundary: costs/basic power remain Milestone 6, production becomes Milestone 7, and Conveyors becomes Milestone 8. Later milestones shift by one number without adding features or changing the approved prototype concept.

**Deterministic-production status (2026-07-16):** Milestone 7 is complete and accepted. It implements the corrected Headquarters-only start, fixed simulation clock, local machine inventories, one Extractor process, one Smelter recipe, bounded Storage, deterministic machine states, compact production information, and an isolated production-review mode. The complete 109-test suite, 48-file visual-asset audit, and real-Canvas live-browser acceptance sequence pass; the six required live screenshots were captured from the application. Conveyor orientation or transfer, global or proximity-based transfer, player-facing manual transfer, construction timing, trade, faction production, asteroid timing, destruction, and loop reset remain outside this milestone.

**Directional-logistics status (2026-07-16):** Milestone 8 is complete and accepted. It adds cardinal Conveyor orientation, fixed machine ports, one-slot physical Iron Ore/Metal Plate items, deterministic machine/Conveyor/Storage transfer, visible whole-pixel movement, compact logistics inspection, conservation auditing, and twelve isolated logistics-review fixtures. The complete 137-test suite, 52-file visual-asset audit, and real-Canvas live-browser acceptance sequence pass; all six required live screenshots were captured from the application and reviewed at original resolution. It does not add splitters, special mergers, underground belts, crossings, multiple lanes, drag construction, building rotation, direct/manual/global transfer, construction-wallet collection, Generator fuel, trade, faction logistics or AI, asteroid timing, destruction, or loop reset.

**Foundry-expansion status (2026-07-16):** Milestone 9 is complete at its approved implementation boundary. The Foundry Compact now follows one authored five-phase expansion, constructs only at six reserved sites, powers and operates its own Extractor–Conveyor–Smelter–Conveyor–Storage chain, completes one non-hostile export-yard annex, exposes compact selection/status information, and records deterministic faction events. Stable `PLAYER`, `FOUNDRY`, and `MERIDIAN` ownership keeps structures, power, inventories, processes, physical items, IDs, and conservation accounting separate. The milestone ends when the authoritative `FOUNDRY_TRADE_READY` signal is emitted; it does not create a contract, price, reward, or transfer.

**Fixed-trade status (2026-07-17):** Milestone 10 is complete at its approved one-contract boundary. `FOUNDRY_TRADE_READY` opens one explicit offer for 4 player Metal Plates, but does not unlock Trade Station placement. Explicit acceptance unlocks exactly one player Trade Station; it receives those physical Plates, removes exactly 4 atomically, sends a visible packet for 30 deterministic ticks, and grants exactly 2 Circuits plus +1 Foundry standing once. Standing is story/progression state only and has no economic, placement, power, production, AI, or general-diplomacy effect. Reset relocks the offer and restores all trade state. The coordinated Trade Station/ghost/packet/standing/build-icon family, compact HUD action, deterministic event log, and ten trade-review fixtures are included. Variable prices, multiple or repeatable contracts, currency, negotiation, and a general market remain deferred or out of scope.

**Research-response status (2026-07-17):** Milestone 11 is complete at its smallest approved boundary. Meridian begins in `MONITORING`, observes only the canonical completed Foundry contract, and schedules one response at `max(tick 3600, trade completion tick + 20)`. At that tick it changes once to `UNUSUAL_READING` and emits one `MERIDIAN_ANOMALY_DETECTED` event. Its coordinated six-frame sensor sheet, four-frame scientist sheet, three telemetry glyphs, compact selected status, eighty-tick non-blocking report, seven deterministic review fixtures, exact reset, and isolation tests are integrated. The response changes no resources, transactions, standing, structures, power, production, trade state, or AI plan. Warning escalation was kept outside Milestone 11 and is supplied by Milestone 12; the catastrophe belongs only to Milestone 13.

**Warning-escalation status (2026-07-17; release rule supersedes the original late-detection fallback):** Milestone 12 supplied the approved pre-catastrophe warning state and canonical Meridian provenance path. Milestone 14's unavoidable-ending acceptance gate fixes its ordinary-release start at tick 4200 even when Research is missing, late, or malformed. The sequence progresses through `SENSOR_PULSE`, `SKY_SHIFT`, `SHADOW_PASS`, and `SIGNAL_BREAKUP` at ticks 4200, 4350, 4500, and 4650. A valid pre-deadline Meridian source retains complete Research/trade provenance; otherwise events retain only an explicit tick-4200 deadline and do not alter progression. Coordinated warning assets, restrained stage-mixed WAV masters, compact notices, independent music/SFX controls, reduced effects, eight warning-review fixtures, exact `CALM` reset, and isolation tests are integrated. Preferences remain presentation state and never alter the simulation. Asteroid entry, impact, destruction, and the ending remain isolated to Milestone 13; narrative loop reset, retained knowledge, trust, and persuasion are not release features.

**Catastrophe-and-ending status (2026-07-17):** Milestone 13 is complete and verified at its approved boundary. The strict finale preserves `SIGNAL_BREAKUP` at tick 4650 and advances through `ASTEROID_VISIBLE` 4660, `INCOMING_CONFIRMED` 4680, `SYSTEM_FAILURE` 4700, `NEAR_IMPACT` 4715, `IMPACT` 4720, `DESTROYED` 4724, and `ENDING` 4730. Normal gameplay remains active through tick 4719 and stops exactly at impact. The authored five-image catastrophe family, four finale WAV masters, reduced-effects behavior, eight frozen review fixtures, eight exact fixture resets, continuous live sequence, and ordinary clean restart are integrated. Acceptance passed with 331 automated tests, 75 visual assets, six native 480 × 270 finale captures, and zero browser errors or warnings. No automatic/narrative loop, retained knowledge, trust, persuasion, defense, alternate timeline/ending, dialogue branch, or post-impact progression is authorized.

**Release-candidate status (2026-07-17):** Milestone 14 is complete at the finished single-playthrough MVP boundary. It adds a restrained opening, compact controls and audio/accessibility screens, a pause menu with confirmed clean restart, optional authoritative monotonic objectives, targeted first-run progression safeguards, two restrained event-audio cues, deterministic `dist/` packaging, local release preview, and strict development-fixture separation. The certified ordinary no-fixture run completed the trade at tick 3078, Meridian at 3600, and the ending at 4730 in 236.350 seconds of 2× gameplay; the authored 1× timeline is `07:53`. A duplicate player Smelter or Storage is rejected atomically to protect the one required line. The warning schedule is now an unavoidable release deadline at 4200/4350/4500/4650: canonical Research provenance is retained when available, while an explicit deadline source preserves the same catastrophe without auto-completing progression. Final acceptance passed with 354 automated tests, 75 visual assets, a 149-file release build, all twelve real release Canvas captures, and zero browser or server errors or warnings. No new economy, faction, contract, research branch, loop, persuasion, defense, alternate ending, or post-impact system was added.

## 1. Project shell

**Status: complete.**

- Add the minimal HTML page, CSS shell, JavaScript entry point, and local static-server instructions.
- Keep missing-asset decisions explicit in `ASSET_MANIFEST.md` and surface a clear application status when an approved file fails to load.
- Verify launch in current Chrome, Firefox, and Edge without external dependencies.

## 2. Canvas renderer

- Create the 480 × 270 internal Canvas with integer scaling and disabled smoothing.
- Add sprite-sheet loading, layered drawing, palette-safe screen overlays, and resize/letterboxing behavior.
- Test draw order and missing-asset failure behavior without creating final-looking programmer art.

## 3. Map and camera

**Status: complete.**

- Load one handcrafted map from `data/`.
- Implement tile layers, whole-pixel camera panning, map bounds, cursor-to-tile conversion, and selection.
- Verify the full map is navigable and interface areas do not intercept world input incorrectly.

## 4. Approved pixel-art asset integration

**Status: complete for the placement-facing asset family approved in this milestone.**

- Integrate only art approved against `ART_BIBLE.md`.
- Complete and review the exact build-menu, icon, cursor, footprint, and ghost assets required by milestone 5 without implementing placement.
- Gate later portrait, animation, faction, warning, impact, and reset families immediately before the milestones that use them instead of blocking unrelated placement work.

## 5. Building placement

**Status: complete.**

- Add data-driven footprints, valid/invalid terrain and deposit rules, collision, map-edge checks, confirm/cancel input, and deterministic map insertion.
- Limit the Milestone 5 placement boundary to Biomass Generator, Iron Extractor, Smelter, Storage, and Conveyor. The Trade Station was deliberately deferred there and is added only by completed Milestone 10; do not backport it into the earlier acceptance scope.
- Do not add costs, construction animation/states, production, power behavior, or conveyor direction/movement in this milestone. Conveyor direction belongs to milestone 8; fixed construction costs belong to milestone 6 with resource state.
- Test map-edge, terrain, resource-node, road, overlap, confirmation, and cancellation cases.

## 6. Resource costs and basic power state

**Status: complete.**

- Load the four construction-inventory resources and all tunable costs from `data/`: starting Biomass 8, Iron Ore 0, Metal Plates 48, and Circuits 3.
- Charge fixed construction costs atomically: Generator costs 8 Metal Plates, 6 Biomass, and 2 Circuits; Extractor costs 8 Metal Plates and 1 Circuit; Smelter costs 8 Metal Plates; Storage costs 6 Metal Plates; Conveyor costs 1 Metal Plate.
- Treat power as deterministic global capacity rather than inventory or a network. Each Generator supplies 4; each Extractor and Smelter demands 2; Storage and Conveyors demand 0. The canonical playable state begins with only the player Headquarters at 0 used / 0 capacity; placing the first Generator changes it to 0/4.
- Show current balances, costs, affordability, and selected-building power state in the existing compact Canvas interface. Do not introduce production timers, moving goods, construction timing, or new final art.
- Keep failed affordability checks and successful cost deductions atomic, keep an ordered construction transaction record, and make the development reset restore starting balances, transaction numbering, deposit availability, session placements, and the canonical 0/0 power state.
- Test exact balances, insufficient-resource rejection, deterministic powered/unpowered allocation, zero-demand status, reset behavior, HUD state, and real-page interaction.

## 7. Resource production

- Correct ordinary play to begin with only the Headquarters, open construction space, one unused claimable iron deposit, the approved construction inventory, and `POWER 0/0`. Keep Foundry and Meridian structures; move the old player-machine composition to development review only.
- Add one authoritative integer clock at 10 ticks per second (100 ms per tick). Clamp each incoming frame delta to 250 ms before applying pause, 1×, or 2× speed; derive elapsed simulation time from ticks and keep camera/interface input responsive while paused. Do not connect this clock to the asteroid.
- Keep the player construction ledger separate from bounded local machine inventories. Insertion and removal are atomic and deterministic; rejected operations do not partially mutate an inventory. Machine production never changes the construction ledger.
- Implement the powered Iron Extractor as one Iron Ore every 20 ticks into its own capacity-8 output buffer. Stop at capacity and resume after local space is restored.
- Implement one Smelter recipe: atomically consume 2 Iron Ore from a capacity-8 input buffer, process for 30 powered ticks, then produce 1 Metal Plate into a capacity-8 output buffer. Preserve progress while unpowered and never partially consume or produce a recipe.
- Give Storage a bounded local total capacity of 32 approved transferable units. At the Milestone 7 acceptance boundary it was exercised only through isolated seeded review data; Milestone 8 adds its fixed west Conveyor input. The Generator continues to supply 4 power without a fuel inventory.
- Expose read-only power, operational state, cycle progress, and local quantity/capacity in the compact selected-building HUD. Milestone 7 established the machine and Storage states `RUNNING`, `UNPOWERED`, `BLOCKED OUTPUT`, `STARVED INPUT`, `IDLE`, `ONLINE`, `EMPTY`, `PARTIALLY FILLED`, and `FULL`; Milestone 8 adds the live Conveyor states specified below.
- Add pause, 1×, and 2× keyboard/Canvas controls. Number keys control speed only while the build menu is closed, preserving the build menu's numbered item shortcuts; Milestone 10 later extends that set with shortcut `6` for the Trade Station.
- Add the isolated real-simulation production review at `?debug=1&review=production&case=<id>` with the exact cases `extractor-empty`, `extractor-nearly-full`, `smelter-starved`, `smelter-running`, `smelter-output-full`, `machine-unpowered`, and `storage-partial`. Review seeds never become a normal-game transfer command.
- Make the development reset restore the appropriate ordinary or review snapshot, including tick 0, 1×, unpaused state, deterministic IDs, empty ordinary machine inventories/progress, and `POWER 0/0` for ordinary play.
- Test clock determinism and catch-up bounds; bounded-inventory atomicity; exact Extractor, Smelter, and Storage behavior; construction/local-inventory separation; rival exclusion; reset; compact HUD state; and all prior placement, affordability, power, camera, and rendering behavior.

## 8. Conveyors

**Status: complete and accepted.**

- Give every Conveyor exactly one stable direction: `NORTH`, `EAST`, `SOUTH`, or `WEST`. A new placement session defaults to `EAST`; `R` rotates clockwise and `Shift+R` rotates counterclockwise. Active Conveyor rotation takes priority over the development reset shortcut, repeated placements retain the active direction, the ghost/HUD update immediately, and each placed record preserves its direction.
- Keep all buildings unrotated and use fixed ports relative to each 2 × 2 upper-left anchor `(x, y)`: Extractor output building tile `(+1,+1)` to target `(+2,+1)`; Smelter input target `(-1,+1)` to building tile `(0,+1)` and output building tile `(+1,+1)` to target `(+2,+1)`; Storage input target `(-1,+1)` to building tile `(0,+1)`. Generator and Headquarters have no item ports.
- Require a Conveyor on a machine output target and Conveyor delivery into a valid input target. Never transfer directly between adjacent machines or through proximity, the construction ledger, a global pool, or a manual command.
- Give each Conveyor one item slot containing at most one deterministic item record: item ID, `iron-ore` or `metal-plates` resource ID, current Conveyor/source location, and integer movement progress. No other item type is supported.
- Move an item one tile every 10 simulation ticks. Simulation progress is authoritative and display interpolation is quantized to whole internal pixels; refresh rate, camera position, pause/resume, 1×, and 2× cannot change results.
- Resolve all movement in two phases: inspect one immutable authoritative snapshot to create intentions, then arbitrate by stable source ID and atomically apply accepted transfers. If multiple sources target one destination, only the lowest source ID succeeds; every rejected source retains its item.
- Transfer exactly one Ore from an Extractor output buffer or one Plate from a Smelter output buffer only when the output-target Conveyor can accept it. Transfer completed Conveyor items into any available adjacent Conveyor regardless of that destination's own direction, enabling corners.
- Deliver Ore only into the Smelter's west input and Ore or Plates into Storage's west input, subject to local capacity. Wrong resources, non-port sides, full destinations, occupied Conveyors, blocked terrain, or missing targets retain the source item without deletion or rerouting.
- Report Conveyor state as `EMPTY`, `WAITING FOR INPUT`, `MOVING ORE`, `MOVING PLATE`, `BLOCKED`, or `INVALID OUTPUT`. Selection shows deterministic ID, direction, current item, 0–10 tick progress, target type, and operational state in the existing compact HUD.
- Preserve single-tile repeated placement; add a directional ghost and temporary port markers while placing a Conveyor, selecting the building, or showing the development overlay. Keep water, roads, structures, blocking scenery, occupied tiles, and map bounds invalid. Do not add drag placement.
- Add a development-only conservation audit. For each resource, reconcile initial local quantity plus production against machine buffers, Conveyor slots, Storage, and tracked recipe consumption/output so duplication or loss is detectable without changing the construction ledger.
- Add the real-simulation logistics review at `?debug=1&review=logistics&case=<id>` for `straight-eastbound`, `northbound-line`, `corner-path`, `extractor-output`, `conveyor-to-smelter`, `smelter-to-storage`, `blocked-destination`, `full-smelter-input`, `full-storage`, `invalid-resource-smelter`, `two-sources-one-destination`, and `complete-chain`.
- Reset ordinary play to the Headquarters-only map, starting construction inventory, no session buildings or belts, no Conveyor or machine items, empty progress, initial building/item IDs and audit counters, default `EAST` placement direction, `POWER 0/0`, tick 0/`00:00`, 1×, and unpaused. Logistics review resets to its own deterministic scenario snapshot.
- Test all four directions and both rotations; exact ports and wrong-side rejection; direct-transfer prohibition; 10-tick movement, corners, pause/speed determinism, block/resume; every machine/Conveyor/Storage transfer; stable-ID conflicts; conservation; construction-ledger isolation; reset; and all previous tests.
- At the Milestone 8 boundary, leave splitters, special mergers, underground belts, crossings, multiple lanes, drag paths, building rotation, manual/direct/global transfer, construction-wallet collection, Generator fuel, trade, faction logistics/AI, asteroid timing, destruction, and narrative reset untouched. Later sections record the approved trade/faction/catastrophe additions; the other systems, including narrative reset, remain excluded from the release.

## 9. Industrial faction behavior

**Status: complete.**

- Keep the fixed Foundry base territory and all future expansion footprints authored in `data/foundry.json`. The predefined export-yard annex at tiles x=30–31/y=13–14 is reserved from the opening state; it becomes visibly claimed only during phase 3. Player placement inside Foundry territory returns `FACTION TERRITORY — FOUNDRY`, while the Foundry waits instead of overwriting a player structure if an authored site is unexpectedly unavailable.
- Run exactly five deterministic phases: phase 0 Core Online; phase 1 Extraction Expansion; phase 2 Processing Expansion; phase 3 Storage and Annex; and phase 4 Trade Ready. Ordinary phase starts are ticks 450, 1050, and 1800; phase 4 requires tick 2400 or later plus at least 3 Metal Plates in Foundry Storage. Accelerated review uses ticks 10, 60, 140, and 240 with 10-tick construction durations.
- Construct only the authored sites: Extractor `(22,11)` 2 × 2; eastbound Ore Conveyor `(24,12)`; Smelter `(25,11)` 2 × 2; eastbound Plate Conveyor `(27,12)`; Storage `(28,11)` 2 × 2; and export-yard annex `(30,13)` 2 × 2. Ordinary construction durations are 40, 20, 60, 20, 60, and 80 ticks respectively.
- Reuse real bounded inventories, per-owner power allocation, production cycles, directional one-slot Conveyor items, atomic transfer, and owner-separated conservation. Foundry state never mutates the player construction wallet, player machines, player items, player power, or player deterministic ID sequences.
- Record `FOUNDRY_CORE_ONLINE`, `FOUNDRY_EXTRACTION_STARTED`, `FOUNDRY_PROCESSING_STARTED`, `FOUNDRY_ANNEX_COMPLETED`, and `FOUNDRY_TRADE_READY` in the authoritative faction log with deterministic ID, tick, faction, and relevant site/structure references. Surface important entries through compact temporary notifications, not browser-style cards.
- Provide the real-simulation Foundry review at `?debug=1&review=foundry&case=<id>` for ten exact cases covering phase 0, construction, extraction, processing, moving Ore, annex, Plate delivery, trade readiness, pause, and reset. Verify timing, pause/1×/2× determinism, idempotent phases, territory, cross-owner rejection, long-run conservation, exact reset, and prior player-chain regressions.
- End the Milestone 9 boundary at the readiness signal. The actual one-shot contract is now implemented only by Milestone 10; prices beyond its fixed terms, negotiation, generalized planning AI, procedural or hostile expansion, combat, Meridian behavior, asteroid systems, destruction, narrative loop reset, and persuasion remain excluded there.

## 10. Trading

**Status: complete.**

- Consume only the authoritative `FOUNDRY_TRADE_READY` event to move the one `foundry-plates-01` contract from `LOCKED` to `OFFER_AVAILABLE`. Accept explicitly by selecting any Foundry-owned structure and pressing `T` or clicking the bottom-HUD `T ACCEPT CONTRACT` action; show the fixed terms as `4 PLT > 2 CIR +1`.
- Add the unique Trade Station as build shortcut `6`, unlocked by accepting the offer and hidden again after completion. It costs 4 construction-ledger Metal Plates and requires no power. Give it one player-owned capacity-4 cargo inventory that accepts only physical Metal Plates through its fixed west input; add Storage's fixed east Plate output so the route remains Conveyor-based rather than hidden or proximity-driven.
- Keep the authoritative states exactly `LOCKED`, `OFFER_AVAILABLE`, `ACCEPTED/LOADING`, `IN_TRANSIT`, and `COMPLETED`. Insufficient cargo waits without mutation; at 4/4, remove exactly 4 station Plates atomically and dispatch once.
- Run one visible packet for exactly 30 processed simulation ticks. Pause freezes transit; 1× and 2× produce the same arrival tick. Completion grants exactly 2 Circuits to the player construction ledger and increases Foundry standing from 0 to 1 exactly once.
- Record deterministic `TRADE_OFFER_AVAILABLE`, `TRADE_CONTRACT_ACCEPTED`, `TRADE_CARGO_DISPATCHED`, and `TRADE_CONTRACT_COMPLETED` events. Ordinary reset removes the player Trade Station/cargo, relocks the offer, clears completion/standing/events, and restores initial trade IDs and construction balances.
- Provide `?debug=1&review=trade&case=<id>` for `offer-locked`, `offer-available`, `contract-accepted`, `station-loading`, `station-ready`, `packet-in-transit`, `trade-completed`, `insufficient-cargo`, `paused-in-transit`, and `reset-offer-locked`. Test exact/excess/insufficient cargo, ownership rejection, conservation with external cargo removal, event/idempotency rules, pause/speed timing, reward atomicity, reset, HUD/input, assets, and the real Canvas route.
- Do not add changing prices, currency, negotiation, multiple offers, repeatable contracts, merchant AI, a market screen, Meridian behavior, warnings, catastrophe systems, or loop/persuasion mechanics.

## 11. Research faction behavior

**Status: complete.**

- Begin Meridian at `MONITORING` with an empty Research event log and deterministic event sequence. The sensor's quiet presentation sweep may animate from simulation ticks, but it owns no economy, technology tree, power demand, production, or AI plan.
- Observe only one internally consistent `TRADE_CONTRACT_COMPLETED` event for contract `foundry-plates-01`, faction `FOUNDRY`, completion count 1, and the authoritative completed tick. Similar UI text, incomplete trade state, wrong owners, duplicate events, and Foundry standing alone cannot trigger the response.
- Schedule the one response at `max(3600, trade completed tick + 20)`. Without the canonical completed trade, remain `MONITORING` indefinitely. Pause processes no ticks; 1× and 2× reach the same outcome at the same tick.
- At the scheduled tick, change once to `UNUSUAL_READING`, hold the authored confirmed-reading sensor frame, and emit exactly one `MERIDIAN_ANOMALY_DETECTED` event with deterministic ID and source trade references. Show the compact selected-sensor status and an eighty-tick, non-blocking scientist report in the existing equipment HUD.
- Keep Foundry standing as a displayable story variable only. The Research transition must not change or consume resources, transactions, standing, structures, power, production, cargo, contract state, or faction behavior, and it unlocks nothing in Milestone 11.
- Make reset restore exact tick-0 `MONITORING`, null source/schedule/detection fields, an empty Research event log, and `nextEventSequence` 1 while ordinary world reset separately restores its earlier systems.
- Provide `?debug=1&review=research&case=<id>` for `monitoring`, `waiting-for-trade`, `scheduled-response`, `unusual-reading`, `paused-before-detection`, `late-trade-response`, and `reset`. Test early and late completion timing, missing and malformed prerequisites, pause/speed determinism, one-event idempotency, reset, ownership/state isolation, native integer rendering, and the real Canvas presentation.
- Do not add warning escalation, sensor-pulse effects, light or palette changes, rumble or warning audio, asteroid countdown or impact, destruction, loop reset, retained knowledge, trust, persuasion, or a broader Research economy.

## 12. Warning events

**Status: complete.**

- Retain canonical `MERIDIAN_ANOMALY_DETECTED` provenance from `MERIDIAN`, status `UNUSUAL_READING`, and contract `foundry-plates-01` when it is present by the release deadline. Milestone 14 supersedes the earlier indefinite-`CALM` fallback: missing, late, or malformed Research provenance selects an explicit deadline source without changing Research or Trade.
- Schedule the first warning at strict tick 4200 in every ordinary run. Then emit exactly one each of `WARNING_SENSOR_PULSE`, `WARNING_SKY_SHIFT`, `WARNING_SHADOW_PASS`, and `WARNING_SIGNAL_BREAKUP` at 4200, 4350, 4500, and 4650. Preserve deterministic IDs and either the complete valid Research/trade source chain or the explicit tick-4200 deadline provenance.
- Present the four stages with the coordinated cyan pulse, restrained warning-light frames, moving airborne shadow, warning badges, localized scanlines/glitch strips, compact reports, quiet factory ambience, rising anomaly layer, one pitch-varied sensor ping, and low rumble. Presentation reads warning state and never creates or advances events.
- Keep reduced-flash, reduced-motion, music volume, and sound-effect volume in interface/presentation state outside the deterministic world. These settings persist across development reset and ordinary clean restart, never change event ticks, and do not become simulation inputs.
- Make warning reset restore exact tick-0 `CALM`, null observed sources, fixed scheduled tick 4200, a null current stage, empty completed-stage/event arrays, and `nextEventSequence` 1 while leaving presentation preferences unchanged.
- Provide `?debug=1&review=warnings&case=<id>` for `calm`, `awaiting-warning`, `sensor-pulse`, `sky-shift`, `shadow-pass`, `signal-breakup`, `paused-before-shadow`, and `reset`. `[`/`]` cycle cases and `Shift+R` restores the selected fixture; staged cases are frozen for stable visual review.
- Test canonical and malformed prerequisites, exact schedule boundaries, pause/speed determinism, one-event idempotency, provenance, reset, economy/map/trade/AI isolation, options persistence, audio lifecycle, native integer rendering, assets, and the real Canvas presentation.
- Stop before any asteroid approach/entry, impact, building damage, destruction, or ending behavior. Narrative loop reset, retained knowledge, trust, and persuasion are excluded from the approved release rather than deferred from Milestone 12.

## 13. Asteroid catastrophe and ending

**Status: complete and verified.**

- Preserve the completed `SIGNAL_BREAKUP` state/event at tick 4650 (`07:45`) and add exact catastrophe states/events at `ASTEROID_VISIBLE` 4660 (`07:46`), `INCOMING_CONFIRMED` 4680 (`07:48`), `SYSTEM_FAILURE` 4700 (`07:50`), `NEAR_IMPACT` 4715 (`07:51.5`), `IMPACT` 4720 (`07:52`), `DESTROYED` 4724 (`07:52.4`), and `ENDING` 4730 (`07:53`). Player progress may not delay or reorder them.
- Keep normal camera, placement, production, logistics, faction, trade, Research, warning, options, and interface behavior active through tick 4719. Processing `IMPACT` at tick 4720 must stop normal gameplay and player commands exactly once; only the short catastrophe state may advance afterward.
- Integrate the coordinated five-image family: six-frame `asteroid_entry.png`, five-frame `impact_sequence.png`, six-frame `final_debris.png`, opaque `destroyed_world.png`, and opaque `ending_signal_lost.png`. These sheets collectively provide approach, contact/shock, debris/failure, destroyed-world, and ending presentation without unrelated one-off substitutes. Keep all native pixels, master-palette discipline, upper-left lighting where applicable, hard alpha or intentional opacity, integer positioning, and the same equipment-frame interface language.
- Present `INCOMING_CONFIRMED` as a compact non-blocking Meridian report. `SYSTEM_FAILURE` and `NEAR_IMPACT` may intensify interference but cannot falsely stop simulation, hide essential state, or lock controls before impact.
- At `IMPACT`, use reduced-flash-safe contact and reduced-motion-safe displacement with identical authoritative timing. Reach a readable terminal destroyed composition at 4724, then one tragic ending screen at 4730 with a single ordinary restart action.
- Make restart reconstruct every canonical opening world/story field: Headquarters-only player state, resources and deterministic IDs, unused deposit, default direction, 0/0 player power, Foundry phase 0, locked trade/zero standing, Meridian `MONITORING`, warnings `CALM`, initial catastrophe state, tick 0, 1×, and unpaused. Music/SFX and reduced-effect preferences may persist because they are presentation state.
- Provide isolated deterministic catastrophe review/verification cases sufficient to inspect every boundary, pre-impact activity, exact impact freeze, reduced-effects modes, destroyed state, ending state, and clean restart. Do not invent ordinary-play shortcuts or a replayable post-impact simulation.
- Verify exact ticks, one-event idempotency, pause/1×/2× determinism, normal gameplay through 4719, full gameplay freeze from 4720, economy/story isolation after impact, restart cleanliness, audio lifecycle, palette/alpha/frame completeness, integer rendering, console cleanliness, and real-Canvas captures.
- Acceptance record: 331 tests pass; all 75 audited visual assets pass; all eight finale fixtures and eight `Shift+R` resets pass; the real continuous path observes every exact stage tick; six native Canvas captures are saved; and Edge reports zero console, page, request, or response errors.
- Do not add an automatic or narrative loop reset, retained knowledge, trust, persuasion, planetary defense, alternate timeline or ending, dialogue branch, or post-impact progression. A time-loop expansion may be reconsidered only as a separate future version and is not promised by this plan.

## 14. Final MVP integration, onboarding, polish, and release candidate

**Status: complete.**

- Place the canonical tick-0 world behind a restrained opening screen containing only the title, subtitle, New Game, Controls, and Audio/Accessibility. Starting a game reconstructs the exact ordinary opening state.
- Provide one compact controls reference from both opening and pause, one four-item pause menu, and a confirmation before pause-menu restart. The terminal ending's displayed command remains an ordinary clean new game.
- Add the ten-stage optional objective line derived from authoritative structures, inventories, trade, Research, and warning state. Keep it monotonic, hideable with `G`, presentation-only, and free of destruction spoilers.
- Preserve independent music/SFX steps, reduced flash, and reduced motion before and during play. Do not require audio autoplay before a player gesture.
- Complete the ordinary no-fixture audit using only public game commands, targeting construction/trade actions near ticks 600/1200/1800/2400/3000. Certified observed milestones are Generator 605, Extractor 1206, functioning factory 1869, offer acceptance 2409, visible station cargo 3026, reward 3078, and Meridian 3600; fixed warnings remain 4200/4350/4500/4650 and the finale remains 4660/4680/4700/4715/4720/4724/4730.
- Protect the only required processing line by atomically rejecting a duplicate player Smelter or Storage. Keep all invalid spending, faction-site protection, trade/reward, Research transfer, warning/finale idempotency, impact, and restart safeguards covered by regression tests.
- Build an allowlisted static release with `npm run build` into `dist/`, and serve it with `npm run preview`. Exclude development review data/modules, generated sheets, prompts, screenshots, references, tests, scripts, audit output, and absolute local paths.
- Keep fixtures available only in the development build behind explicit `?debug=1`; remove their activation paths and data from the release.
- Verify the real development and release Canvas applications, accessibility combinations, audio controls, exact timeline, clean restart, native/integer rendering, assets, requests, and console output. Capture the required real release-build screenshots.
- Stop at the finished single-playthrough MVP. Do not add time-loop behavior, retained knowledge, trust, persuasion, planetary defense, alternate endings, additional factions/contracts, research trees, procedural content, save slots, combat, new production chains, autonomous strategic AI, or post-impact progression.
