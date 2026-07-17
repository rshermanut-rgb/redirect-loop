import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ASSET_PATHS } from "../src/rendering/assets.js";
import { renderScene } from "../src/rendering/renderer.js";
import { createViewState } from "../src/view/view-state.js";

async function pngDimensions(path) {
  const buffer = await readFile(path);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), src: path };
}

test("renderer uses integer coordinates and integer sprite scales", async () => {
  const assets = Object.fromEntries(await Promise.all(Object.entries(ASSET_PATHS).map(async ([name, path]) => [name, await pngDimensions(path)])));
  const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
  const viewState = createViewState(scene);
  viewState.camera = { x: 101, y: 99 };
  const calls = [];
  const translations = [];
  const rotations = [];
  const context = {
    imageSmoothingEnabled: true,
    drawImage(image, ...args) { calls.push({ image, args }); },
    translate(x, y) { translations.push([x, y]); },
    rotate(angle) { rotations.push(angle); },
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, clearRect() {}, fillText() {}
  };

  renderScene(context, assets, scene, viewState);
  assert.equal(context.imageSmoothingEnabled, false);
  assert.ok(calls.length > 100);
  for (const { image, args } of calls) {
    let destination;
    let sourceSize;
    if (args.length === 2) {
      destination = [args[0], args[1], image.width, image.height];
      sourceSize = [image.width, image.height];
    } else if (args.length === 4) {
      destination = args;
      sourceSize = [image.width, image.height];
    } else {
      destination = args.slice(4, 8);
      sourceSize = [args[2], args[3]];
    }
    assert.ok(destination.every(Number.isInteger), `${image.src}: fractional destination ${destination}`);
    const scale = [destination[2] / sourceSize[0], destination[3] / sourceSize[1]];
    assert.ok(scale.every((value) => Number.isInteger(value) && value > 0), `${image.src}: non-integer scale ${scale}`);
  }
  assert.ok(translations.every((pair) => pair.every(Number.isInteger)));
  assert.ok(rotations.every((angle) => Math.abs(angle / (Math.PI / 2) - Math.round(angle / (Math.PI / 2))) < 1e-8));
});
