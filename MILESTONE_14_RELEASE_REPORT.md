# Redirect Loop — Milestone 14 Release Report

## Final status

Milestone 14 is complete. `Redirect Loop` is a finished single-playthrough MVP release candidate: the player starts from a clean world, constructs one iron-production line, observes the Foundry Compact expansion, completes its single fixed contract, triggers Meridian's anomaly response, experiences the fixed warning and catastrophe sequence, reaches the tragic ending, and may begin an ordinary clean new game.

There is no narrative time loop in this release.

## Certified acceptance summary

| Check | Result |
|---|---|
| Automated tests | 354 passed, 0 failed |
| Visual asset validation | 75 passed, 0 errors |
| Deterministic release build | 149 runtime files in `dist/` |
| Development application | Passed through `ENDING` at tick 4730 |
| Production release | Passed through `ENDING` at tick 4730 |
| Reduced-effects production release | Passed through `ENDING` at tick 4730 |
| Real release Canvas screenshots | 12 of 12 captured at opaque 480 × 270 |
| Browser/server diagnostics | 0 errors, 0 warnings; 1,159 recorded responses succeeded |
| Rendering audit | Integer/native rendering passed; smoothing disabled; no fractional draw, translation, or non-native scale violations |
| Audio audit | All 10 runtime WAVs observed; no playback before player input |
| Pause and restart | Pause froze authoritative time; pause-menu and terminal restarts returned clean ordinary worlds |
| Fixture separation | Development fixtures available only when explicitly debug-enabled; excluded from production |

The certified live run used the real Canvas application and only public player controls. It did not use a review fixture or directly modify game state.

## Canonical release timeline

| Time | Tick | Event |
|---:|---:|---|
| 07:00 | 4200 | `SENSOR_PULSE` |
| 07:15 | 4350 | `SKY_SHIFT` |
| 07:30 | 4500 | `SHADOW_PASS` |
| 07:45 | 4650 | `SIGNAL_BREAKUP` |
| 07:46 | 4660 | Asteroid visible |
| 07:48 | 4680 | Incoming object confirmed |
| 07:50 | 4700 | System failures begin |
| 07:51.5 | 4715 | Impact imminent |
| 07:52 | 4720 | Impact; ordinary gameplay freezes |
| 07:52.4 | 4724 | World destroyed |
| 07:53 | 4730 | Terminal ending screen |

The warning deadline is strict. Valid pre-deadline Meridian detection retains its complete trade/Research provenance. Missing or late optional progression uses an explicit tick-4200 deadline source so the ending remains unavoidable without falsely completing trade, Research, or objectives.

## Ordinary playthrough audit

The uninterrupted gameplay portion took 236.350 seconds at 2× speed. Opening to ending took 236.847 seconds. The authored 1× simulation duration remains exactly 7 minutes 53 seconds; a first-time player will take longer while reading and placing.

| Milestone | Observed tick |
|---|---:|
| Biomass Generator placed | 605 |
| Iron Extractor placed | 1206 |
| Functioning Smelter/Storage route | 1869 |
| Foundry contract accepted | 2409 |
| Trade Station cargo visibly loading | 3026 |
| Contract completed; 2 Circuits and +1 standing granted | 3078 |
| Meridian unusual reading | 3600 |
| Ending | 4730 |

The fixed wallet funds the intended Generator, Extractor, Smelter, Storage, Trade Station, and eight Conveyors. Duplicate player Smelters and Storages are rejected atomically so the required one-line route cannot be lost to that common mistake. Invalid placements and invalid cargo consume nothing; trade rewards, standing, Meridian progression, warnings, and finale events remain one-shot.

## Contextual objective sequence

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

The line is optional, hideable, monotonic, presentation-only, and derived from authoritative state. It never reveals the catastrophe in advance.

## Major final corrections

- Added the restrained opening, compact controls reference, Canvas-native audio/accessibility screen, pause menu, restart confirmation, and optional objective line.
- Ensured every complete frame resets the offscreen Canvas context before rendering.
- Protected the required line by rejecting duplicate player Smelters and Storages without spending resources or advancing IDs.
- Made the release catastrophe deadline deterministic at tick 4200 without fabricating progression state.
- Added coordinated, reproducible Foundry communication and Meridian scan cues, with independent music/SFX volume and gesture-gated playback.
- Restricted accelerated Foundry timing and all review routes to explicit development/debug use.
- Removed review-only data and activation paths from production through a deterministic allowlisted build.
- Added a real-page live acceptance harness covering opening-to-ending play, accessibility, audio, rendering invariants, fixture isolation, and clean restart.
- Reconciled the planning, timing, art, asset, and release documentation with the certified build.

## Run, test, build, and preview

From the project directory:

- `npm run dev` — serve development at `http://127.0.0.1:4173/`
- `npm test` — run all 354 automated tests
- `npm run verify:assets` — validate the 75 final visual assets
- `npm run build` — recreate the deterministic release in `dist/`
- `npm run preview` — serve the production release at `http://127.0.0.1:4174/`
- `npm run verify:live` — run the complete real-page acceptance and recapture release evidence

The release must be served over HTTP. Direct `file://` loading is not supported.

## Release screenshots

All captures came from the real production Canvas page:

1. `screenshots/milestone-14-release/01-opening-screen.png`
2. `screenshots/milestone-14-release/02-first-objective.png`
3. `screenshots/milestone-14-release/03-functioning-factory.png`
4. `screenshots/milestone-14-release/04-foundry-trade.png`
5. `screenshots/milestone-14-release/05-meridian-scan.png`
6. `screenshots/milestone-14-release/06-warning-escalation.png`
7. `screenshots/milestone-14-release/07-asteroid-visible.png`
8. `screenshots/milestone-14-release/08-near-impact.png`
9. `screenshots/milestone-14-release/09-destroyed-world.png`
10. `screenshots/milestone-14-release/10-ending-screen.png`
11. `screenshots/milestone-14-release/11-pause-accessibility.png`
12. `screenshots/milestone-14-release/12-ending-reduced-effects.png`

The machine-readable live record is `work/milestone-14-live-audit.json`.

## Known limitations and deferred polish

- The map, Foundry expansion, contract, Meridian response, warning schedule, catastrophe, and ending are handcrafted and deterministic.
- Fixed machine ports and cardinal Conveyor direction are the main first-run learning burden. Port markers, compact controls, status text, and contextual objectives mitigate it.
- Brief transmissions temporarily replace the lower-HUD objective line by design.
- The wallet funds the intended route and eight belts, but deliberate excessive Conveyor placement can exhaust Metal Plates. There is no demolition, refund, or undo action; restart is the recovery.
- The Biomass counter uses a coordinated construction-material bundle with an explicit label. A dedicated Biomass icon is deferred polish.
- Most machinery uses strong static building art plus status badges rather than full working, fill, and damage animation families.
- Professional audio mastering, compressed commercial formats, richer machine/UI sounds, mobile controls, gamepad support, and save slots remain deferred.

## Explicit release boundary

This release contains no time loop, retained knowledge, trust system, persuasion system, planetary defense, post-impact progression, alternate ending, additional faction, additional contract, general market, research tree, procedural map, save system, combat, new production chain, or autonomous strategic AI.

Development stops at this finished single-playthrough MVP release-candidate boundary.
