function hasCase(catalog, caseId) {
  return catalog.cases.some((reviewCase) => reviewCase.id === caseId);
}

function validCaseId(catalog, caseId) {
  return hasCase(catalog, caseId) ? caseId : catalog.defaultCaseId;
}

export function createPlacementReviewState(catalog, request = {}) {
  return {
    active: Boolean(request.active),
    caseId: validCaseId(catalog, request.caseId)
  };
}

export function parsePlacementReviewRequest(searchParams, catalog) {
  const active = searchParams.get("review") === "placement";
  return createPlacementReviewState(catalog, {
    active,
    caseId: searchParams.get("case") ?? catalog.defaultCaseId
  });
}

export function getPlacementReviewCase(catalog, state) {
  if (!state.active) return null;
  return catalog.cases.find((reviewCase) => reviewCase.id === state.caseId) ?? null;
}

export function reducePlacementReviewState(state, action, catalog) {
  switch (action.type) {
    case "TOGGLE_PLACEMENT_REVIEW":
      return { ...state, active: !state.active };
    case "SET_PLACEMENT_REVIEW_CASE":
      return { ...state, active: true, caseId: validCaseId(catalog, action.caseId) };
    case "NEXT_PLACEMENT_REVIEW_CASE":
    case "PREVIOUS_PLACEMENT_REVIEW_CASE": {
      const index = Math.max(0, catalog.cases.findIndex((reviewCase) => reviewCase.id === state.caseId));
      const direction = action.type === "NEXT_PLACEMENT_REVIEW_CASE" ? 1 : -1;
      const nextIndex = (index + direction + catalog.cases.length) % catalog.cases.length;
      return { active: true, caseId: catalog.cases[nextIndex].id };
    }
    default:
      return state;
  }
}
