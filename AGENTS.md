# Redirect Loop — Permanent Project Instructions

These instructions apply to every future contribution in this repository.

## Scope and milestones

- Keep the project runnable after every development stage.
- Work only within the currently approved milestone. Do not add speculative systems, content, or infrastructure.
- The target is a single ten-minute browser prototype built only with HTML, CSS, JavaScript, and HTML Canvas. Do not introduce an engine or application framework.
- Record deferred ideas in planning notes; do not quietly expand the implementation.

## Architecture

- Separate deterministic simulation logic from Canvas rendering and interface code.
- Simulation modules must not depend on the DOM, Canvas, audio playback, or real-world time.
- Rendering reads game state but does not own or mutate economic rules.
- Interface code translates player intent into simulation commands.
- Keep tunable values and authored scenarios in `data/`, not scattered through source files.

## Visual standards

- Follow `ART_BIBLE.md` and `ASSET_MANIFEST.md`.
- Use one consistent pixel-art scale, palette, perspective, and upper-left lighting direction.
- Do not use emoji, CSS drawings, basic geometric shapes, or crude programmer art as finished graphics.
- Do not silently invent weak substitutes. Record missing or unapproved assets in `ASSET_MANIFEST.md` and stop the affected visual feature at an honest boundary.
- Preserve hard pixel edges. Do not use smoothing, fractional sprite placement, or arbitrary scaling.
- Reference images are direction only. Do not trace, reproduce, or copy their exact artwork.

## Quality and communication

- Test every completed feature at the appropriate level, including simulation tests and a short browser playthrough.
- Capture development screenshots in `screenshots/` at each visually meaningful milestone.
- Compare screenshots against the art bible for scale, palette, readability, and lighting consistency.
- Keep documentation consistent with the shipped behavior and milestone status.
- Explain important changes in plain language suitable for a non-programmer.
- Before declaring a milestone complete, confirm that the game launches, the completed path works, relevant tests pass, and no console errors appear.

