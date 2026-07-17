# Saved Image-Generation Prompts

Every generated visual used by the project must have its exact prompt saved here before generation. Prompts belong to coordinated families, not unrelated one-off images. Generated source sheets are kept even when a cleaned or cropped derivative is used in the browser build.

Milestone 08 uses `milestone-08-directional-conveyors-and-items.txt`. The built-in image-generation source is preserved as `assets/visual/generated/milestone-08-directional-conveyors-and-items-source.png`; `scripts/extract_milestone_08_assets.py` reproducibly converts it into the palette-clean directional Conveyor, item, port, and placement-ghost sheets used by the Canvas application.

Milestone 09 uses `milestone-09-foundry-expansion-family.txt`. The built-in source is preserved as `assets/visual/generated/milestone-09-foundry-expansion-family-source.png`; `scripts/extract_milestone_09_assets.py` reproducibly converts it into palette-clean Foundry structures, construction frames, territory markers, and Conveyor fittings.

Milestone 10 uses `milestone-10-foundry-trade-family.txt`. The built-in source is preserved as `assets/visual/generated/milestone-10-foundry-trade-family-source.png`; `scripts/extract_milestone_10_assets.py` reproducibly converts it into the Trade Station, placement ghosts, packet, standing badge, and build glyph used by the one fixed contract.

Milestone 11 uses `milestone-11-research-detection-family.txt`. The built-in source is preserved as `assets/visual/generated/milestone-11-research-detection-family-source.png`; `scripts/extract_milestone_11_assets.py` reproducibly converts it into the registered Meridian sensor, scientist, and telemetry sheets.

Milestone 12 uses `milestone-12-warning-family.txt`. The built-in source is preserved as `assets/visual/generated/milestone-12-warning-family-source.png`; `scripts/extract_milestone_12_assets.py` reproducibly converts it into the sensor pulse, moving shadow, warning badges, warning light, scanlines, and glitch strips used by the completed warning sequence.

Milestone 13 uses `milestone-13-catastrophe-family.txt`. The built-in `stylized-concept` source is preserved as `assets/visual/generated/milestone-13-catastrophe-family-source.png`; `scripts/extract_milestone_13_assets.py` reproducibly applies registered crops, nearest-neighbor reduction, the exact 32-color palette, hard-alpha cleanup, opaque-plate construction, and frame validation to produce the six-frame asteroid sheet, five-frame impact sheet, six-frame debris sheet, destroyed-world plate, and ending plate used by the Canvas application. The source prompt uses earlier project imagery only for palette, density, lighting, outline, and composition context; it does not copy their artwork.

Milestone 13 audio has no image-generation prompt. `scripts/generate_milestone_13_audio.py` is its reproducibility record and uses fixed seeds to create the four shipped mono 22.05 kHz, 16-bit PCM finale WAV masters. The completed family passed the 75-asset audit and real-Canvas verification.
