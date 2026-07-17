import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { renderReleaseShell } from "../src/rendering/release-shell-rendering.js";
import { createOptionsState } from "../src/ui/options-state.js";
import { createReleaseShellState, RELEASE_SCREENS } from "../src/ui/release-shell-state.js";

function context() {
  return {
    calls: [],
    imageSmoothingEnabled: true,
    globalAlpha: 0.25,
    globalCompositeOperation: "copy",
    save() { this.calls.push(["save"]); },
    restore() { this.calls.push(["restore"]); },
    setTransform(...args) { this.calls.push(["setTransform", ...args]); },
    drawImage(...args) { this.calls.push(["drawImage", ...args]); }
  };
}

test("every release shell screen redraws the authored frame and bitmap text on integer pixels", () => {
  const assets = { frame: { id: "frame" }, pixelFont: { id: "font" } };
  for (const screen of [
    RELEASE_SCREENS.OPENING,
    RELEASE_SCREENS.PAUSED,
    RELEASE_SCREENS.CONTROLS,
    RELEASE_SCREENS.AUDIO,
    RELEASE_SCREENS.RESTART_CONFIRM
  ]) {
    const target = context();
    renderReleaseShell(target, assets, { ...createReleaseShellState(), screen }, createOptionsState());
    const frame = target.calls.find((call) => call[0] === "drawImage" && call[1] === assets.frame);
    assert.deepEqual(frame, ["drawImage", assets.frame, 0, 0, 480, 270], screen);
    assert.deepEqual(target.calls.find((call) => call[0] === "setTransform"),
      ["setTransform", 1, 0, 0, 1, 0, 0]);
    for (const call of target.calls.filter((entry) => entry[0] === "drawImage")) {
      assert.equal(call.slice(2).every(Number.isInteger), true, `${screen}: ${JSON.stringify(call)}`);
    }
    assert.equal(target.imageSmoothingEnabled, false);
  }
});

test("the application resets the offscreen Canvas state before every complete frame", async () => {
  const source = await readFile("src/main.js", "utf8");
  assert.match(source, /frameContext\.reset/);
  assert.match(source, /frameBuffer\.width\s*=\s*canvas\.width/);
  assert.match(source, /frameContext\.imageSmoothingEnabled\s*=\s*false/);
});

