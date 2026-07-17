export const OWNER_IDS = Object.freeze({
  PLAYER: "PLAYER",
  FOUNDRY: "FOUNDRY",
  MERIDIAN: "MERIDIAN"
});

export const OWNER_ID_ORDER = Object.freeze([
  OWNER_IDS.PLAYER,
  OWNER_IDS.FOUNDRY,
  OWNER_IDS.MERIDIAN
]);

const OWNER_ALIASES = Object.freeze({
  PLAYER: OWNER_IDS.PLAYER,
  FOUNDRY: OWNER_IDS.FOUNDRY,
  MERIDIAN: OWNER_IDS.MERIDIAN
});

export function normalizeOwnerId(value, fallback = null) {
  const candidate = value ?? fallback;
  if (typeof candidate !== "string" || candidate.trim().length === 0) {
    throw new Error("Owned simulation state requires an owner ID.");
  }
  const ownerId = OWNER_ALIASES[candidate.trim().toUpperCase()] ?? null;
  if (!ownerId) throw new Error(`Unknown simulation owner ID: ${candidate}.`);
  return ownerId;
}

export function ownerIdOf(value, fallback = null) {
  if (typeof value === "string") return normalizeOwnerId(value, fallback);
  const fallbackValue = typeof fallback === "object" ? fallback?.ownerId ?? fallback?.owner : fallback;
  return normalizeOwnerId(value?.ownerId ?? value?.owner, fallbackValue);
}

export function withCanonicalOwner(value, fallback = null) {
  return { ...value, ownerId: ownerIdOf(value, fallback) };
}

export function sameOwner(first, second) {
  return ownerIdOf(first) === ownerIdOf(second);
}

export function ownerItemPrefix(owner) {
  const ownerId = ownerIdOf(owner);
  return ownerId === OWNER_IDS.PLAYER ? "item" : `${ownerId.toLowerCase()}-item`;
}
