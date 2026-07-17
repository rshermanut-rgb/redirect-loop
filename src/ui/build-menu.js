import { drawBitmapText } from "./bitmap-text.js";

function menuEntries(catalog) {
  return [...catalog.items, catalog.cancel];
}

function entryFor(catalog, id) {
  return menuEntries(catalog).find((entry) => entry.id === id) ?? null;
}

function slotState(entry, reviewCase) {
  if ((reviewCase.unavailableItemIds ?? []).includes(entry.id)) return 3;
  if (reviewCase.selectedItemId === entry.id) return 2;
  if (reviewCase.hoveredItemId === entry.id) return 1;
  return 0;
}

function focusedEntry(catalog, reviewCase) {
  if (reviewCase.lockDetailsToSelection && reviewCase.selectedItemId) {
    return entryFor(catalog, reviewCase.selectedItemId) ?? catalog.items[0];
  }
  return entryFor(catalog, reviewCase.hoveredItemId) ??
    entryFor(catalog, reviewCase.selectedItemId) ?? catalog.items[0];
}

function economyForEntry(reviewCase, entryId) {
  return reviewCase.itemEconomy?.find((candidate) => candidate.itemId === entryId) ?? null;
}

function twoDigits(value) {
  return String(value).padStart(2, "0");
}

function formatCost(reviewCase, economy) {
  const quantityById = new Map(economy.cost.map((entry) => [entry.resourceId, entry.quantity]));
  const tokens = reviewCase.resourceDefinitions.map((resource) =>
    `${resource.costCode}${twoDigits(quantityById.get(resource.id) ?? 0)}`
  );
  const status = economy.available === false ? "LOCKED" : economy.affordable ? "AFFORDABLE" : "NOT ENOUGH";
  return `COST ${tokens.join(" ")} | ${status}`;
}

function compactValidation(entry, instruction) {
  if (instruction?.startsWith("INSUFFICIENT")) {
    return instruction.replace("INSUFFICIENT METAL ", "NEEDS ").replace("INSUFFICIENT ", "NEEDS ");
  }
  if (!instruction || instruction === "MOVE CURSOR TO MAP" || /^1-[56] SELECT/.test(instruction)) {
    return entry.requirement;
  }
  if (instruction === "VALID - COST AVAILABLE") return "VALID";
  if (instruction === "IRON DEPOSIT - COST AVAILABLE") return "DEPOSIT MATCH";
  return instruction.replace("INVALID ", "").replace("REQUIRES ", "NEEDS ");
}

export function formatBuildMenuDetails(entry, instruction, reviewCase) {
  if (entry.footprint) {
    const footprint = `${entry.footprint.width}X${entry.footprint.height}`;
    const economy = economyForEntry(reviewCase, entry.id);
    const conveyorDirection = entry.id === "conveyor" ?
      (reviewCase.conveyorDirection ?? reviewCase.preview?.direction ?? "EAST") : null;
    if (economy && reviewCase.resourceDefinitions?.length) {
      if (conveyorDirection) {
        return [
          `${entry.name} ${footprint} | DIR ${conveyorDirection}`,
          `${compactValidation(entry, instruction)} | R ROTATE`,
          formatCost(reviewCase, economy)
        ];
      }
      return [
        `${entry.name} ${footprint}`,
        `${entry.purpose} | ${compactValidation(entry, instruction)}`,
        formatCost(reviewCase, economy)
      ];
    }
    if (conveyorDirection) {
      return [
        `${entry.name} ${footprint} | DIR ${conveyorDirection}`,
        `${compactValidation(entry, instruction)} | R ROTATE`,
        "SHIFT+R REVERSE"
      ];
    }
    return [
      `${entry.name} ${footprint}`,
      `${entry.purpose} / ${entry.requirement}`,
      instruction
    ];
  }
  return [entry.name, entry.purpose, instruction];
}

export function drawBuildMenu(context, assets, catalog, reviewCase) {
  if (!reviewCase?.menuOpen) return false;
  const entries = menuEntries(catalog);
  const layout = catalog.layout;
  entries.forEach((entry, index) => {
    const x = layout.slots.x + index * layout.slots.stride;
    const y = layout.slots.y;
    const state = slotState(entry, reviewCase);
    context.drawImage(assets.buildIconSlots, state * 20, 0, 20, 20, x, y, 20, 20);
    context.drawImage(assets[entry.iconAsset], x + 2, y + 2);
    drawBitmapText(context, assets, entry.shortcut, x + 10, layout.shortcutsY, "center");
  });

  const lines = formatBuildMenuDetails(focusedEntry(catalog, reviewCase), reviewCase.instruction, reviewCase);
  drawBitmapText(context, assets, lines[0], layout.text.x, layout.text.line1Y);
  drawBitmapText(context, assets, lines[1], layout.text.x, layout.text.line2Y);
  drawBitmapText(context, assets, lines[2], layout.text.x, layout.text.line3Y);
  return true;
}
