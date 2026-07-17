import { createFoundryReviewInput } from "../input/foundry-review-input.js";
import { createFinaleReviewInput } from "../input/finale-review-input.js";
import { createLogisticsReviewInput } from "../input/logistics-review-input.js";
import { createPlacementReviewInput } from "../input/placement-review-input.js";
import { createProductionReviewInput } from "../input/production-review-input.js";
import { createResearchReviewInput } from "../input/research-review-input.js";
import { createTradeReviewInput } from "../input/trade-review-input.js";
import { createWarningsReviewInput } from "../input/warnings-review-input.js";
import {
  getFoundryReviewScenario,
  parseFoundryReviewRequest,
  reduceFoundryReviewState
} from "../review/foundry-review-state.js";
import {
  getLogisticsReviewScenario,
  parseLogisticsReviewRequest,
  reduceLogisticsReviewState
} from "../review/logistics-review-state.js";
import {
  getPlacementReviewCase,
  parsePlacementReviewRequest,
  reducePlacementReviewState
} from "../review/placement-review-state.js";
import {
  getProductionReviewScenario,
  parseProductionReviewRequest,
  reduceProductionReviewState
} from "../review/production-review-state.js";
import {
  getTradeReviewScenario,
  parseTradeReviewRequest,
  reduceTradeReviewState
} from "../review/trade-review-state.js";
import {
  getResearchReviewScenario,
  parseResearchReviewRequest,
  reduceResearchReviewState
} from "../review/research-review-state.js";
import {
  getWarningsReviewScenario,
  parseWarningsReviewRequest,
  reduceWarningsReviewState
} from "../review/warnings-review-state.js";
import {
  getFinaleReviewScenario,
  parseFinaleReviewRequest,
  reduceFinaleReviewState
} from "../review/finale-review-state.js";
import {
  createProductionReviewWorld,
  resetProductionReviewWorld
} from "../simulation/production-review.js";
import {
  createLogisticsReviewWorld,
  resetLogisticsReviewWorld
} from "../simulation/logistics-review.js";
import {
  createFoundryReviewWorld,
  resetFoundryReviewWorld
} from "../simulation/foundry-review.js";
import {
  createTradeReviewWorld,
  resetTradeReviewWorld
} from "../simulation/trade-review.js";
import {
  createResearchReviewWorld,
  resetResearchReviewWorld
} from "../simulation/research-review.js";
import {
  createWarningsReviewWorld,
  resetWarningsReviewWorld
} from "../simulation/warnings-review.js";
import {
  createFinaleReviewWorld,
  resetFinaleReviewWorld
} from "../simulation/finale-review.js";
import { drawDevelopmentOverlay } from "../rendering/dev-overlay.js";

export {
  createFoundryReviewInput,
  createFinaleReviewInput,
  createLogisticsReviewInput,
  createPlacementReviewInput,
  createProductionReviewInput,
  createResearchReviewInput,
  createTradeReviewInput,
  createWarningsReviewInput,
  getFoundryReviewScenario,
  parseFoundryReviewRequest,
  reduceFoundryReviewState,
  getLogisticsReviewScenario,
  parseLogisticsReviewRequest,
  reduceLogisticsReviewState,
  getPlacementReviewCase,
  parsePlacementReviewRequest,
  reducePlacementReviewState,
  getProductionReviewScenario,
  parseProductionReviewRequest,
  reduceProductionReviewState,
  getTradeReviewScenario,
  parseTradeReviewRequest,
  reduceTradeReviewState,
  getResearchReviewScenario,
  parseResearchReviewRequest,
  reduceResearchReviewState,
  getWarningsReviewScenario,
  parseWarningsReviewRequest,
  reduceWarningsReviewState,
  getFinaleReviewScenario,
  parseFinaleReviewRequest,
  reduceFinaleReviewState,
  createProductionReviewWorld,
  resetProductionReviewWorld,
  createLogisticsReviewWorld,
  resetLogisticsReviewWorld,
  createFoundryReviewWorld,
  resetFoundryReviewWorld,
  createTradeReviewWorld,
  resetTradeReviewWorld,
  createResearchReviewWorld,
  resetResearchReviewWorld,
  createWarningsReviewWorld,
  resetWarningsReviewWorld,
  createFinaleReviewWorld,
  resetFinaleReviewWorld
};

export async function loadReviewCatalogs() {
  const names = ["placement", "production", "logistics", "foundry", "trade", "research", "warnings", "finale"];
  const responses = await Promise.all(names.map((name) => fetch(`data/${name}-review.json`)));
  responses.forEach((response, index) => {
    if (!response.ok) throw new Error(`${names[index]} review data failed: ${response.status}`);
  });
  const values = await Promise.all(responses.map((response) => response.json()));
  return Object.fromEntries(names.map((name, index) => [name, values[index]]));
}

const parsers = Object.freeze({
  placement: parsePlacementReviewRequest,
  production: parseProductionReviewRequest,
  logistics: parseLogisticsReviewRequest,
  foundry: parseFoundryReviewRequest,
  trade: parseTradeReviewRequest,
  research: parseResearchReviewRequest,
  warnings: parseWarningsReviewRequest,
  finale: parseFinaleReviewRequest
});
const getters = Object.freeze({
  placement: getPlacementReviewCase,
  production: getProductionReviewScenario,
  logistics: getLogisticsReviewScenario,
  foundry: getFoundryReviewScenario,
  trade: getTradeReviewScenario,
  research: getResearchReviewScenario,
  warnings: getWarningsReviewScenario,
  finale: getFinaleReviewScenario
});
const reducers = Object.freeze({
  placement: reducePlacementReviewState,
  production: reduceProductionReviewState,
  logistics: reduceLogisticsReviewState,
  foundry: reduceFoundryReviewState,
  trade: reduceTradeReviewState,
  research: reduceResearchReviewState,
  warnings: reduceWarningsReviewState,
  finale: reduceFinaleReviewState
});
const worldCreators = Object.freeze({
  production: createProductionReviewWorld,
  logistics: createLogisticsReviewWorld,
  foundry: createFoundryReviewWorld,
  trade: createTradeReviewWorld,
  research: createResearchReviewWorld,
  warnings: createWarningsReviewWorld,
  finale: createFinaleReviewWorld
});
const worldResetters = Object.freeze({
  production: resetProductionReviewWorld,
  logistics: resetLogisticsReviewWorld,
  foundry: resetFoundryReviewWorld,
  trade: resetTradeReviewWorld,
  research: resetResearchReviewWorld,
  warnings: resetWarningsReviewWorld,
  finale: resetFinaleReviewWorld
});
const inputCreators = Object.freeze({
  placement: createPlacementReviewInput,
  production: createProductionReviewInput,
  logistics: createLogisticsReviewInput,
  foundry: createFoundryReviewInput,
  trade: createTradeReviewInput,
  research: createResearchReviewInput,
  warnings: createWarningsReviewInput,
  finale: createFinaleReviewInput
});

export const reviewRuntime = Object.freeze({
  drawOverlay: drawDevelopmentOverlay,
  parse(kind, params, catalog) {
    return parsers[kind](params, catalog);
  },
  get(kind, catalog, state) {
    return getters[kind](catalog, state);
  },
  reduce(kind, state, action, catalog) {
    return reducers[kind](state, action, catalog);
  },
  createWorld(kind, world, catalog, scenarioId) {
    return worldCreators[kind](world, catalog, scenarioId);
  },
  resetWorld(kind, world, catalog) {
    return worldResetters[kind](world, catalog);
  },
  createInput(kind, options) {
    return inputCreators[kind](options);
  }
});
