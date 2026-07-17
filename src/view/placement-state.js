import {
  DEFAULT_CONVEYOR_DIRECTION,
  rotateConveyorDirection
} from "../simulation/logistics.js";

function itemIds(catalog) {
  return new Set(catalog.items.map((item) => item.id));
}

function entryIds(catalog) {
  return new Set([...catalog.items.map((item) => item.id), catalog.cancel.id]);
}

function copyTile(tile) {
  return tile ? { x: tile.x, y: tile.y } : null;
}

function addFeedback(state, action) {
  const sequence = state.feedbackSequence + 1;
  const itemId = action.itemId ?? state.selectedItemId;
  return {
    ...state,
    feedbackSequence: sequence,
    feedback: {
      id: sequence,
      kind: action.kind,
      status: action.status,
      tile: copyTile(action.tile),
      itemId,
      reason: action.reason ?? null,
      ...(itemId === "conveyor" ? {
        direction: action.direction ?? state.conveyorDirection ?? DEFAULT_CONVEYOR_DIRECTION
      } : {})
    }
  };
}

export function createPlacementState() {
  return {
    menuOpen: false,
    selectedItemId: null,
    conveyorDirection: DEFAULT_CONVEYOR_DIRECTION,
    hoveredItemId: null,
    feedback: null,
    feedbackSequence: 0
  };
}

export function reducePlacementState(state, action, catalog) {
  const buildableIds = itemIds(catalog);
  const menuEntryIds = entryIds(catalog);
  switch (action.type) {
    case "TOGGLE_BUILD_MENU":
      return state.menuOpen ? {
        ...state,
        menuOpen: false,
        selectedItemId: null,
        hoveredItemId: null,
        feedback: null
      } : {
        ...state,
        menuOpen: true,
        hoveredItemId: null,
        feedback: null
      };
    case "SELECT_BUILD_ITEM":
      if (!state.menuOpen || !buildableIds.has(action.itemId)) return state;
      return {
        ...state,
        selectedItemId: action.itemId,
        conveyorDirection: action.itemId === "conveyor" ? DEFAULT_CONVEYOR_DIRECTION : state.conveyorDirection,
        hoveredItemId: action.itemId,
        feedback: null
      };
    case "ROTATE_CONVEYOR_CLOCKWISE":
    case "ROTATE_CONVEYOR_COUNTERCLOCKWISE":
      if (state.selectedItemId !== "conveyor") return state;
      return {
        ...state,
        conveyorDirection: rotateConveyorDirection(
          state.conveyorDirection,
          action.type === "ROTATE_CONVEYOR_CLOCKWISE" ? 1 : -1
        ),
        feedback: null
      };
    case "HOVER_BUILD_ITEM": {
      const hoveredItemId = menuEntryIds.has(action.itemId) ? action.itemId : null;
      return hoveredItemId === state.hoveredItemId ? state : { ...state, hoveredItemId };
    }
    case "ESCAPE_BUILD_MENU":
    case "ACTIVATE_CANCEL":
      if (state.selectedItemId) {
        return addFeedback({ ...state, selectedItemId: null }, {
          kind: "cancel",
          status: "PLACEMENT CANCELLED",
          tile: action.tile,
          itemId: state.selectedItemId
        });
      }
      if (state.menuOpen) {
        return {
          ...state,
          menuOpen: false,
          hoveredItemId: null,
          feedback: null
        };
      }
      return state;
    case "CANCEL_ACTIVE_PLACEMENT":
      if (!state.selectedItemId) return state;
      return addFeedback({ ...state, selectedItemId: null }, {
        kind: "cancel",
        status: "PLACEMENT CANCELLED",
        tile: action.tile,
        itemId: state.selectedItemId
      });
    case "SHOW_PLACEMENT_FEEDBACK":
      return addFeedback(state, action);
    case "CLEAR_PLACEMENT_FEEDBACK":
      return state.feedback?.id === action.feedbackId ? { ...state, feedback: null } : state;
    case "RESET_PLACEMENT_INTERFACE":
      return createPlacementState();
    default:
      return state;
  }
}
