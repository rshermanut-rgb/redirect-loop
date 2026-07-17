# Redirect Loop — Prototype Asset Manifest

## Conventions

- Dimensions are per frame unless a sheet size is explicitly stated.
- All sprites are PNG, use the approved 32-color palette, have hard pixel edges, and are drawn at native resolution.
- `Transparency: Yes` means a fully transparent background with no semi-transparent edge pixels. Screen overlays may use controlled alpha at runtime.
- **Pre-implementation: Yes** means the asset must be approved before the related feature is implemented visually. It does not block the non-visual project shell or isolated simulation tests.
- Filenames are repository-relative and may be packed into atlases during the approved asset milestone without changing their logical names.
- A frame count labelled `current` describes the shipped release. Other target counts document possible coordinated future-art families unless the applicable milestone status or release gate explicitly marks them as required. Milestone status sections and `approved`/`missing` labels are the source of truth for current integration.

## Milestone-01 foundation status

The visual-foundation milestone created and integrated static, one-frame versions of the terrain, water, coast, roads, trees, environmental details, player headquarters, iron extractor, biomass generator, smelter, storage, conveyor sections, two Foundry Compact buildings, Meridian sensor, five resource icons, faction markers, interface frame, and warning indicator. Their coordinated source sheets and exact prompts are preserved under `assets/visual/generated/` and `assets/prompts/`.

These are approved prototype-foundation images, not a claim that later animation requirements are complete. At that milestone, working, idle, damage, construction, smoke, portrait, trade-station, warning-sequence, destruction, and asteroid frames were still missing. The later milestone-status sections below are the current authority; the original static screen must not be used to infer implemented gameplay.

The player machinery shown together in the visual-foundation composition is retained as development/review material only. Ordinary play begins with the player Headquarters and open construction space; the Generator, Extractor, Smelter, Storage, and Conveyors must be player-built.

For the live foundation screen, the approved terrain set contains four ground variants, two water variants, two coast pieces, one rock tile, four road pieces, six trees, six environmental details, and one 16 × 16 iron marker. That compact set is sufficient for the fixed ten-minute prototype map; more variants are optional polish only if a later screenshot exposes distracting repetition.

## Milestone-03 map-and-camera status

The map-and-camera milestone adds a coordinated four-state bitmap cursor and a native bitmap font. `cursor_tile.png` is a 72 × 18 horizontal sheet containing four 18 × 18 frames: default pointer, terrain hover, selectable/selected tile, and middle-drag navigation. `pixel_font.png` is a 128 × 60 sheet of 96 transparent 8 × 10 glyph cells. Both use integer-coordinate nearest-neighbor rendering. The cursor concept, exact generation prompt, and extraction procedure are preserved in the project; the font was constructed and palette-checked locally to remove the milestone-01 system-font exception. Earlier prompt, script, audit, and screenshot filenames use `milestone-02` as a legacy filename prefix, but milestone 3 in `PLAN.md` is canonical.

## Milestone-04 placement-asset status

The placement-interface review adds one coordinated, approved family covering exactly five future buildable items—Biomass Generator, Iron Extractor, Smelter, Storage, and Conveyor—plus a separate cancel command. It includes six 16 × 16 menu glyphs, four 20 × 20 slot treatments, four 18 × 18 placement cursors, six footprint overlays, and neutral/valid/invalid ghost frames at native building size. The exact image-generation prompt is preserved at `assets/prompts/milestone-04-placement-interface.txt`; the generated family sheet is preserved at `assets/visual/generated/milestone-04-placement-interface-source.png`; and deterministic cleanup/extraction is preserved in `scripts/extract_milestone_04_assets.py`.

These images were approved for Milestone 05 through the authored, non-mutating Milestone 04 review fixtures. That review did not calculate placement validity, charge costs, construct buildings, move conveyor items, or alter the map. Milestone 06 now uses the approved unavailable slot for authoritative affordability while leaving the item selectable for inspection.

## Milestone-05 building-placement status

Milestone 05 reused the approved placement family and existing native-size building sprites without adding or changing graphical assets. The menu icons, slot states, normal/valid/invalid ghosts, footprint overlays, placement cursors, and normal static building art entered the real placement flow there. Brief success, invalid, and cancellation feedback used the approved ghost, footprint, and cursor frames; no crude substitute, construction animation, or new audio was introduced. Working-machine frames, Conveyor/item art, construction effects, portraits, trade art, warnings, destruction, and catastrophe art were gated at that boundary; the later status sections identify which families have since been completed.

The four distant, non-claimable ore traces currently reuse the approved iron marker; the live HUD reports them as unavailable. If playtesting shows that this is visually ambiguous, create one coordinated unavailable-trace variant before production tuning rather than applying a runtime tint or improvised symbol.

| Future buildable | Footprint | Placement requirement | Prototype purpose |
|---|---:|---|---|
| Biomass Generator | 2 × 2 tiles | Open ground | Supplies power |
| Iron Extractor | 2 × 2 tiles | Iron deposit | Extracts iron ore |
| Smelter | 2 × 2 tiles | Open ground | Converts ore into plates |
| Storage | 2 × 2 tiles | Open ground | Holds materials |
| Conveyor | 1 × 1 tile | Open ground | Moves items between buildings |

The current foundation iron marker is a single 16 × 16 visual marker within the extractor's 2 × 2 footprint. Milestone 05 verified that it remains readable beneath the approved extractor preview and that the live validator detects it anywhere inside the footprint; a larger variant family is not required. At that boundary, machine animation, construction effects, portraits, trade art, warning sequences, destruction, and catastrophe assets were missing or static. Milestones 7–10 supply their documented state, logistics, Foundry, and fixed-trade families; the remaining gaps stay explicit below.

## Milestone-06 resource and power status

Milestone 06 adds no new raster art. The compact HUD reuses the five coordinated foundation counters with explicit bitmap labels so state remains readable without a programmer-art substitute:

- `construction_materials.png` temporarily represents Biomass beside the `BIOMASS` label.
- `iron_ore.png` represents Iron Ore beside the `IRON ORE` label.
- `iron_plate.png` represents Metal Plates beside the `M PLATES` label; Metal Plates is the canonical name replacing the earlier Iron Plates wording.
- `sensor_components.png` represents Circuits beside the `CIRCUITS` label; Circuits is the same prototype resource formerly called Sensor Components, not a fifth resource.
- `power.png` accompanies the global used/capacity total.

The Biomass counter reuse is visually coordinated but not semantically exact. A dedicated 12 × 12 Biomass bundle icon remains documented deferred polish rather than a release blocker. The existing Circuits image already reads as technical components and needs only its clarified label. If either is revisited, it must be part of a coordinated resource-art batch rather than an unrelated one-off image.

Powered, unpowered, and no-power-required states used the approved bitmap font in Milestone 06. Milestone 07 adds the coordinated `status_badges.png` family described below rather than a geometric or runtime-drawn substitute.

## Milestone-07 production-state status

Milestone 07 adds one coordinated 80 × 10 status sheet containing eight native 10 × 10 frames: running dim, running bright, online, idle, unpowered, starved input, blocked output, and logistics disconnected. The exact generation prompt is preserved at `assets/prompts/milestone-07-machine-state-indicators.txt`; the generated source is preserved at `assets/visual/generated/milestone-07-machine-state-indicators-source.png`; and deterministic cleanup/extraction is preserved in `scripts/extract_milestone_07_assets.py`.

The two running frames provide the restrained pixel pulse required for active-machine feedback. Selected-building bitmap text supplies the exact state name, power state, stepped cycle progress, and local quantities, so the icon never carries tutorial-critical meaning alone. Cycle progress uses the approved bitmap font as an eight-step meter such as `[==------]`, rather than a smooth or programmer-drawn bar.

The main building sprites were not regenerated. Their full 4-frame working loops, idle variants, Storage fill frames, smoke, and damage frames remain missing future targets. Static approved buildings plus the coordinated status family are the honest Milestone 07 visual boundary. Production review uses the same real sprites and badges as ordinary play and introduces no review-only substitute art.

## Milestone-08 directional-logistics status

Milestone 08 requires one coordinated family derived from the approved `conveyor_sections.png` design: four native 16 × 16 cardinal Conveyor loops, distinct 6 × 6 maximum Iron Ore and Metal Plate items, and restrained input/output port markers. It must not introduce an unrelated belt style or runtime-drawn item primitives.

The exact prompt, built-in generated source, and deterministic extraction record are preserved at `assets/prompts/milestone-08-directional-conveyors-and-items.txt`, `assets/visual/generated/milestone-08-directional-conveyors-and-items-source.png`, and `scripts/extract_milestone_08_assets.py`. The extracted family passes the strict palette, alpha, dimensions, and frame-completeness audit. It also passed review in the real Canvas application through all six required live captures.

The target family contains four animation frames for each of `NORTH`, `EAST`, `SOUTH`, and `WEST`; no pixels are rotated at runtime. Corners are produced by adjacent Conveyors with different stored directions, so a separate curved simulation tile is not required. Port markers appear only during Conveyor placement, building selection, or the development overlay. Item sprites use silhouette and value differences, remain readable over every direction, and are never substituted with circles, squares, CSS, or Canvas geometry.

## Milestone-09 Foundry-expansion status

Milestone 09 adds one coordinated Foundry Compact family, not unrelated one-off images. The exact generation prompt and settings are preserved at `assets/prompts/milestone-09-foundry-expansion-family.txt`; the 1536 × 1024 generated source is preserved at `assets/visual/generated/milestone-09-foundry-expansion-family-source.png`; and deterministic crop, nearest-neighbor reduction, palette mapping, hard-alpha cleanup, and extraction are preserved in `scripts/extract_milestone_09_assets.py`.

The four final sheets are `foundry_structures.png` (four completed 32 × 32 structures), `foundry_construction.png` (six registered 32 × 32 construction states), `foundry_territory.png` (four 16 × 16 boundary/reservation treatments), and `foundry_conveyor_fittings.png` (four 16 × 16 direction-matched ownership fittings). All finals use hard transparency, the approved master palette, upper-left lighting, native 2 × 2/1 × 1 registration, and the same warm Foundry outline/status-light language. They pass the strict palette, alpha, magenta, dimensions, and frame-completeness audit.

At the Milestone 09 acceptance boundary, the construction family honestly covered the authored Foundry sites and annex activation but did not yet complete player construction, full working loops, damage/destruction frames, the Compact portrait, Trade Station, trade packet, Meridian, warning, or catastrophe families. `FOUNDRY_TRADE_READY` used interface text/status only there. The Milestone 10 section below supersedes the two trade-art omissions without changing the remaining gaps.

## Milestone-10 fixed-trade status

Milestone 10 adds one coordinated Foundry-trade family, generated and corrected as a batch rather than as unrelated one-off pictures. The exact prompt is preserved at `assets/prompts/milestone-10-foundry-trade-family.txt`; the 1536 × 1024 generated source is preserved at `assets/visual/generated/milestone-10-foundry-trade-family-source.png`; and deterministic crop, nearest-neighbor reduction, master-palette mapping, and hard-alpha extraction are preserved in `scripts/extract_milestone_10_assets.py`.

The five final assets are `trade_station.png` (five registered 32 × 32 contract/cargo states), `ghost_trade_station.png` (three registered 32 × 32 placement states), `trade_packet.png` (four 8 × 8 transfer frames), `standing.png` (one 12 × 12 mechanical standing icon), and `build-icons/trade_station.png` (one 16 × 16 build glyph). All use the approved palette, upper-left light, native integer registration, and hard transparency. The Trade Station extends the cool player-machinery family while a restrained amber channel lamp communicates Foundry contact.

This family completes the visual needs of the one fixed one-shot contract. The Milestone 11 section below supersedes the earlier Meridian animation/scientist/telemetry omissions, Milestone 12 supersedes the warning-family omission, and completed Milestone 13 supplies the catastrophe family. Trade transfer audio, Trade Station damage frames, player and Foundry portraits, and interactive dialogue chrome remain optional polish rather than current release requirements. The milestone does not imply a vehicle system, currency, general market, multiple offers, or repeatable trade content.

## Milestone-11 Research-detection status

Milestone 11 adds one coordinated Meridian Research family for the smallest approved post-trade response. The exact batch prompt is preserved at `assets/prompts/milestone-11-research-detection-family.txt`; the 1536 × 1024 generated source is preserved at `assets/visual/generated/milestone-11-research-detection-family-source.png`; and deterministic crop, nearest-neighbor reduction, master-palette mapping, hard-alpha cleanup, and extraction are preserved in `scripts/extract_milestone_11_assets.py`.

The three final sheets are `research_sensor_sweep.png` (six registered 32 × 48 frames in a 192 × 48 sheet), `institute_scientist.png` (four registered 32 × 32 portraits in a 128 × 32 sheet), and `research_telemetry.png` (three registered 12 × 12 glyphs in a 36 × 12 sheet). They use the approved Research cyan/steel family, upper-left light, native integer registration, hard transparency, and no runtime geometric substitutes. The final files pass the strict palette, alpha, magenta, dimensions, and frame-completeness audit.

These assets cover `MONITORING`, the held `UNUSUAL_READING` sensor state, selected-sensor status, and the one non-blocking scientist report. They deliberately stop before warning escalation; the separate Milestone 12 family below supplies that layer, and completed Milestone 13 supplies asteroid, impact, destruction, and ending art. Reset, retained-knowledge, trust, and persuasion art are not part of the approved release.

## Milestone-12 warning-escalation status

Milestone 12 adds one coordinated pre-catastrophe warning family. The exact batch prompt is preserved at `assets/prompts/milestone-12-warning-family.txt`; the 1536 × 1024 generated source is preserved at `assets/visual/generated/milestone-12-warning-family-source.png`; and deterministic crop, nearest-neighbor reduction, master-palette mapping, hard-alpha cleanup, registration, warning-light construction, and scanline construction are preserved in `scripts/extract_milestone_12_assets.py`.

The six final runtime images are `sensor_pulse.png` (six registered 48 × 48 frames), `moving_shadow.png` (four registered 96 × 64 frames), `warning_signals.png` (four registered 12 × 12 badges), `glitch_strips.png` (eight registered 480 × 8 strips), `warning_light.png` (three registered 448 × 192 aperture treatments), and `warning_scanlines.png` (one 16 × 12 repeat tile). All final images use the approved 32-color palette, native integer registration, hard alpha where required, and no surviving magenta. They stop before any asteroid, impact, damage, destruction, smoke, reset, knowledge, or persuasion imagery.

The exact audio direction is preserved at `audio/prompts/milestone-12-warning-audio.txt`, and `scripts/generate_milestone_12_audio.py` reproducibly creates four mono 22.05 kHz, 16-bit PCM WAV prototype masters: the quiet factory bed, anomaly layer, sensor ping, and warning rumble. The running prototype consumes these WAV files directly. They are intentionally temporary prototype masters; final mixing, mastering, and OGG/MP3 fallback packaging remain deferred and must not be reported as complete.

## Milestone-13 catastrophe-and-ending status

Milestone 13 is complete and verified. One coordinated family supplies the asteroid approach, compact confirmation/failure accents, impact, destroyed aftermath, and tragic ending required by the fixed ticks 4660, 4680, 4700, 4715, 4720, 4724, and 4730. The exact prompt, built-in source, and deterministic extraction record are `assets/prompts/milestone-13-catastrophe-family.txt`, `assets/visual/generated/milestone-13-catastrophe-family-source.png`, and `scripts/extract_milestone_13_assets.py`.

The five final runtime images are `asteroid_entry.png` (six registered 128 × 96 frames), `impact_sequence.png` (five registered 224 × 160 frames), `final_debris.png` (six registered 48 × 40 frames), `destroyed_world.png` (one opaque 448 × 192 aperture plate), and `ending_signal_lost.png` (one opaque 480 × 270 ending plate). This coordinated family consolidates the earlier planned trail, contact, shockwave, smoke, scorch, debris, building-destruction, reduced-flash, and ending one-offs. Reduced-effects behavior uses the same authored sheets with presentation-only rules. Bespoke damage sheets for every earlier building remain optional polish, not missing Milestone 13 requirements.

`scripts/generate_milestone_13_audio.py` reproducibly creates the four shipped finale WAV masters: `asteroid_approach.wav`, `finale_escalation.wav`, `impact.wav`, and `terminal_signal_loss.wav`. All are mono 22.05 kHz, 16-bit PCM. Final mixing/mastering and optional OGG/MP3 packaging remain polish rather than release blockers.

Acceptance passed with 331 automated tests, all 75 audited visual assets, all eight live finale fixtures and eight exact `Shift+R` resets, reduced-motion/reduced-flash checks, independent audio controls, exact continuous stage ticks, six native Canvas captures, and zero browser errors or warnings.

The release requires no rewind, reset-noise, loop-two, foreknowledge, prediction-confirmation, trust, persuasion, planetary-defense, alternate-ending, dialogue-choice, or post-impact-progression asset. Those families have been removed from the release manifest rather than left as implied future work. A possible time-loop expansion would require a separate approval and a new manifest revision; it is not promised here.

## Milestone-14 release-candidate status

Milestone 14 introduces no new visual family. The opening, controls reference, audio/accessibility screen, pause menu, restart confirmation, and contextual objective line reuse the approved opaque `interface_frame.png`, native `pixel_font.png`, existing resource icons, and existing equipment-HUD spacing. This keeps onboarding inside the established Game Boy Color-era interface rather than adding modern cards or crude geometric menu art. Its only new audio is one coordinated two-cue family: restrained Foundry/fixed-trade communication and the single Meridian anomaly scan, both generated reproducibly and driven from existing authoritative event logs.

The release builder copies only final runtime PNG and WAV assets. It excludes `assets/visual/generated/`, `assets/prompts/`, `audio/prompts/`, reference images, development screenshots, extraction/generation scripts, and review-only output. Those sources remain in development for reproducibility. No new missing asset blocks the release-candidate interface; dedicated Biomass art, richer machine animation, bespoke building damage frames, per-machine loops, general UI sounds, and final audio mastering remain documented polish rather than silently substituted release requirements.

## Terrain, roads, and map markers

| Filename | Dimensions | Frames | Transparency | Purpose | Pre-implementation |
|---|---:|---:|---|---|---|
| `assets/visual/terrain/ground_tiles.png` | 16 × 16 per tile; 64 × 16 sheet | 4 variants | No | Quiet buildable ground and edge variation | Yes — approved |
| `assets/visual/terrain/water_tiles.png` | 16 × 16 per tile; 32 × 16 sheet | 2 variants | No | Dark, quiet water surrounding the prototype island | Yes — approved |
| `assets/visual/terrain/coast_autotiles.png` | 16 × 16 per tile; 32 × 16 sheet | 2 connections | Yes | Stepped land/water edge with restrained foam | Yes — approved |
| `assets/visual/terrain/rock_tiles.png` | 16 × 16 | 1 | No | Unbuildable rock and map boundary texture | Yes — approved |
| `assets/visual/terrain/iron_deposit.png` | 16 × 16 | 1 | Yes | Iron marker enclosed by the extractor's 2 × 2 footprint | Yes — approved |
| `assets/visual/roads/road_autotiles.png` | 16 × 16 per tile; 64 × 16 sheet | 4 connections | Yes | Straight, corner, junction, and crossing roads used by the fixed map | Yes — approved |
| `assets/visual/roads/road_lights.png` | 16 × 16 | 4 animation frames | Yes | Compact expansion activation cue | No |
| `assets/visual/ui/map_markers.png` | 16 × 16 | 6 icons | Yes | Deposit, objective, trade, warning, and faction markers; any unused legacy frame has no release gameplay meaning | Yes |
| `assets/visual/terrain/trees.png` | 16 × 24 per sprite; 96 × 24 sheet | 6 variants | Yes | Island-edge vegetation and scale cues | Yes — approved |
| `assets/visual/terrain/environment_details.png` | 16 × 16 per sprite; 96 × 16 sheet | 6 variants | Yes | Reeds, stones, grass tufts, and shoreline details | No — approved foundation set |

## Player buildings and logistics

| Filename | Dimensions | Frames | Transparency | Purpose | Pre-implementation |
|---|---:|---:|---|---|---|
| `assets/visual/buildings/player_headquarters.png` | 48 × 48 | 1 current; target 4 idle + 3 damage | Yes | Starting base and construction supply restored by clean restart | Static approved; animation/damage missing |
| `assets/visual/buildings/iron_extractor.png` | 32 × 32 | 1 current; target 4 working + 1 idle + 3 damage | Yes | Produces Iron Ore into its local output buffer | Static approved with M07 status badge; animation/damage missing |
| `assets/visual/buildings/biomass_power_generator.png` | 32 × 32 | 1 current; target 4 working + 1 idle + 3 damage | Yes | Supplies simple power capacity; Biomass is a fixed construction cost, not timed fuel | Static approved with M07 online badge; animation/damage missing |
| `assets/visual/buildings/smelter.png` | 32 × 32 | 1 current; target 4 working + 1 idle + 3 damage | Yes | Converts local Ore to local Metal Plates | Static approved with M07 status badge; animation/damage missing |
| `assets/visual/buildings/storage.png` | 32 × 32 | 1 current; target 3 fill states + 3 damage | Yes | Holds up to 32 local resource units | Static approved with bitmap state text; fill/damage missing |
| `assets/visual/buildings/trade_station.png` | 32 × 32 per frame; 160 × 32 sheet | 5 current states; 3 damage frames remain future polish | Yes, hard alpha | Idle/locked, offer available, loading, dispatch, and completed states for the single contract | Yes — created and integrated in Milestone 10 |
| `assets/visual/logistics/conveyor_sections.png` | 16 × 16 per section; 80 × 16 sheet | 5 current static sections | Yes | Approved foundation straight/turn/endpoint design reference | Approved source reference; not the finished M08 animation |
| `assets/visual/logistics/conveyor_directional.png` | 16 × 16 per frame; 256 × 16 sheet | 4 frames × 4 directions | Yes, hard alpha | Native `NORTH`, `EAST`, `SOUTH`, and `WEST` belt loops | Yes — created and live-reviewed |
| `assets/visual/logistics/conveyor_turn.png` | 16 × 16 | Target 4 × 4 corners | Yes | Optional later connection polish; M08 corners use adjacent cardinal tiles | No — deferred, not required by M08 |
| `assets/visual/logistics/conveyor_end.png` | 16 × 16 | Target 4 orientations | Yes | Optional later endpoint emphasis; fixed ports use the marker family below | No — deferred, not required by M08 |
| `assets/visual/logistics/conveyor_items.png` | 6 × 6 per sprite; 12 × 6 sheet | 2 sprites | Yes, hard alpha | Distinct physical Iron Ore and Metal Plate units on belts | Yes — created and live-reviewed |
| `assets/visual/logistics/machine_ports.png` | 8 × 8 per frame; 16 × 8 sheet | 2 frames | Yes, hard alpha | Temporary cyan input and amber output mechanical port cues | Yes — created and live-reviewed |
| `assets/visual/placement/ghost_conveyor_directional.png` | 16 × 16 per frame; 192 × 16 sheet | 4 directions × 3 states | Yes, hard alpha | Native neutral, valid, and invalid placement ghosts without runtime rotation | Yes — created and live-reviewed |
| `assets/visual/logistics/trade_packet.png` | 8 × 8 per frame; 32 × 8 sheet | 4 current | Yes, hard alpha | Visible 30-tick contract packet feedback | Yes — created and integrated in Milestone 10 |

## Faction buildings

| Filename | Dimensions | Frames | Transparency | Purpose | Pre-implementation |
|---|---:|---:|---|---|---|
| `assets/visual/factions/compact_headquarters.png` | 48 × 48 | 1 current; target 4 idle + 3 damage | Yes | Foundry Compact landmark | Static approved; animation/damage missing |
| `assets/visual/factions/compact_foundry.png` | 32 × 32 | 1 current; target 4 working + 3 damage | Yes | Visible industrial production | Static approved; animation/damage missing |
| `assets/visual/factions/foundry_structures.png` | 32 × 32 per frame; 128 × 32 sheet | 4 current | Yes, hard alpha | Foundry Extractor, Processor/Smelter, Storage/Export Depot, and predefined export-yard annex | Yes — created and live-reviewed |
| `assets/visual/factions/foundry_territory.png` | 16 × 16 per frame; 64 × 16 sheet | 4 current | Yes, hard alpha | Conditional Foundry boundary and reserved-site treatments | Yes — created and live-reviewed |
| `assets/visual/factions/foundry_conveyor_fittings.png` | 16 × 16 per frame; 64 × 16 sheet | 4 current | Yes, hard alpha | `NORTH`, `EAST`, `SOUTH`, and `WEST` warm ownership fittings over shared belt housings | Yes — created and live-reviewed |
| `assets/visual/factions/compact_annex.png` | 32 × 32 | Target 4 working + 3 damage | Yes | Optional expanded annex animation/damage family beyond the M09 static `foundry_structures.png` frame | No — deferred polish, not required by M09 |
| `assets/visual/factions/compact_storage.png` | 32 × 32 | Target 3 fill + 3 damage | Yes | Optional Foundry Storage fill/damage family beyond the M09 static `foundry_structures.png` frame | No — deferred polish, not required by M09 |
| `assets/visual/factions/institute_headquarters.png` | 48 × 48 | Target 4 idle + 3 damage | Yes | Meridian Institute landmark | Yes — missing future target |
| `assets/visual/factions/research_sensor.png` | 32 × 48 | 1 current foundation frame | Yes, hard alpha | Original approved Meridian silhouette and style reference | Retained; live Milestone 11 presentation uses the coordinated sweep sheet below |
| `assets/visual/factions/research_sensor_sweep.png` | 32 × 48 per frame; 192 × 48 sheet | 6 current | Yes, hard alpha | Five quiet monitoring poses plus one held unresolved-reading state | Yes — created, audited, and integrated in Milestone 11; damage frames remain deferred |
| `assets/visual/factions/institute_lab.png` | 32 × 32 | Target 4 idle + 3 damage | Yes | Research district support building | Yes — missing future target |

## Resources and interface

| Filename | Dimensions | Frames | Transparency | Purpose | Pre-implementation |
|---|---:|---:|---|---|---|
| `assets/visual/resources/construction_materials.png` | 12 × 12 | 1 current | Yes | Coordinated construction-material bundle used as the labelled Biomass counter | Integrated semantic reuse; dedicated Biomass icon is deferred polish |
| `assets/visual/resources/power.png` | 12 × 12 | 1 current; target 2 states | Yes | Global power used/capacity icon | Counter approved; second state missing |
| `assets/visual/resources/iron_ore.png` | 12 × 12 | 1 current counter icon | Yes | Construction-ledger Iron Ore counter | Counter approved; physical belt item belongs to `conveyor_items.png` |
| `assets/visual/resources/iron_plate.png` | 12 × 12 | 1 current counter icon | Yes | Construction-ledger Metal Plate counter, future storage/trade UI | Counter approved; physical belt item belongs to `conveyor_items.png` |
| `assets/visual/resources/sensor_components.png` | 12 × 12 | 1 | Yes | Circuits counter, future trade reward, and story link | Counter approved under clarified Circuits name |
| `assets/visual/resources/standing.png` | 12 × 12 | 1 current | Yes, hard alpha | Mechanical story-status indicator for the fixed +1 Foundry standing reward; never currency, price, or an economic modifier | Yes — created and integrated in Milestone 10 |
| `assets/visual/ui/research_telemetry.png` | 12 × 12 per frame; 36 × 12 sheet | 3 current | Yes, hard alpha | Monitoring trace, received signal, and unresolved-return glyphs for the compact Research report | Yes — created, audited, and integrated in Milestone 11 |
| `assets/visual/ui/warning_signals.png` | 12 × 12 per frame; 48 × 12 sheet | 4 current | Yes, hard alpha | Pulse, sky-shift, shadow, and signal-breakup badges paired with bitmap warning text | Yes — created, audited, and integrated in Milestone 12 |
| `assets/visual/ui/panel_9slice.png` | 12 × 12 cells (9-slice sheet) | 9 cells | Yes | Future interface panels and dialogue framing | Yes — missing future target; not used by M07 |
| `assets/visual/ui/buttons.png` | 48 × 16 | 4 states | Yes | Future general idle, hover/focus, pressed, and disabled buttons | Yes — missing future target; M07 uses the existing frame and bitmap font |
| `assets/visual/ui/build-icons/biomass_generator.png` | 16 × 16 | 1 | Yes | Biomass Generator build-menu glyph | Yes — approved |
| `assets/visual/ui/build-icons/iron_extractor.png` | 16 × 16 | 1 | Yes | Iron Extractor build-menu glyph | Yes — approved |
| `assets/visual/ui/build-icons/smelter.png` | 16 × 16 | 1 | Yes | Smelter build-menu glyph | Yes — approved |
| `assets/visual/ui/build-icons/storage.png` | 16 × 16 | 1 | Yes | Storage build-menu glyph | Yes — approved |
| `assets/visual/ui/build-icons/conveyor.png` | 16 × 16 | 1 | Yes | Conveyor build-menu glyph | Yes — approved |
| `assets/visual/ui/build-icons/trade_station.png` | 16 × 16 | 1 current | Yes, hard alpha | Trade Station build-menu glyph for shortcut `6` | Yes — created and integrated in Milestone 10 |
| `assets/visual/ui/build-icons/cancel.png` | 16 × 16 | 1 | Yes | Cancel command glyph; not a buildable item | Yes — approved |
| `assets/visual/ui/build_icon_slots.png` | 20 × 20 per frame; 80 × 20 sheet | 4 states | Yes | Normal, hover/focus, selected, and unavailable build-menu chrome | Yes — approved |
| `assets/visual/ui/cursor_tile.png` | 18 × 18 per frame; 72 × 18 sheet | 4 states | Yes | Default pointer, terrain hover, selectable/selected tile, and middle-drag cursor | Yes |
| `assets/visual/ui/cursor_placement.png` | 18 × 18 per frame; 72 × 18 sheet | 4 states | Yes | Valid, invalid, conveyor-direction, and cancel placement pointers | Yes — approved |
| `assets/visual/ui/status_badges.png` | 10 × 10 per frame; 80 × 10 sheet | 8 frames | Yes, hard alpha | Running dim/bright, online, idle, unpowered, starved input, blocked output, logistics disconnected | Yes — approved Milestone 07 family |
| `assets/visual/ui/faction_markers.png` | 12 × 12 | 3 markers | Yes | Player, Foundry Compact, and Meridian Institute map identity | Yes |
| `assets/visual/ui/asteroid_warning.png` | 12 × 12 | 2 states | Yes | Subtle sky-anomaly indicator for the foundation screen | Yes |
| `assets/visual/ui/ending_signal_lost.png` | 480 × 270 | 1 current opaque plate | No; fully opaque | Tragic `ENDING` background with the equipment-frame language; native bitmap ending copy and the one clean-new-game action render over it | Yes — created, audited, integrated, and live-reviewed in Milestone 13 |
| `assets/visual/ui/interface_frame.png` | 480 × 270 | 1 | No | Opaque integrated outer frame and bottom status band; also the release opening, controls, audio/accessibility, pause, and restart-confirmation plate | Yes — approved and reused in Milestone 14 |
| `assets/visual/ui/hud_separator.png` | 448 × 8 | 1 | No | Authored divider between the live world and bottom status band | Yes |
| `assets/visual/ui/pixel_font.png` | 8 × 10 glyph cell; 128 × 60 sheet | 96 glyphs | Yes | Native locally constructed project bitmap font used by HUD, labels, onboarding, pause, objectives, accessibility, and ending copy | Yes — final prototype font, not the removed temporary system-font fallback |

## Placement review assets

| Filename | Dimensions | Frames | Transparency | Purpose | Pre-implementation |
|---|---:|---:|---|---|---|
| `assets/visual/placement/footprint_building_valid.png` | 32 × 32 | 1 | Yes | Valid 2 × 2 footprint with cyan continuous corners/check notch | Yes — approved |
| `assets/visual/placement/footprint_building_invalid.png` | 32 × 32 | 1 | Yes | Invalid 2 × 2 footprint with amber broken corners/X notch | Yes — approved |
| `assets/visual/placement/footprint_conveyor_valid.png` | 16 × 16 | 1 | Yes | Valid 1 × 1 conveyor footprint and direction cue | Yes — approved |
| `assets/visual/placement/footprint_conveyor_invalid.png` | 16 × 16 | 1 | Yes | Invalid 1 × 1 conveyor footprint and blocked cue | Yes — approved |
| `assets/visual/placement/footprint_occupied.png` | 32 × 32 | 1 | Yes | Occupied 2 × 2 treatment with distinct hatch pattern | Yes — approved |
| `assets/visual/placement/footprint_deposit_required.png` | 32 × 32 | 1 | Yes | Deposit-required 2 × 2 treatment with ore symbol | Yes — approved |
| `assets/visual/placement/ghost_biomass_generator.png` | 32 × 32 per frame; 96 × 32 sheet | 3 states | Yes, hard alpha | Neutral, valid, and invalid Biomass Generator ghosts | Yes — approved |
| `assets/visual/placement/ghost_iron_extractor.png` | 32 × 32 per frame; 96 × 32 sheet | 3 states | Yes, hard alpha | Neutral, valid, and invalid Iron Extractor ghosts | Yes — approved |
| `assets/visual/placement/ghost_smelter.png` | 32 × 32 per frame; 96 × 32 sheet | 3 states | Yes, hard alpha | Neutral, valid, and invalid Smelter ghosts | Yes — approved |
| `assets/visual/placement/ghost_storage.png` | 32 × 32 per frame; 96 × 32 sheet | 3 states | Yes, hard alpha | Neutral, valid, and invalid Storage ghosts | Yes — approved |
| `assets/visual/placement/ghost_conveyor.png` | 16 × 16 per frame; 48 × 16 sheet | 3 states | Yes, hard alpha | Neutral, valid, and invalid Conveyor ghosts | Yes — approved |
| `assets/visual/placement/ghost_trade_station.png` | 32 × 32 per frame; 96 × 32 sheet | 3 current states | Yes, hard alpha | Neutral, valid, and invalid Trade Station ghosts | Yes — created and integrated in Milestone 10 |

## Portraits

| Filename | Dimensions | Frames | Transparency | Purpose | Pre-implementation |
|---|---:|---:|---|---|---|
| `assets/visual/portraits/player_operator.png` | 32 × 32 | 2 idle + 2 speaking | Yes | Player-side tutorial voice/identity | No |
| `assets/visual/portraits/compact_foreman.png` | 32 × 32 | 2 idle + 2 speaking | Yes | Trade and expansion messages | Yes |
| `assets/visual/factions/institute_scientist.png` | 32 × 32 per frame; 128 × 32 sheet | 4 current | Yes, hard alpha | Listening, reporting, studying, and restrained-concern portraits; Milestone 11 uses reporting and the finale may reuse the existing family without requiring another portrait | Yes — created, audited, integrated, and available to the completed release |

## Construction, atmosphere, glitch, and destruction

| Filename | Dimensions | Frames | Transparency | Purpose | Pre-implementation |
|---|---:|---:|---|---|---|
| `assets/visual/effects/construction_scaffold.png` | 48 × 48 max | 6 | Yes | Shared building reveal sequence | Yes |
| `assets/visual/effects/construction_sparks.png` | 16 × 16 | 6 | Yes | Construction accent | No |
| `assets/visual/effects/foundry_construction.png` | 32 × 32 per frame; 192 × 32 sheet | 6 current | Yes, hard alpha | Foundation, scaffold, scan, sparks, reveal, and activation states for authored Foundry sites | Yes — created and live-reviewed |
| `assets/visual/effects/chimney_smoke_small.png` | 16 × 24 | 6 | Yes | Small machine exhaust | Yes |
| `assets/visual/effects/chimney_smoke_large.png` | 24 × 32 | 6 | Yes | Compact foundry exhaust | Yes |
| `assets/visual/effects/electrical_sparks.png` | 16 × 16 | 6 | Yes | Power, damage, and warning accents | No |
| `assets/visual/effects/sensor_pulse.png` | 48 × 48 per frame; 288 × 48 sheet | 6 current | Yes, hard alpha | Registered cyan warning pulse centered on the real Meridian sensor | Yes — created, audited, and integrated in Milestone 12 |
| `assets/visual/effects/moving_shadow.png` | 96 × 64 per frame; 384 × 64 sheet | 4 current | Yes, hard alpha | Registered airborne pre-impact shadow with no asteroid silhouette | Yes — created, audited, and integrated in Milestone 12 |
| `assets/visual/effects/warning_light.png` | 448 × 192 per frame; 1344 × 192 sheet | 3 current | Yes, hard alpha | Restrained authored aperture lighting for sky shift, shadow, and signal breakup | Yes — created, audited, and integrated in Milestone 12 |
| `assets/visual/effects/warning_scanlines.png` | 16 × 12 | 1 current repeat tile | Yes, hard alpha | Sparse signal-breakup rows over the world aperture only | Yes — created, audited, and integrated in Milestone 12 |
| `assets/visual/effects/glitch_strips.png` | 480 × 8 per frame; 480 × 64 vertical sheet | 8 current | Yes, hard alpha | Authored localized signal-breakup strips paired with whole-pixel row displacement | Yes — created, audited, and integrated in Milestone 12 |
| `assets/visual/effects/final_debris.png` | 48 × 40 per frame; 288 × 40 sheet | 6 current | Yes, hard alpha | Coordinated debris, dust, and structural-failure clusters from `SYSTEM_FAILURE` through `DESTROYED` | Yes — created, audited, integrated, and live-reviewed in Milestone 13 |
| `assets/visual/effects/destroyed_world.png` | 448 × 192 | 1 current opaque plate | No; fully opaque | Consolidated scorch, smoke, hot-crack, collapsed-silhouette, and destroyed-world composition for the map aperture | Yes — created, audited, integrated, and live-reviewed in Milestone 13 |

## Asteroid cinematic

| Filename | Dimensions | Frames | Transparency | Purpose | Pre-implementation |
|---|---:|---:|---|---|---|
| `assets/visual/asteroid/asteroid_entry.png` | 128 × 96 per frame; 768 × 96 sheet | 6 current | Yes, hard alpha | Diagonal core/flame/trail approach from `ASTEROID_VISIBLE` through `NEAR_IMPACT` | Yes — created, audited, integrated, and live-reviewed in Milestone 13 |
| `assets/visual/asteroid/impact_sequence.png` | 224 × 160 per frame; 1120 × 160 sheet | 5 current | Yes, hard alpha | Coordinated contact, shock front, smoke, debris, and collapse sequence beginning exactly at `IMPACT`, with reduced-effects-safe presentation from the same frames | Yes — created, audited, integrated, and live-reviewed in Milestone 13 |

## Sound effects

The running prototype uses the reproducible WAV masters listed below, normalized consistently and designed to loop without clicks where applicable. Final mix/master work and optional `.ogg`/`.mp3` packaging are deferred polish, not missing requirements for the completed warning or finale milestones.

| Filename | Dimensions | Frames | Transparency | Purpose | Pre-implementation |
|---|---:|---:|---|---|---|
| `audio/sfx/ui_hover.ogg` | 0.08 s | 1 clip | N/A | Quiet focus movement | No |
| `audio/sfx/ui_confirm.ogg` | 0.12 s | 1 clip | N/A | Placement/dialogue confirmation | No |
| `audio/sfx/ui_cancel.ogg` | 0.12 s | 1 clip | N/A | Cancel or invalid action | No |
| `audio/sfx/build_place.ogg` | 0.35 s | 1 clip | N/A | Construction begins | No |
| `audio/sfx/build_complete.ogg` | 0.55 s | 1 clip | N/A | Construction resolves | No |
| `audio/sfx/power_generator_loop.ogg` | 2.0 s | 1 loop | N/A | Low mechanical generator bed | No |
| `audio/sfx/extractor_loop.ogg` | 1.5 s | 1 loop | N/A | Extractor work rhythm | No |
| `audio/sfx/smelter_loop.ogg` | 2.0 s | 1 loop | N/A | Smelter heat/mechanical rhythm | No |
| `audio/sfx/conveyor_loop.ogg` | 2.0 s | 1 loop | N/A | Subtle nearby conveyor movement | No |
| `audio/sfx/trade_transfer.ogg` | 0.9 s | 1 clip | N/A | Contract delivery | No |
| `audio/sfx/faction_communication.wav` | 0.42 s, mono 22.05 kHz/16-bit PCM | 1 current one-shot with restrained playback-rate variants | N/A | Foundry expansion and fixed-contract communication cue | Yes — generated reproducibly and integrated in Milestone 14 |
| `audio/sfx/meridian_scan.wav` | 1.10 s, mono 22.05 kHz/16-bit PCM | 1 current one-shot | N/A | One calm Meridian anomaly scan/confirmed-return cue | Yes — generated reproducibly and integrated in Milestone 14 |
| `audio/sfx/sensor_ping.wav` | 0.65 s, mono 22.05 kHz/16-bit PCM | 1 prototype master; 4 playback rates | N/A | One clean stage-event ping, pitch-raised by the application | Yes — temporary Milestone 12 master; final OGG/MP3 package deferred |
| `audio/sfx/warning_rumble.wav` | 4.0 s, mono 22.05 kHz/16-bit PCM | 1 seamless prototype loop | N/A | Distant threat introduced at `SHADOW_PASS`, intensified at `SIGNAL_BREAKUP` | Yes — temporary Milestone 12 master; final OGG/MP3 package deferred |
| `audio/sfx/impact.wav` | 2.8 s, mono 22.05 kHz/16-bit PCM | 1 current one-shot | N/A | Layered contact, shock, and debris cue emitted once at `IMPACT` | Yes — generated reproducibly, integrated, and live-verified in Milestone 13 |
| `audio/sfx/terminal_signal_loss.wav` | 1.2 s, mono 22.05 kHz/16-bit PCM | 1 current one-shot | N/A | Failing Meridian carrier and terminal signal-loss cue at destruction | Yes — generated reproducibly, integrated, and live-verified in Milestone 13 |

## Ambient music

| Filename | Dimensions | Frames | Transparency | Purpose | Pre-implementation |
|---|---:|---:|---|---|---|
| `audio/music/factory_day_loop.wav` | 16.0 s, mono 22.05 kHz/16-bit PCM | 1 seamless prototype loop | N/A | Restrained mechanical normal-play bed, intentionally quiet | Yes — temporary Milestone 12 master; final composition/mix and OGG/MP3 package deferred |
| `audio/music/anomaly_layer.wav` | 16.0 s, mono 22.05 kHz/16-bit PCM | 1 seamless prototype loop | N/A | Cool tension layer mixed progressively from `SENSOR_PULSE` | Yes — temporary Milestone 12 master; final composition/mix and OGG/MP3 package deferred |
| `audio/music/asteroid_approach.wav` | 4.0 s, mono 22.05 kHz/16-bit PCM | 1 current seamless loop | N/A | Restrained low-air pressure layer beginning at `ASTEROID_VISIBLE` | Yes — generated reproducibly, integrated, and live-verified in Milestone 13 |
| `audio/music/finale_escalation.wav` | 2.0 s, mono 22.05 kHz/16-bit PCM | 1 current seamless loop | N/A | Mechanical pressure pulse mixed from `INCOMING_CONFIRMED` through `NEAR_IMPACT` | Yes — generated reproducibly, integrated, and live-verified in Milestone 13 |

## Core art approval gate

Art approval is staged so unrelated future assets do not block a small implementation milestone:

- **Milestone 5 placement gate — passed:** master palette and bitmap font; visible map foundation; five approved build glyphs plus cancel; four slot states; placement cursors; valid, invalid, occupied, and deposit-required footprint treatments; and all five neutral/valid/invalid ghost sheets.
- **Milestone 6 resource/power gate — accepted:** approved foundation counters and bitmap labels passed the live cost/power interface review. The dedicated Biomass counter remains a documented improvement; Milestone 07 subsequently supplies the coordinated machine-state badge family.
- **Milestone 7 production-state gate — passed:** coordinated status badges, existing bitmap font, static approved machines, and compact tick/quantity text cover running, online, idle, unpowered, starved, blocked, and disconnected feedback. The family passed the automated asset audit and real-Canvas acceptance review. Full machine loops and Storage fill sprites remain honest future targets rather than Milestone 07 blockers.
- **Milestone 8 logistics gate — passed:** the coordinated four-direction belt loops, physical Ore/Plate sprites, port markers, directional ghosts, saved prompt/source/extraction record, strict 52-file asset audit, and six-capture real-Canvas review all passed. The static foundation belt remains a style source rather than a silent finished substitute.
- **Milestone 9 Foundry-expansion gate — passed:** four registered expansion structures, six construction states, four conditional territory treatments, four direction-matched Conveyor fittings, saved prompt/source/extraction record, strict asset audit, and real-Canvas review. Full working/damage loops remain optional future polish rather than a Milestone 09 blocker.
- **Milestone 10 fixed-trade gate — passed:** five-state Trade Station, three placement ghosts, four packet frames, standing icon, build glyph, saved prompt/source/extraction record, and strict palette/alpha integration cover the one approved contract. Trade audio and damage frames remain later polish rather than contract blockers.
- **Milestone 11 research gate — passed:** six registered sensor states, four consistent scientist portraits, three telemetry glyphs, saved prompt/source/extraction record, strict palette/alpha integration, compact status/report presentation, and live Canvas captures cover the one approved `MONITORING` → `UNUSUAL_READING` response. Interactive dialogue chrome, damage, warning, audio, and later story variants remain deferred rather than silently implied.
- **Milestone 12 warning gate — passed:** four warning badges, six pulse frames, four shadow frames, three aperture-light treatments, eight glitch strips, one scanline tile, saved prompt/source/extraction record, strict palette/alpha integration, reduced-flash/reduced-motion presentation, and the four reproducible WAV prototype masters cover the approved pre-catastrophe escalation. Final audio mastering/OGG/MP3 packaging remains optional polish; completed Milestone 13 supplies the separate impact/destruction family.
- **Milestone 13 catastrophe-and-ending gate — passed:** the coordinated six-frame asteroid sheet, five-frame impact sheet, six-frame debris sheet, opaque destroyed-world plate, opaque ending plate, four reproducible WAV masters, saved prompt/source/extraction record, strict 75-asset audit, reduced-effects behavior, all eight review fixtures and resets, exact continuous ticks, six native 480 × 270 captures, and zero-error real-Canvas review cover the approved 4660–4730 finale. Separate trail/contact/shockwave/smoke/scorch/reduced-flash/ending one-offs were superseded by this coordinated runtime family. Reset/rewind, retained-knowledge, prediction, trust, persuasion, defense, alternate-ending, and post-impact families are not release requirements.
- **Milestone 14 release-candidate gate — passed:** the approved interface frame, local bitmap font, resource icons, warning/finale families, coordinated communication/scan cues, and final WAV masters cover opening, controls, optional objective, pause, accessibility, restart, full run, destruction, and ending without a new visual batch. The deterministic release allowlist includes final runtime assets and excludes generated sources, prompts, references, screenshots, tests, and review fixtures.

Final acceptance passed with 354 automated tests, all 75 audited visual assets, a deterministic 149-file release build, one uninterrupted public-input playthrough through tick 4730 in development, production, and reduced-effects production, twelve native 480 × 270 release Canvas captures, and zero browser or server errors or warnings.

No pending family is silently treated as approved merely because a static foundation image exists.
