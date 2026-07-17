# Redirect Loop — Prototype Art Bible

## Visual target

The normal game combines handheld-era charm with economic clarity: compact sprites, purposeful animation, strong silhouettes, and a restrained Game Boy Color-influenced palette expanded enough to distinguish machines, resources, factions, and alerts. Detail should suggest a busy economy without turning the map into visual noise.

The supplied factory reference contributes scale, chunky machinery, dark interface framing, tiny indicator lights, smoke rhythm, and readable connected production. The asteroid reference contributes the hot/cool value contrast, diagonal energy, blocky fire clusters, and silhouette-led destruction. These are principles only; no object, composition, lettering, or pixel cluster should be traced or duplicated.

## Resolution and display

- Internal game resolution: **480 × 270 pixels**, 16:9.
- Default display scale: integer multiples only (2× at 960 × 540, 3× at 1440 × 810). Letterbox when the browser cannot fit an integer scale.
- Canvas smoothing: always disabled.
- World camera positions and rendered sprites: whole internal pixels only.
- Active map aperture: **448 × 192 pixels** at internal position (16, 16), showing 28 × 12 tiles. The authored world may extend beyond it and is revealed by the whole-pixel camera.
- Interface frame: a fixed 16-pixel equipment bezel around the map, an 8-pixel authored separator at y=208, and a fixed status area below it. Temporary dialogue panels may overlay the map aperture without changing its size.

## World grid and object scale

- Base tile: **16 × 16 pixels**.
- Terrain texture unit: 16 × 16; larger variations may combine into 32 × 32 clusters.
- Roads: 16-pixel-wide autotile pieces.
- Small machines: 16 × 16 or 16 × 24, occupying one tile unless their footprint states otherwise.
- Standard production buildings: **32 × 32 pixels**, occupying 2 × 2 tiles.
- Headquarters and faction landmarks: **48 × 48 pixels**, occupying 3 × 3 tiles.
- Conveyor segment: 16 × 16; carried item marker: 6 × 6 maximum.
- Player cursor: 18 × 18 per state so it can frame one tile without covering its edge. All pointer states are authored bitmap frames; the operating-system cursor stays hidden over the Canvas.
- Portraits: 32 × 32 within a 40-pixel dialogue row.

Footprint and sprite dimensions are distinct: chimneys, antennae, and smoke may extend above a footprint, but collision remains tile-based.

## Perspective and lighting

- Top-down three-quarter orthographic presentation: roofs remain dominant while front and right faces descend by 4–8 pixels. The world stays on a flat orthogonal tile grid with no perspective shrinking.
- No isometric diamond grid and no perspective scaling with depth.
- Lighting direction is consistently upper-left. Top planes are lightest, left-facing edges receive a cool midtone, and right/front faces are darkest.
- Contact shadows fall one to three pixels toward the lower-right and remain hard-edged.
- Tall landmarks may overlap the tile behind them, but important inputs, outputs, and roads must remain visible.

## Pixel-art construction rules

- Draw at native asset resolution with a one-pixel pencil; never downsample painted art.
- Prefer clusters of two or more pixels. Single pixels are reserved for sparks, stars, indicator lights, and deliberate texture accents.
- Use stepped diagonals with consistent rhythms; avoid noisy stair patterns.
- Use selective dark outlines, not an identical black contour around every object.
- Limit each ordinary sprite to roughly 6–10 colors including faction accents and transparency.
- Use dithering sparingly on terrain, smoke, and cinematic gradients; do not dither normal interactive silhouettes. The binary-alpha placement ghost defined below is the sole approved exception because it communicates a provisional, non-solid state without adding colors or smooth opacity.
- Use texture density to separate surfaces: quiet ground, medium-detail buildings, high-contrast moving items and interaction points.
- Resource inputs face left or top where possible; outputs face right or bottom. Colored port pixels reinforce direction without replacing shape cues.
- Conveyor belts must remain visibly mechanical and distinct from roads through moving tread clusters, edge rails, and a clear directional rhythm. Item art uses authored Ore/Plate silhouettes, never runtime circles, squares, or generic color markers.

## Master palette

- One approved master palette of **32 opaque colors plus transparency**.
- Palette families: 6 near-black/cool shadows, 7 steel/stone neutrals, 4 terrain greens, 3 earth/rust tones, 3 interface creams, 3 Institute cyans, 3 Compact ambers/reds, and 3 catastrophe yellows/oranges.
- Pure white is reserved for impact cores, critical UI confirmation, and the brightest electrical spark.
- Near-black navy replaces pure black across the world and interface.
- Ordinary scenes avoid using the full catastrophe ramp. The Milestone 11 detection response stays within the cool cyan/steel Research family. Completed Milestone 12 introduces restrained amber only from `SKY_SHIFT` onward, while completed Milestone 13 reserves cream-white and the full hot catastrophe ramp for impact.
- Every asset sheet must be palette-checked before integration. New colors require an art-bible update and approval.

## Faction visual identities

### Player settlement

- Shape language: modular rectangles, exposed service panels, practical blue-white status lamps.
- Materials: cool steel, slate, muted teal.
- Animation: steady, understandable cycles that reveal inputs and outputs.

### Foundry Compact — industrial faction

- Shape language: broad bases, stacks, tanks, braces, repeated vertical exhausts.
- Accent: oxidized amber and controlled red-orange.
- Motion: pistons, shutters, conveyor pulses, regular smoke beats.
- Readability theme: mass and expansion. New modules visibly add to an ordered industrial block.
- Milestone 09's coordinated expansion structures occupy the same native 32 × 32/2 × 2 scale as player production buildings. The Extractor, Processor, Storage/Export Depot, and annex must remain distinct in grayscale and may not exceed the approved Compact foundry's detail density.
- Shared Conveyor tread and carried-item art stays intact. Foundry identity is added through authored amber mechanical fittings, never a runtime wash or crude recolor of the whole belt.

### Meridian Institute — research faction

- Shape language: narrow towers, dishes, antenna forks, isolated circular instruments.
- Accent: cyan and pale mint.
- Motion: a restrained mechanical receiver sweep and asynchronous indicator pixels. The Milestone 11 sensor does not cast a runtime beam, pulse ring, glow, or vapor particle.
- Readability theme: precision and attention. Sensors remain visually distinct from production machinery.
- The sensor keeps one 32 × 48/2 × 3-tile registered silhouette across all six Milestone 11 frames. Frames 0–4 communicate quiet monitoring; frame 5 communicates a confirmed but unresolved reading without changing footprint, perspective, lighting, or faction identity.

## Terrain and building readability

- The ordinary playable map begins with only the player Headquarters. The earlier player Generator, Extractor, Smelter, Storage, and Conveyors may appear together only in clearly identified development/review fixtures; they do not define the opening composition.
- Buildable terrain stays low contrast; iron deposits use a recognizable clustered vein silhouette plus a subtle value shift.
- Coastlines use authored stepped shore tiles with a pale foam edge. Water stays dark and low-detail so the island silhouette reads without competing with buildings.
- Trees and environmental details use the same upper-left light and lower-right contact shadow as machinery. They are clustered at the island edge and never hide production ports.
- Roads form continuous high-level paths with edge highlights and restrained wear.
- Every building class has a unique roof silhouette before color is considered.
- Player, Compact, and Institute buildings must remain distinguishable in grayscale through silhouette and texture.
- Powered, unpowered, blocked, selected, and damaged states use sprite details and small UI badges, not full-building color washes alone.
- Chimney smoke never covers resource ports, counters, cursors, or notification markers for more than one frame.

## Interface style

- Dark navy equipment-panel frame with cool steel borders, inset surfaces, clipped square corners, and one-pixel highlights.
- Pixel font designed or licensed for clear mixed-case reading at 8–10 pixel cap height. Body copy must not mimic the lettering in the references.
- Resource bar uses a small icon, value, and concise label/tool-tip. Icons never stand alone for tutorial-critical meaning.
- Buttons use three sprite states: idle, hover/focus, and pressed; disabled is a fourth treatment where needed.
- Pause, 1×, and 2× controls remain inside the authored bottom equipment panel. Their active and focused states use bitmap text and approved palette details; they never become browser-style pills, cards, or floating controls.
- The main resource counters always represent construction inventory. Local machine quantities appear only in selected-building information and are explicitly labelled `IN`, `OUT`, or `STORE` with current/capacity values.
- Selected production information stays compact: name/ID, separate power and operational states, integer-tick progress, and local quantities are arranged in short rows or two aligned columns. It does not enlarge the status band or cover the world aperture.
- Selected Conveyor information uses the same compact region: ID and cardinal direction, item or `EMPTY`, 0–10 tick movement progress, target type, and one operational state. It must not add a tooltip, floating label, or modern inspector card.
- Selected Foundry machines use that same region for faction, structure name, current phase, operational state, local inventory, and owner-local power where relevant. The central structure summarizes phase, Foundry power use/capacity, total Ore/Plates, next objective, and `TRADE LOCKED` or `TRADE READY`; it does not open a faction-management screen.
- Once the fixed offer is available, selecting any Foundry-owned building may replace the compact selected-status rows with `4 PLT > 2 CIR +1` and the authored `T ACCEPT CONTRACT` action. Keyboard focus and mouse hit treatment stay inside the existing bottom equipment panel; never use a modal, floating card, browser button, price grid, or market window.
- Selected Trade Station information uses the same compact region for owner, contract state, cargo `0–4/4 PLT`, packet `0–30`, reward, and Foundry standing. The authoritative text states are `LOCKED`, `OFFER AVAILABLE`, `ACCEPTED/LOADING`, `IN TRANSIT`, and `COMPLETED`; icons remain supplementary. Standing must read as one story/progression status value, never as spendable currency, a price, or a general reputation meter.
- Selecting the Meridian sensor uses the same compact status region for `RESEARCH DIRECTORATE | SENSOR`, `STATUS MONITORING` or `STATUS UNUSUAL READING`, and one concise observation line. It does not open a technology tree, faction-management panel, floating card, or warning overlay.
- The one Milestone 11 detection report temporarily replaces only the lower-left status rows for eighty simulation ticks. It uses one native 32 × 32 scientist portrait, the project bitmap font, and one 12 × 12 telemetry glyph inside the existing equipment frame; it is non-blocking and never covers the world aperture.
- Foundry event notifications replace the selected-status rows only briefly, use the fixed equipment chrome and bitmap font, and clear automatically. They must not resemble web toast cards, browser popups, or floating translucent panels and must not cover the map aperture.
- Cycle progress uses an eight-step native bitmap meter such as `[==------]`, paired with the coordinated machine-state badge. Do not draw a smooth, gradient, CSS, or generic geometric progress bar.
- Catastrophe confirmations may show one 32 × 32 Meridian portrait, speaker name, and at most two short lines inside the existing equipment panel. They are non-blocking reports, never dialogue choices or branching interactions.
- Alerts use severity color plus a distinct border pattern and icon so meaning does not depend on color.
- The release opening, controls reference, audio/accessibility screen, pause menu, and restart confirmation reuse the opaque authored `interface_frame.png` and the project bitmap font at native 480 × 270. They do not introduce translucent cards, HTML buttons, CSS illustrations, gradients, or a second interface language.
- Milestone 14 audio adds no visual treatment. Its coordinated `faction_communication.wav` and `meridian_scan.wav` cues remain restrained, mono, presentation-only companions to existing Foundry and Meridian event art. They must not drive animation, create simulation events, or introduce dialogue chrome.
- The opening contains only `REDIRECT LOOP`, the small subtitle, `NEW GAME`, `CONTROLS`, and `AUDIO / ACCESSIBILITY`. Menu focus uses the bitmap `>` rhythm and must remain obvious without color.
- The pause screen contains only `RESUME`, `CONTROLS`, `AUDIO / ACCESSIBILITY`, and `RESTART NEW GAME`. Restart confirmation uses the same frame, one concise loss warning, and two bitmap actions. These screens cover the game aperture cleanly while the authoritative world is frozen; no partially visible modern overlay is allowed.
- The optional objective replaces only the small bottom resource-label row while leaving resource icons/values and the world aperture intact. It is one short uppercase bitmap line, never a floating arrow, popup, tutorial card, or destruction spoiler. Hiding it restores the ordinary resource labels.
- Audio/accessibility choices remain keyboard- and pointer-operable Canvas controls with visible bitmap focus. Music and effects values use discrete integers; reduced flash and reduced motion use explicit `ON`/`OFF` text so state never depends on icon or color alone.
- The terminal ending screen uses the same navy equipment-frame language, project bitmap font, hard edges, and palette discipline as the HUD. It may contain one concise tragic statement and one clearly focused `RESTART` action; it must not resemble a modern web card, promise a continuation, show a knowledge log, or offer story choices.

## Placement-interface rules

- The build menu replaces only the lower-left status content at internal x=16-367 and y=208-253. The 448 x 192 world aperture, TRACE indicator, run status, and clock remain visible.
- When the build menu is closed, the same lower-left status region may show selected-machine production details. The build menu takes priority when open; the clock and compact speed controls remain visible and numbered build shortcuts keep priority over speed shortcuts.
- Build glyphs are 16 x 16 transparent sprites inside authored 20 x 20 clipped-corner slot frames. Normal, hover/focus, selected, and unavailable treatments change the slot chrome without resizing the glyph. Milestone 10 adds the Trade Station as shortcut `6` without changing slot scale or introducing a second menu style.
- Unavailable began as a component-review state. Milestone 06 now uses that approved frame when the authoritative resource ledger says a buildable is unaffordable; the item remains selectable for cost inspection, but confirmation is rejected.
- Building ghosts reuse the approved native-size building silhouettes. They use a hard 3-of-4 pixel stipple with only fully opaque or fully transparent pixels; runtime `globalAlpha`, smooth fades, blur, and palette washes are forbidden.
- Valid placement uses continuous cyan corner rhythm plus a check-notch. Invalid placement uses broken amber-orange corners plus an X-notch. Occupied and deposit-required treatments add distinct hatch or ore symbols so state never depends on red versus green alone.
- A 2 x 2 building preview is exactly 32 x 32 pixels; a conveyor preview is exactly 16 x 16. Every cursor, overlay, ghost, and icon is drawn at native scale on whole internal pixels.
- Conveyor placement begins with an east-facing 16 × 16 ghost. `R` and `Shift+R` swap authored cardinal frames without rotating pixels at runtime. The ghost keeps the existing valid/invalid treatment and shows direction clearly at 1×.
- Fixed machine ports use a restrained authored marker only while placing a Conveyor, selecting the building, or showing the development overlay. The marker identifies the building-side port and adjacent target tile without permanently covering terrain or ports in ordinary play.
- Placement review cases are authored visual fixtures. They do not calculate validity, modify the map, or constitute construction gameplay.
- Production review is different: it runs the real deterministic simulation in an isolated development fixture and may seed local inventories. Its visuals must be indistinguishable from ordinary simulation output, but its seeds and reset state never leak into ordinary play.
- Logistics review likewise uses the real simulation and renderer. Straight, northbound, corner, blocked, invalid, conflict, and complete-chain cases must use the same Conveyor/item sprites, port markers, whole-pixel movement, and compact HUD as ordinary play.
- Foundry territory is communicated with the approved 16 × 16 mechanical edge-marker family only while a placement ghost is nearby, the development overlay is active, or a Foundry structure is selected. The predefined annex may be reserved in simulation before phase 3, but it does not receive a permanent bright outline or appear visibly occupied early.
- An invalid player ghost inside the protected region keeps the approved invalid placement art and adds the bitmap message `FACTION TERRITORY — FOUNDRY`; territory is never shown through runtime rectangles, color fills, or full-tile washes.

## Logistics visual rules

- Each `NORTH`, `EAST`, `SOUTH`, and `WEST` Conveyor frame occupies exactly one 16 × 16 tile with hard transparency and no runtime rotation, smoothing, or arbitrary scaling.
- Each direction uses a short coordinated loop that makes output direction legible even without an item. Corners are formed by adjacent cardinal Conveyors; no separate diagonal or curved simulation tile is introduced.
- Iron Ore and Metal Plate moving sprites are 6 × 6 maximum, use distinct silhouettes as well as color, and remain readable over all four belt directions.
- One Conveyor displays at most one item. Authoritative progress covers 10 simulation ticks; rendering may interpolate between tick states only after quantizing the final position to whole internal pixels.
- A blocked item visibly stops at its authoritative position. It must resume from that position without popping, fading, stretching, or leaving a decorative duplicate behind.
- `EMPTY`, `WAITING FOR INPUT`, `MOVING ORE`, `MOVING PLATE`, `BLOCKED`, and `INVALID OUTPUT` rely on item motion, the approved bitmap labels, and restrained palette accents. Do not wash the whole belt tile in a state color.
- Port markers, direction cues, and items never obscure the placement cursor, building silhouette, road boundary, or resource input/output edge.

## Foundry expansion visual rules

- `assets/visual/factions/foundry_structures.png` is a 128 × 32 sheet of four registered 32 × 32 frames: Extractor, Processor/Smelter, Storage/Export Depot, and export-yard annex. All use the same upper-left light, selective navy outline, lower-right contact shadow, 2 × 2 footprint, and warm status-lamp family.
- `assets/visual/effects/foundry_construction.png` is a 192 × 32 sheet of six registered 32 × 32 frames: foundation pad, low scaffold, assembly scan, restrained sparks, near-complete reveal, and amber activation. It explains construction without creating or timing a structure; the simulation-owned site state remains authoritative.
- `assets/visual/factions/foundry_territory.png` is a 64 × 16 sheet of four subtle 16 × 16 reservation/boundary treatments. Use the least visually dense frame that communicates the relevant tile edge; never tile all four over the entire district at once.
- `assets/visual/factions/foundry_conveyor_fittings.png` is a 64 × 16 sheet of four 16 × 16 directional ownership fittings aligned to `NORTH`, `EAST`, `SOUTH`, and `WEST`. Fittings preserve the tread aperture, item path, direction rhythm, and native belt registration.
- Construction, territory, fittings, and completed structures are one coordinated family generated from the same prompt/source and corrected to the master palette with hard alpha. They render at native size, whole internal pixels, and no smoothing or arbitrary scaling.
- The annex reads as an economic export yard—ordered pad, gantry, status light—not a fortress, weapon, checkpoint, or hostile border. Its activation may surface `FOUNDRY ANNEX: EXPORT YARD ONLINE`, but no combat or diplomatic consequence is implied.
- Foundry review cases use the real Canvas composition and the same site-state frames as ordinary play. Seeded review items remain real owner-stamped simulation items; no decorative Ore or Plate may be drawn without authoritative state.

## Fixed-trade visual rules

- `assets/visual/buildings/trade_station.png` is a 160 × 32 sheet of five registered 32 × 32 frames: idle/locked, offer channel available, loading, dispatch, and completed acknowledgement. Every frame keeps the same 2 × 2 footprint, west cargo intake, cool player-steel silhouette, upper-left light, selective navy outline, and restrained amber Foundry channel lamp.
- `assets/visual/placement/ghost_trade_station.png` is a 96 × 32 sheet of three authored 32 × 32 neutral, valid, and invalid ghosts. They follow the existing hard-alpha placement treatment and are not runtime recolors or smooth-opacity copies.
- `assets/visual/logistics/trade_packet.png` is a 32 × 8 sheet of four 8 × 8 packet frames. It represents only an authoritative `IN_TRANSIT` contract, moves on whole internal pixels, and never substitutes for physical Conveyor Plates or advances simulation time.
- `assets/visual/resources/standing.png` is one 12 × 12 paired-link mechanical story-status badge, and `assets/visual/ui/build-icons/trade_station.png` is one 16 × 16 native build glyph. Neither may read as currency, a price, a heart, a generic medal, or an unrelated modern icon. The badge never implies a discount, placement requirement, power/production bonus, or general diplomacy system.
- The concise offer `4 PLT > 2 CIR +1`, cargo count, packet ticks, and completion status remain legible without relying on color. Amber indicates the Foundry channel; cyan identifies player-owned machinery. No glow, gradient, beam, coin shower, trade vehicle, market table, dialogue portrait, or runtime primitive is introduced.
- Trade review cases use the real Trade Station, physical cargo route, packet, standing icon, bottom HUD, and contract state. Seeded review cargo and packet progress must correspond to authoritative simulation state; decorative fake cargo is forbidden.

## Research-detection visual rules

- `assets/visual/factions/research_sensor_sweep.png` is a 192 × 48 sheet of six registered 32 × 48 sensor frames. Frames 0–4 are the quiet receiver sweep; frame 5 is the held unresolved-reading state. Every frame keeps the approved top-down three-quarter orthographic silhouette, upper-left light, selective navy outline, hard transparency, and exact native registration.
- `assets/visual/factions/institute_scientist.png` is a 128 × 32 sheet of four registered 32 × 32 portraits of the same scientist: listening, reporting, studying, and restrained concern. Milestone 11 uses the reporting frame for the single anomaly notification; portraits are not decorative dialogue choices or a branching conversation system.
- `assets/visual/ui/research_telemetry.png` is a 36 × 12 sheet of three registered 12 × 12 authored glyphs: monitoring trace, received signal, and unresolved return. They remain supplementary to bitmap text and may not be replaced by Canvas circles, lines, rectangles, or CSS icons.
- The exact coordinated generation prompt, source sheet, and deterministic extraction record remain at `assets/prompts/milestone-11-research-detection-family.txt`, `assets/visual/generated/milestone-11-research-detection-family-source.png`, and `scripts/extract_milestone_11_assets.py`. All final pixels are master-palette mapped with hard alpha and no surviving magenta.
- Detection stays calm and scientific: a narrow cyan receiver accent, one held frame, and a compact report. No orange catastrophe light, full-tile wash, screen flash, scanline distortion, moving shadow, rumble cue, alarm badge, asteroid, impact, glitch, or destruction art belongs to Milestone 11.
- Research review cases must use the authoritative status, schedule, and event log. Seeded review timing may select a sensor frame or notification only through real Research state; decorative fake readings are forbidden.

## Warning-escalation visual rules

- The coordinated generation record is `assets/prompts/milestone-12-warning-family.txt`, the preserved 1536 × 1024 source is `assets/visual/generated/milestone-12-warning-family-source.png`, and the deterministic crop, nearest-neighbor reduction, 32-color mapping, binary-alpha cleanup, registration, light treatment, and scanline treatment are in `scripts/extract_milestone_12_assets.py`.
- `assets/visual/effects/sensor_pulse.png` is a 288 × 48 sheet of six registered 48 × 48 cyan pulse frames. It is centered on the real Meridian sensor without drawing a second sensor or changing the sensor footprint.
- `assets/visual/effects/moving_shadow.png` is a 384 × 64 sheet of four registered 96 × 64 airborne-shadow frames. Its stepped cool-navy silhouette crosses the map on whole internal pixels and never reveals an asteroid.
- `assets/visual/ui/warning_signals.png` is a 48 × 12 sheet of four 12 × 12 badges for pulse, sky shift, shadow, and signal breakup. Text remains the primary meaning; the badges are not modern vector symbols or color-only alerts.
- `assets/visual/effects/warning_light.png` is a 1344 × 192 sheet of three 448 × 192 authored aperture treatments used from `SKY_SHIFT` onward. Its sparse amber/red clusters respect upper-left lighting and never become a smooth gradient, full-screen flash, or impact substitute.
- `assets/visual/effects/warning_scanlines.png` is one 16 × 12 hard-alpha repeat tile and `assets/visual/effects/glitch_strips.png` is a 480 × 64 sheet of eight authored 480 × 8 localized strips. They appear only at `SIGNAL_BREAKUP`, stay behind the bottom HUD, and preserve cursor, building, and text readability.
- Warning presentation reads the deterministic warning status and tick but never schedules a stage, mutates the event log, changes an economy, or implies that impact has begun. Review fixtures must likewise derive every effect from real warning state rather than decorative flags.
- Reduced flash caps warning-light intensity without changing stage or event time. Reduced motion holds representative pulse/shadow frames and suppresses row displacement; it does not pause the simulation or remove the underlying alert text. These preferences remain outside the world state and persist across resets.
- The warning family stops before an asteroid silhouette, contact flash, damage, destruction, smoke, screen shake, or ending art. Those are supplied only by the completed Milestone 13 family. Retained-knowledge, persuasion, alternate-timeline, and reset-collapse art are not required by the approved release.

## Animation rules

- Simulation and animation timing are independent. Presentation reads machine state but never creates production ticks, inventory changes, or cycle completion.
- Milestone 07 uses the coordinated 80 × 10 `status_badges.png` sheet for restrained machine feedback. Its eight 10 × 10 frames are running dim, running bright, online, idle, unpowered, starved input, blocked output, and logistics disconnected. The two running frames may pulse at a fixed pixel cadence; all states remain accompanied by bitmap text when selected.
- Ordinary full machine loops remain a future target: 4 frames at 6 frames per second, with held frames allowed for weight. The Milestone 07 status pulse does not claim those building animation frames are complete.
- Conveyor belts: 4 frames per cardinal direction at 8 presentation frames per second. Belt animation never advances the one-tile-per-10-tick item simulation.
- Portrait idles: 2 frames at 2 frames per second; speaking accents: up to 4 frames.
- Construction: 6 frames at 8 frames per second, combining scaffold, sparks, and reveal.
- For the Foundry, the six construction frames map across each site's authoritative elapsed/total ticks and freeze when simulation is paused. Ordinary site durations may differ, while accelerated review shortens them to 10 ticks; presentation must never advance the site or emit a completion event.
- Trade Station presentation selects among its five authored frames from contract/cargo state. The four-frame packet loop may animate only while the contract is `IN_TRANSIT`; authoritative progress remains exactly 0–30 simulation ticks and freezes while paused.
- While status is `MONITORING`, the Meridian sensor uses the fixed frame sequence `0,1,2,3,4,3,2,1`, holding each frame for six simulation ticks. `UNUSUAL_READING` holds frame 5. The renderer reads status and tick only, draws one native 32 × 48 frame on integer coordinates, and never creates the Research transition or event.
- A warning sensor pulse is visible for the first 12 ticks of each stage-dependent period, selecting its six frames at two ticks per frame. Periods shorten from 60 to 40, 25, and 15 ticks across the four stages. Reduced motion holds frame 2 instead of cycling.
- `SHADOW_PASS` advances its four authored shadow frames across 150 ticks and whole-pixel positions. Reduced motion holds the representative third frame at a fixed mid-map progress. Warning-light presentation selects one of its three aperture frames from `SKY_SHIFT`, `SHADOW_PASS`, or `SIGNAL_BREAKUP`.
- Smoke: 6 frames at 6 frames per second; particles detach but stay on the pixel grid.
- No subpixel tweening. Camera movement may use integer-pixel easing.
- Conveyor item interpolation is presentation-only and snaps every final draw coordinate to an integer internal pixel. Camera motion and display refresh cannot affect item progress or transfer arbitration.
- Pausing freezes simulation progress. Camera, focus, and control feedback may remain responsive, but no running indicator may imply that its machine advanced a production tick while paused; the global paused state stays clearly visible.
- Avoid animating every surface. At any time, motion should emphasize production flow, the current objective, or the warning state.

## Scanlines and glitch treatment

- A future general display scanline filter, if added, remains optional. Milestone 12 uses only its authored 16 × 12 signal-breakup tile at 8% opacity over the 448 × 192 world aperture, with one dark row every three pixels.
- Warning scanlines never cover the bottom status text or reduce interaction contrast below accessibility targets. Reduced motion suppresses row displacement while preserving the static alert treatment and its text.
- Normal play uses no continuous chromatic aberration.
- At `SIGNAL_BREAKUP`, one eight-pixel-high existing world row may shift exactly two internal pixels every 20 simulation ticks while one authored 480 × 8 strip appears. The effect uses no subpixels, blur, random DOM time, or full-screen noise.
- `SYSTEM_FAILURE` may intensify localized row displacement, palette-safe frame echo, and short audio dropout, but all pre-impact controls and world information must remain readable and usable through tick 4719.
- Do not use rapid full-screen flicker. Reduced-flash and reduced-motion options are present from the first warning implementation and alter presentation only.

## Asteroid impact presentation

Milestone 13 is complete and verified at its approved asset, implementation, accessibility, audio, and live-Canvas boundary. Its coordinated generation record is `assets/prompts/milestone-13-catastrophe-family.txt`, its preserved 1536 × 1024 built-in image-generation source is `assets/visual/generated/milestone-13-catastrophe-family-source.png`, and its deterministic registered-crop, nearest-neighbor reduction, 32-color mapping, chroma-key cleanup, hard-alpha, opaque-plate, and frame-uniqueness process is `scripts/extract_milestone_13_assets.py`.

The final runtime family is deliberately consolidated rather than split into unrelated one-off pictures:

- `assets/visual/asteroid/asteroid_entry.png`: 768 × 96 sheet of six registered 128 × 96 hard-alpha approach frames; the trail and embers are authored into those frames.
- `assets/visual/asteroid/impact_sequence.png`: 1120 × 160 sheet of five registered 224 × 160 hard-alpha frames covering contact, shock, smoke, and collapse.
- `assets/visual/effects/final_debris.png`: 288 × 40 sheet of six registered 48 × 40 hard-alpha debris and structural-failure frames.
- `assets/visual/effects/destroyed_world.png`: one fully opaque 448 × 192 aftermath plate for the world aperture.
- `assets/visual/ui/ending_signal_lost.png`: one fully opaque 480 × 270 terminal ending plate.

Reduced flash and reduced motion select safer presentation behavior from the same coordinated family; they do not require separate duplicate sheets. The finale audio uses the reproducible mono 22.05 kHz, 16-bit PCM masters `audio/music/asteroid_approach.wav`, `audio/music/finale_escalation.wav`, `audio/sfx/impact.wav`, and `audio/sfx/terminal_signal_loss.wav`, generated by `scripts/generate_milestone_13_audio.py`.

The presentation follows the exact deterministic stage contract:

1. **`SIGNAL_BREAKUP`, tick 4650 / 07:45:** retain the completed warning scanlines and localized glitch strips. This is still warning presentation, not an asteroid frame.
2. **`ASTEROID_VISIBLE`, tick 4660 / 07:46:** reveal a large hand-authored asteroid crossing diagonally from upper-right. Its dark core uses a four-step orange fire rim, narrow cream-hot leading edge, and broken trailing embers. The map and HUD remain fully usable.
3. **`INCOMING_CONFIRMED`, tick 4680 / 07:48:** strengthen the warm upper-right light and show one compact Meridian trajectory report inside the existing HUD. Do not open a modal, dialogue choice, defense interface, or full-screen message.
4. **`SYSTEM_FAILURE`, tick 4700 / 07:50:** increase authored interference, mechanical warning badges, and audio instability without implying that production or input has stopped. Buildings, ports, items, cursor, clock, and options remain readable.
5. **`NEAR_IMPACT`, tick 4715 / 07:51.5:** let the asteroid dominate the upper-right-to-lower-left composition while preserving normal play through tick 4719. Reduced motion limits displacement and shake but keeps the threat obvious.
6. **`IMPACT`, tick 4720 / 07:52:** normal gameplay stops exactly here. Use one short cream/white contact frame capped by reduced flash, followed by a blocky shock front, authored debris, smoke, and staged map destruction. No pre-impact control lock is allowed.
7. **`DESTROYED`, tick 4724 / 07:52.4:** hold a readable cool-dark aftermath with hot cracks, smoke masses, and destroyed silhouettes. There is no rewind, reset glitch, restored map, knowledge marker, or interactive post-impact world.
8. **`ENDING`, tick 4730 / 07:53:** replace gameplay with the authored tragic ending treatment and one ordinary restart action. The screen must communicate finality without gore or a promised sequel scene.

The effect gains scale through value contrast, exact timing, restrained integer-pixel shake, sound, and staged destruction—not through smooth gradients or high-resolution particles. UI remains functional before impact, intentionally fails at impact, and gives way to the ending screen. Restart returns directly to the clean opening world; it is not shown as a rewind or story loop. A possible time-loop expansion has no required art in this release.

The completed family passed the 75-asset palette/alpha/magenta/frame audit and real-page verification at native scale. All eight finale fixtures, both reduced-effects variants, all eight fixture resets, the exact continuous tick sequence, six required 480 × 270 Canvas captures, and zero browser errors or warnings passed.

## Rules against amateur placeholders

- No colored rectangles, circles, CSS icons, emoji, system-font pictograms, or unedited stock icons may ship as finished graphics.
- Geometry may be used only in isolated renderer tests that never appear in a review build or screenshot.
- If an approved asset is missing, show a labeled development-only missing-asset tile and record it in `ASSET_MANIFEST.md`; do not pretend it is final.
- Asset approval is based on native-resolution review at 1× and contextual review at an integer display scale.
- Each new sheet must be checked for palette, silhouette, lighting, tile alignment, transparent edges, animation cadence, and similarity risk against the references.
