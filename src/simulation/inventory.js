import { OWNER_IDS, normalizeOwnerId } from "./owners.js";

export const INVENTORY_FAILURES = Object.freeze({
  INVALID_QUANTITY: "INVALID QUANTITY",
  RESOURCE_NOT_ALLOWED: "RESOURCE NOT ALLOWED",
  CAPACITY_EXCEEDED: "CAPACITY EXCEEDED",
  INSUFFICIENT_QUANTITY: "INSUFFICIENT QUANTITY"
});

function validResourceId(resourceId) {
  return typeof resourceId === "string" && resourceId.length > 0;
}

function copyEntry(entry) {
  return { resourceId: entry.resourceId, quantity: entry.quantity };
}

function validateAllowedResourceIds(resourceIds) {
  if (resourceIds === null || resourceIds === undefined) return null;
  if (!Array.isArray(resourceIds) || resourceIds.some((id) => !validResourceId(id)) ||
      new Set(resourceIds).size !== resourceIds.length) {
    throw new Error("Inventory allowed resource IDs must be unique non-empty strings.");
  }
  return [...resourceIds];
}

export function createInventory({
  capacity,
  allowedResourceIds = null,
  entries = [],
  ownerId = OWNER_IDS.PLAYER
}) {
  if (!Number.isInteger(capacity) || capacity <= 0) {
    throw new Error("Inventory capacity must be a positive integer.");
  }
  const allowed = validateAllowedResourceIds(allowedResourceIds);
  if (!Array.isArray(entries)) throw new Error("Inventory entries must be an array.");
  const sourceById = new Map();
  for (const entry of entries) {
    if (!validResourceId(entry?.resourceId) || sourceById.has(entry.resourceId) ||
        !Number.isInteger(entry.quantity) || entry.quantity < 0) {
      throw new Error("Inventory entries require unique resource IDs and non-negative integer quantities.");
    }
    if (allowed && !allowed.includes(entry.resourceId)) {
      throw new Error(`Inventory resource is not allowed: ${entry.resourceId}.`);
    }
    sourceById.set(entry.resourceId, entry.quantity);
  }
  const orderedIds = allowed ?? [...sourceById.keys()];
  const normalizedEntries = orderedIds.map((resourceId) => ({
    resourceId,
    quantity: sourceById.get(resourceId) ?? 0
  }));
  if (normalizedEntries.reduce((total, entry) => total + entry.quantity, 0) > capacity) {
    throw new Error("Inventory entries exceed total capacity.");
  }
  return {
    ownerId: normalizeOwnerId(ownerId),
    capacity,
    allowedResourceIds: allowed,
    entries: normalizedEntries
  };
}

export function inventoryQuantity(inventory, resourceId) {
  return inventory.entries.find((entry) => entry.resourceId === resourceId)?.quantity ?? 0;
}

export function inventoryTotal(inventory) {
  return inventory.entries.reduce((total, entry) => total + entry.quantity, 0);
}

export function inventoryAvailableSpace(inventory) {
  return inventory.capacity - inventoryTotal(inventory);
}

function invalidQuantity(quantity) {
  return !Number.isInteger(quantity) || quantity <= 0;
}

export function insertInventory(inventory, resourceId, quantity) {
  if (invalidQuantity(quantity)) {
    return { ok: false, inventory, reason: INVENTORY_FAILURES.INVALID_QUANTITY };
  }
  if (!validResourceId(resourceId) ||
      (inventory.allowedResourceIds && !inventory.allowedResourceIds.includes(resourceId))) {
    return { ok: false, inventory, reason: INVENTORY_FAILURES.RESOURCE_NOT_ALLOWED };
  }
  if (quantity > inventoryAvailableSpace(inventory)) {
    return { ok: false, inventory, reason: INVENTORY_FAILURES.CAPACITY_EXCEEDED };
  }
  const existing = inventory.entries.some((entry) => entry.resourceId === resourceId);
  const entries = existing ? inventory.entries.map((entry) => entry.resourceId === resourceId ?
    { resourceId, quantity: entry.quantity + quantity } : copyEntry(entry)) :
    [...inventory.entries.map(copyEntry), { resourceId, quantity }];
  return { ok: true, inventory: { ...inventory, entries }, reason: null };
}

export function removeInventory(inventory, resourceId, quantity) {
  if (invalidQuantity(quantity)) {
    return { ok: false, inventory, reason: INVENTORY_FAILURES.INVALID_QUANTITY };
  }
  if (!validResourceId(resourceId) ||
      (inventory.allowedResourceIds && !inventory.allowedResourceIds.includes(resourceId))) {
    return { ok: false, inventory, reason: INVENTORY_FAILURES.RESOURCE_NOT_ALLOWED };
  }
  if (inventoryQuantity(inventory, resourceId) < quantity) {
    return { ok: false, inventory, reason: INVENTORY_FAILURES.INSUFFICIENT_QUANTITY };
  }
  return {
    ok: true,
    inventory: {
      ...inventory,
      entries: inventory.entries.map((entry) => entry.resourceId === resourceId ?
        { resourceId, quantity: entry.quantity - quantity } : copyEntry(entry))
    },
    reason: null
  };
}

export function serializeInventory(inventory) {
  return JSON.stringify({
    ownerId: normalizeOwnerId(inventory.ownerId, OWNER_IDS.PLAYER),
    capacity: inventory.capacity,
    allowedResourceIds: inventory.allowedResourceIds ? [...inventory.allowedResourceIds] : null,
    entries: inventory.entries.map(copyEntry)
  });
}
