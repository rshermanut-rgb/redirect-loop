import { panCamera, clampCamera } from "./camera.js";
import { screenToTile } from "../world/hit-testing.js";

function copyTile(tile) {
  return tile ? { x: tile.x, y: tile.y } : null;
}

export function createViewState(scene) {
  return {
    camera: clampCamera(scene.initialCamera, scene),
    hoveredTile: null,
    selectedTile: null,
    internalMouse: null,
    isDragging: false,
    devOverlay: false
  };
}

export function reduceViewState(state, action, scene) {
  switch (action.type) {
    case "CAMERA_PAN": {
      const camera = panCamera(state.camera, action.dx, action.dy, scene);
      return {
        ...state,
        camera,
        hoveredTile: screenToTile(state.internalMouse, camera, scene)
      };
    }
    case "POINTER_MOVE":
      return {
        ...state,
        internalMouse: action.point ? { x: action.point.x, y: action.point.y } : null,
        hoveredTile: screenToTile(action.point, state.camera, scene)
      };
    case "SELECT_AT":
      return {
        ...state,
        selectedTile: copyTile(screenToTile(action.point, state.camera, scene))
      };
    case "CLEAR_SELECTION":
    case "ESCAPE":
      return { ...state, selectedTile: null };
    case "SET_DRAGGING":
      return { ...state, isDragging: Boolean(action.value) };
    case "TOGGLE_DEV_OVERLAY":
      return { ...state, devOverlay: !state.devOverlay };
    default:
      return state;
  }
}
