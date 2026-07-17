import { drawBitmapText } from "../ui/bitmap-text.js";
import { RELEASE_SCREENS } from "../ui/release-shell-state.js";

export const RELEASE_MENU_LAYOUTS = Object.freeze({
  [RELEASE_SCREENS.OPENING]: Object.freeze({ x: 145, y: 135, stride: 24, width: 210, count: 3 }),
  [RELEASE_SCREENS.PAUSED]: Object.freeze({ x: 139, y: 91, stride: 25, width: 222, count: 4 }),
  [RELEASE_SCREENS.AUDIO]: Object.freeze({ x: 107, y: 88, stride: 28, width: 266, count: 4 }),
  [RELEASE_SCREENS.RESTART_CONFIRM]: Object.freeze({ x: 159, y: 152, stride: 25, width: 162, count: 2 })
});

function drawMenu(context, assets, labels, state, layout) {
  labels.forEach((label, index) => {
    const prefix = index === state.selectedIndex ? "> " : "  ";
    drawBitmapText(context, assets, `${prefix}${label}`, layout.x, layout.y + index * layout.stride);
  });
}

function drawShellBackground(context, assets) {
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-over";
  context.drawImage(assets.frame, 0, 0, 480, 270);
  context.restore();
}

function drawOpening(context, assets, state) {
  drawShellBackground(context, assets);
  drawBitmapText(context, assets, "REDIRECT LOOP", 240, 55, "center");
  drawBitmapText(context, assets, "A FACTORY AT THE END OF THE WORLD", 240, 79, "center");
  drawMenu(context, assets, ["NEW GAME", "CONTROLS", "AUDIO / ACCESSIBILITY"], state,
    RELEASE_MENU_LAYOUTS[RELEASE_SCREENS.OPENING]);
}

function drawPaused(context, assets, state) {
  drawShellBackground(context, assets);
  drawBitmapText(context, assets, "PRODUCTION PAUSED", 240, 51, "center");
  drawMenu(context, assets, ["RESUME", "CONTROLS", "AUDIO / ACCESSIBILITY", "RESTART NEW GAME"], state,
    RELEASE_MENU_LAYOUTS[RELEASE_SCREENS.PAUSED]);
  drawBitmapText(context, assets, "ESC / RESUME", 240, 226, "center");
}

function drawControls(context, assets, state) {
  drawShellBackground(context, assets);
  drawBitmapText(context, assets, "CONTROLS", 240, 33, "center");
  const lines = [
    "WASD / ARROWS       MOVE CAMERA",
    "B                   BUILD MENU",
    "1-6 / CLICK         SELECT BUILDING",
    "R / SHIFT+R         ROTATE CONVEYOR",
    "CLICK               PLACE / SELECT",
    "ESC / RIGHT CLICK   CANCEL / PAUSE",
    "SPACE               PAUSE",
    "1X / 2X             SIMULATION SPEED",
    "O                   AUDIO OPTIONS",
    "G                   SHOW / HIDE OBJECTIVE",
    "FLASH / MOTION      REDUCED IN AUDIO"
  ];
  lines.forEach((line, index) => drawBitmapText(context, assets, line, 70, 57 + index * 14));
  drawBitmapText(context, assets, "> BACK", 240, 226, "center");
}

function drawAudio(context, assets, state, options) {
  drawShellBackground(context, assets);
  drawBitmapText(context, assets, "AUDIO / ACCESSIBILITY", 240, 43, "center");
  const labels = [
    `MUSIC VOLUME          ${String(options.musicVolume).padStart(3, "0")}`,
    `EFFECTS VOLUME        ${String(options.sfxVolume).padStart(3, "0")}`,
    `REDUCED FLASH         ${options.reducedFlash ? "ON " : "OFF"}`,
    `REDUCED MOTION        ${options.reducedMotion ? "ON " : "OFF"}`
  ];
  drawMenu(context, assets, labels, state, RELEASE_MENU_LAYOUTS[RELEASE_SCREENS.AUDIO]);
  drawBitmapText(context, assets, "LEFT / RIGHT CHANGE", 240, 211, "center");
  drawBitmapText(context, assets, "ESC / BACK", 240, 229, "center");
}

function drawRestartConfirm(context, assets, state) {
  drawShellBackground(context, assets);
  drawBitmapText(context, assets, "RESTART NEW GAME?", 240, 75, "center");
  drawBitmapText(context, assets, "CURRENT PROGRESS WILL BE LOST.", 240, 105, "center");
  drawMenu(context, assets, ["RESTART", "KEEP PLAYING"], state,
    RELEASE_MENU_LAYOUTS[RELEASE_SCREENS.RESTART_CONFIRM]);
}

export function renderReleaseShell(context, assets, state, optionsState) {
  context.imageSmoothingEnabled = false;
  if (state.screen === RELEASE_SCREENS.OPENING) drawOpening(context, assets, state);
  else if (state.screen === RELEASE_SCREENS.PAUSED) drawPaused(context, assets, state);
  else if (state.screen === RELEASE_SCREENS.CONTROLS) drawControls(context, assets, state);
  else if (state.screen === RELEASE_SCREENS.AUDIO) drawAudio(context, assets, state, optionsState);
  else if (state.screen === RELEASE_SCREENS.RESTART_CONFIRM) drawRestartConfirm(context, assets, state);
}
