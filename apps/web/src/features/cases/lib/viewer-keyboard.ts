import { getViewerCameraProjection, type CameraPoint, type ViewerCamera, type ViewerCameraCommand } from "./viewer-camera"

function viewerArrowDelta(key: string): CameraPoint | null {
  switch (key) {
    case "ArrowLeft": return { x: -5, y: 0 }
    case "ArrowRight": return { x: 5, y: 0 }
    case "ArrowUp": return { x: 0, y: -5 }
    case "ArrowDown": return { x: 0, y: 5 }
    default: return null
  }
}

function viewerRotationStep(key: string) {
  return [",", "<"].includes(key) ? -1 : [".", ">"].includes(key) ? 1 : null
}

const viewerKeyboardKey = (key: string) => key === "<" ? "," : key === ">" ? "." : key

function viewerKeyboardDelta(camera: ViewerCamera | null, key: string): CameraPoint | null {
  const delta = viewerArrowDelta(key), inverse = camera && getViewerCameraProjection(camera)?.inverse
  return delta && inverse ? { x: inverse.a * delta.x + inverse.c * delta.y, y: inverse.b * delta.x + inverse.d * delta.y } : null
}

function viewerKeyboardCameraCommand(camera: ViewerCamera, key: string): ViewerCameraCommand | null {
  const delta = viewerArrowDelta(key), step = viewerRotationStep(key)
  // Camera pan is already expressed as image displacement in screen pixels.
  return delta ? { type: "pan", delta }
    : step !== null ? { type: "rotate", degrees: Math.round(camera.rotation + step) } : null
}

export { viewerArrowDelta, viewerRotationStep, viewerKeyboardKey, viewerKeyboardDelta, viewerKeyboardCameraCommand }
