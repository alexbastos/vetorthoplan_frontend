import type { ImagePoint } from "../types/case-workspace"

type ImageRect = Readonly<{ left: number; top: number; width: number; height: number }>

/** Converts an axis-aligned input rectangle to source pixels. Rotated camera callers supply
 * inverse-projected coordinates and a virtual rectangle, not the image's DOM bounding box.
 */
function mapClientPointToImage(
  clientX: number,
  clientY: number,
  rect: ImageRect,
  widthPx: number,
  heightPx: number,
  edgeInset = 1,
  clampToImage = true,
): ImagePoint | null {
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)
    || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)
    || rect.width <= 0 || rect.height <= 0 || widthPx <= 0 || heightPx <= 0) return null

  const point = { x: (clientX - rect.left) / rect.width * widthPx, y: (clientY - rect.top) / rect.height * heightPx }
  return clampToImage ? { x: Math.max(0, Math.min(widthPx - edgeInset, point.x)),
    y: Math.max(0, Math.min(heightPx - edgeInset, point.y)) } : point
}

export { mapClientPointToImage }
