function hasScenario(catalog, scenarioId) {
  return catalog.scenarios.some((scenario) => scenario.id === scenarioId);
}

function validScenarioId(catalog, scenarioId) {
  return hasScenario(catalog, scenarioId) ? scenarioId : catalog.defaultScenarioId;
}

export function parseLogisticsReviewRequest(searchParams, catalog) {
  const active = searchParams.has("debug") && searchParams.get("review") === "logistics";
  return {
    active,
    scenarioId: validScenarioId(catalog, searchParams.get("case") ?? catalog.defaultScenarioId)
  };
}

export function getLogisticsReviewScenario(catalog, state) {
  if (!state.active) return null;
  return catalog.scenarios.find((scenario) => scenario.id === state.scenarioId) ?? null;
}

export function reduceLogisticsReviewState(state, action, catalog) {
  if (!state.active) return state;
  switch (action.type) {
    case "SET_LOGISTICS_REVIEW_SCENARIO":
      return { ...state, scenarioId: validScenarioId(catalog, action.scenarioId) };
    case "NEXT_LOGISTICS_REVIEW_SCENARIO":
    case "PREVIOUS_LOGISTICS_REVIEW_SCENARIO": {
      const index = Math.max(0, catalog.scenarios.findIndex((scenario) => scenario.id === state.scenarioId));
      const direction = action.type === "NEXT_LOGISTICS_REVIEW_SCENARIO" ? 1 : -1;
      const nextIndex = (index + direction + catalog.scenarios.length) % catalog.scenarios.length;
      return { ...state, scenarioId: catalog.scenarios[nextIndex].id };
    }
    default:
      return state;
  }
}
