# Redirect Loop — Credits and Asset Record

## Project

`Redirect Loop` is a framework-free browser-game prototype developed from project-owner direction through a milestone-based, Codex-assisted implementation and review workflow. The finished release candidate is one complete tragic playthrough built with HTML, CSS, JavaScript, and the HTML Canvas API.

## Implementation record

- Runtime: browser-native HTML, CSS, JavaScript modules, Canvas 2D, HTML audio playback, and static JSON data.
- Architecture: deterministic simulation modules separated from input, Canvas rendering, audio, and presentation state.
- Release: the allowlisted `npm run build` output in `dist/`, served locally with `npm run preview`.
- No third-party game engine, application framework, or runtime library is included in the release directory.

## Visual asset record

The runtime terrain, buildings, factions, logistics, interface, warning, and catastrophe graphics were developed as coordinated generated families specifically for this prototype, then cropped, reduced with nearest-neighbor sampling, mapped to the project's 32-color palette, registered, and cleaned for hard alpha where required. This records the project workflow and intended use; it does not make a broader exclusivity or legal-ownership claim.

Exact batch prompts are retained under `assets/prompts/`. Generated source sheets are retained under `assets/visual/generated/`. Reproducible extraction and cleanup scripts are retained as `scripts/extract_milestone_01_assets.py` through the applicable milestone-specific scripts, including the final warning and catastrophe families.

The shipped `assets/visual/ui/pixel_font.png` is the project's locally constructed 96-glyph bitmap sheet produced by the development extraction workflow. No external font file is included in `dist/`.

## Audio asset record

The shipped warning and finale audio consists of reproducible prototype WAV masters generated specifically for the project by fixed development scripts:

- `scripts/generate_milestone_12_audio.py`: factory ambience, anomaly layer, sensor ping, and warning rumble.
- `scripts/generate_milestone_13_audio.py`: asteroid approach, finale escalation, impact, and terminal signal loss.
- `scripts/generate_milestone_14_audio.py`: restrained Foundry/fixed-trade communication and the one Meridian anomaly scan.

The warning-audio direction is retained in `audio/prompts/milestone-12-warning-audio.txt`; the coordinated communication direction is retained in `audio/prompts/milestone-14-communication-audio.txt`. The current WAV files are prototype masters; professional mixing/mastering and optional compressed delivery formats are not claimed as complete.

## References and attribution boundary

The two images in `references/` were supplied as private visual-direction references. Their provenance and reuse licenses are not known. They were not traced, are not runtime artwork, and are excluded from `dist/`. See `REFERENCES.md` for the detailed handling record.

No stock icon, external font, licensed music file, or other third-party runtime asset has been identified in the allowlisted release. No third-party license text is therefore bundled in `dist/`. This is a repository and release-content audit statement, not a legal determination of ownership.

Development extraction scripts import Pillow where image processing is required, and live verification may use browser-automation tooling supplied by the local development environment. Those tools are not vendored into this repository or redistributed in the release; their own distributions provide their applicable license notices.

## Reproducibility boundary

Prompts, generated source sheets, reference images, extraction/generation scripts, review fixtures, screenshots, tests, and audit output remain in development source for traceability. They are intentionally excluded from the player release directory.
