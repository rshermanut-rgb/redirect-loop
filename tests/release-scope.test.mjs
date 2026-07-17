import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

async function sourceFiles(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await sourceFiles(path));
    else if (entry.isFile() && path.endsWith(".js") && !path.includes("development")) result.push(path);
  }
  return result;
}

test("ordinary release state has no deferred narrative-system identifiers", async () => {
  const forbidden = /\b(?:timeLoop|loopCount|retainedKnowledge|playerKnowledge|trustState|persuasionState|planetaryDefense|alternateEnding|postImpactProgression)\b/i;
  for (const path of await sourceFiles("src")) {
    assert.doesNotMatch(await readFile(path, "utf8"), forbidden, path);
  }
  for (const path of [
    "data/demo-scene.json", "data/placement.json", "data/economy.json", "data/production.json",
    "data/logistics.json", "data/foundry.json", "data/trade.json", "data/research.json",
    "data/warnings.json", "data/finale.json"
  ]) {
    assert.doesNotMatch(await readFile(path, "utf8"), forbidden, path);
  }
});

