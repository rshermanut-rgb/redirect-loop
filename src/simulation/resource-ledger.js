function paddedTransactionId(sequence) {
  return `transaction-${String(sequence).padStart(3, "0")}`;
}

function copyQuantity(entry) {
  return { id: entry.id, quantity: entry.quantity };
}

function normalizeStartingResources(resources) {
  if (!Array.isArray(resources) || resources.length === 0) {
    throw new Error("Resource ledger requires authored starting resources.");
  }
  const seen = new Set();
  return resources.map((resource) => {
    if (typeof resource?.id !== "string" || resource.id.length === 0 || seen.has(resource.id)) {
      throw new Error("Resource IDs must be non-empty and unique.");
    }
    if (!Number.isInteger(resource.startingQuantity) || resource.startingQuantity < 0) {
      throw new Error(`Resource starting quantity must be a non-negative integer: ${resource.id}.`);
    }
    seen.add(resource.id);
    return { id: resource.id, quantity: resource.startingQuantity };
  });
}

function normalizeCost(cost, knownResourceIds) {
  if (!Array.isArray(cost)) throw new Error("Resource cost must be an ordered array.");
  const seen = new Set();
  return cost.map((entry) => {
    if (typeof entry?.resourceId !== "string" || !knownResourceIds.has(entry.resourceId)) {
      throw new Error(`Resource cost references an unknown resource: ${entry?.resourceId ?? "missing"}.`);
    }
    if (seen.has(entry.resourceId)) {
      throw new Error(`Resource cost contains a duplicate resource: ${entry.resourceId}.`);
    }
    if (!Number.isInteger(entry.quantity) || entry.quantity <= 0) {
      throw new Error(`Resource cost quantity must be a positive integer: ${entry.resourceId}.`);
    }
    seen.add(entry.resourceId);
    return { resourceId: entry.resourceId, quantity: entry.quantity };
  });
}

function normalizeGrant(grants, knownResourceIds) {
  if (!Array.isArray(grants) || grants.length === 0) {
    throw new Error("Resource grant must be a non-empty ordered array.");
  }
  const seen = new Set();
  return grants.map((entry) => {
    if (typeof entry?.resourceId !== "string" || !knownResourceIds.has(entry.resourceId)) {
      throw new Error(`Resource grant references an unknown resource: ${entry?.resourceId ?? "missing"}.`);
    }
    if (seen.has(entry.resourceId)) {
      throw new Error(`Resource grant contains a duplicate resource: ${entry.resourceId}.`);
    }
    if (!Number.isSafeInteger(entry.quantity) || entry.quantity <= 0) {
      throw new Error(`Resource grant quantity must be a positive safe integer: ${entry.resourceId}.`);
    }
    seen.add(entry.resourceId);
    return { resourceId: entry.resourceId, quantity: entry.quantity };
  });
}

export function createResourceLedger(resources) {
  const normalizedResources = normalizeStartingResources(resources);
  return {
    initialResources: normalizedResources.map(copyQuantity),
    resources: normalizedResources.map(copyQuantity),
    transactions: [],
    nextTransactionSequence: 1
  };
}

export function getResourceQuantity(ledger, resourceId) {
  return ledger.resources.find((entry) => entry.id === resourceId)?.quantity ?? null;
}

export function evaluateAffordability(ledger, cost) {
  const knownResourceIds = new Set(ledger.resources.map((entry) => entry.id));
  const normalizedCost = normalizeCost(cost, knownResourceIds);
  const requirements = normalizedCost.map((entry) => {
    const available = getResourceQuantity(ledger, entry.resourceId);
    return {
      resourceId: entry.resourceId,
      required: entry.quantity,
      available,
      missing: Math.max(0, entry.quantity - available)
    };
  });
  return {
    affordable: requirements.every((entry) => entry.missing === 0),
    requirements
  };
}

export function deductResources(ledger, cost, descriptor = {}) {
  const affordability = evaluateAffordability(ledger, cost);
  if (!affordability.affordable) {
    return { ok: false, ledger, transaction: null, affordability };
  }

  const deductions = affordability.requirements.map((entry) => ({
    resourceId: entry.resourceId,
    quantity: entry.required
  }));
  const deductionByResource = new Map(deductions.map((entry) => [entry.resourceId, entry.quantity]));
  const transaction = {
    id: paddedTransactionId(ledger.nextTransactionSequence),
    type: descriptor.type ?? "deduction",
    referenceId: descriptor.referenceId ?? null,
    buildingType: descriptor.buildingType ?? null,
    deductions
  };
  return {
    ok: true,
    ledger: {
      ...ledger,
      resources: ledger.resources.map((entry) => ({
        id: entry.id,
        quantity: entry.quantity - (deductionByResource.get(entry.id) ?? 0)
      })),
      transactions: [...ledger.transactions, transaction],
      nextTransactionSequence: ledger.nextTransactionSequence + 1
    },
    transaction,
    affordability
  };
}

export function grantResources(ledger, grants, descriptor = {}) {
  const knownResourceIds = new Set(ledger.resources.map((entry) => entry.id));
  const normalizedGrants = normalizeGrant(grants, knownResourceIds);
  const grantByResource = new Map(normalizedGrants.map((entry) => [entry.resourceId, entry.quantity]));
  for (const entry of ledger.resources) {
    const quantity = entry.quantity + (grantByResource.get(entry.id) ?? 0);
    if (!Number.isSafeInteger(quantity)) {
      throw new Error(`Resource grant exceeds the safe ledger range: ${entry.id}.`);
    }
  }
  const transaction = {
    id: paddedTransactionId(ledger.nextTransactionSequence),
    type: descriptor.type ?? "grant",
    referenceId: descriptor.referenceId ?? null,
    buildingType: descriptor.buildingType ?? null,
    grants: normalizedGrants
  };
  return {
    ok: true,
    ledger: {
      ...ledger,
      resources: ledger.resources.map((entry) => ({
        id: entry.id,
        quantity: entry.quantity + (grantByResource.get(entry.id) ?? 0)
      })),
      transactions: [...ledger.transactions, transaction],
      nextTransactionSequence: ledger.nextTransactionSequence + 1
    },
    transaction
  };
}

export function resetResourceLedger(ledger) {
  return {
    initialResources: ledger.initialResources.map(copyQuantity),
    resources: ledger.initialResources.map(copyQuantity),
    transactions: [],
    nextTransactionSequence: 1
  };
}
