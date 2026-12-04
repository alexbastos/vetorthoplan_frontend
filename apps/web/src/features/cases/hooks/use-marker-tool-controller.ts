"use client"

import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react"

import type { CircleHit } from "../lib/circle-marker-interaction"
import { distanceLineHasValidSize, distanceMarkerFromKeyboard } from "../lib/distance-line-interaction"
import { mapClientPointToImage } from "../lib/image-coordinate-map"
import { imagePointToNormalized, type ImageDimensions } from "../lib/image-point-space"
import type { LineHit } from "../lib/line-marker-interaction"
import type { PaperMarkerScene } from "../lib/paper-marker-scene"
import { viewerEditorInPixels, type ViewerEditor } from "../lib/viewer-editor"
import { beginMarkerDrag, markerFromDrag, markerFromKeyboard } from "../lib/viewer-marker-interaction"
import type { CalibrationMarker, ImagePoint } from "../types/case-workspace"
import { LocalMarkerScene, type LocalMarkerSnapshot } from "../lib/local-marker-scene"
import { viewerInputContains } from "../lib/viewer-camera-presentation"
import { ViewerToolGesture } from "../lib/viewer-tool-gesture"

type MarkerToolEditor = Extract<ViewerEditor, { kind: "calibration" | "distance" | "distance-select" }>
type Pointer = { clientX: number; clientY: number }
type Arrow = { key: string; shiftKey: boolean; altKey: boolean; repeat?: boolean; preventDefault: () => void }
type Options = {
  owner: string; sceneKey: string; editor: MarkerToolEditor | null; dimensions: ImageDimensions
  edgeInset: number; mirrored: boolean; blocked: boolean
  renderer: { ready: boolean; sceneRef: RefObject<Pick<PaperMarkerScene, "hitTest" | "togglePrecision" | "pickDistance" | "projectLineEndpoint"> | null> }
  cameraInput: (pointer: Pointer) => { point: { x: number; y: number }; rect: { left: number; top: number; right: number; bottom: number; width: number; height: number } } | null
}
type Gesture = {
  owner: string; session: ViewerToolGesture<CalibrationMarker>
  constrainPointer: boolean
  notify: (marker: CalibrationMarker | null) => void
  frame: number | null; pendingPointer: Pointer | null
}
type Start = { kind: "ignored" } | { kind: "edit" } | { kind: "select"; id: string }
const MIN_DISTANCE_DRAG_PX = 4
const ARROWS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"])
const EMPTY_SCENE: LocalMarkerSnapshot = { marker: null, editing: false, pending: false }
const emptySnapshot = () => EMPTY_SCENE
const emptySubscription = () => () => {}

/** Owns marker interaction, not viewport transforms, clinical scale or remote writes.
 * The viewer transports pointer capture; both tool families enter through this interface.
 */
function useMarkerToolController(options: Options) {
  const { owner, sceneKey, editor, dimensions, edgeInset, mirrored, blocked, renderer } = options
  const { marker, markerKind, readOnly, tool, onMarkerChange } = viewerEditorInPixels(editor ?? { kind: "none" }, dimensions)
  const canEdit = !blocked && !readOnly && tool === "mark"
  const localScene = useMemo(() => editor?.kind === "distance" || editor?.kind === "calibration"
    ? new LocalMarkerScene(marker, editor.kind === "distance" ? editor.geometrySequence : 0) : null,
    // Geometry is reconciled below; only opening another local editor creates another scene.
    [sceneKey, editor?.kind])
  const local = useSyncExternalStore(localScene?.subscribe ?? emptySubscription,
    (renderer.ready ? localScene?.getInteractionSnapshot : localScene?.getSnapshot) ?? emptySnapshot, emptySnapshot)
  useLayoutEffect(() => { localScene?.accept(marker, editor?.kind === "distance" ? editor.geometrySequence ?? 0 : 0) },
    [localScene, marker, editor?.kind === "distance" ? editor.geometrySequence : undefined])
  const current = useRef(options)
  current.current = options
  const gesture = useRef<Gesture | null>(null)
  const keyboard = useRef<{ owner: string; marker: CalibrationMarker; keys: Set<string>; notify: (marker: CalibrationMarker | null) => void } | null>(null)
  const [preview, setPreview] = useState<{ owner: string; marker: CalibrationMarker } | null>(null)
  const [hover, setHover] = useState<{ owner: string; part: LineHit | CircleHit } | null>(null)
  const picking = editor?.kind === "distance" || editor?.kind === "distance-select" ? editor.picking : undefined

  const cancel = useCallback((expectedOwner?: string) => {
    if (keyboard.current && (!expectedOwner || keyboard.current.owner === expectedOwner)) {
      const active = keyboard.current
      keyboard.current = null
      localScene?.cancel()
      active.notify(null)
    }
    const active = gesture.current
    if (active && (!expectedOwner || active.owner === expectedOwner)) {
      gesture.current = null
      if (active.frame !== null) window.cancelAnimationFrame(active.frame)
      localScene?.cancel()
      active.notify(null)
    }
    setPreview(value => expectedOwner && value?.owner !== expectedOwner ? value : null)
    setHover(value => expectedOwner && value?.owner !== expectedOwner ? value : null)
  }, [localScene])

  useEffect(() => {
    const onBlur = () => cancel(owner)
    window.addEventListener("blur", onBlur)
    return () => { window.removeEventListener("blur", onBlur); cancel(owner) }
  }, [owner, cancel])

  function pointFromPointer(pointer: Pointer, requireInside = false, inset = edgeInset, constrain = true): ImagePoint | null {
    const input = current.current.cameraInput(pointer)
    if (!input || requireInside && !viewerInputContains(input.point, input.rect)) return null
    return mapClientPointToImage(input.point.x, input.point.y, input.rect, dimensions.widthPx, dimensions.heightPx, inset, constrain)
  }

  function hitTest(pointer: Pointer, candidate = localScene ? localScene.getSnapshot().marker : marker): LineHit | CircleHit {
    if (!canEdit || current.current.owner !== owner || candidate?.kind !== markerKind || !renderer.ready) return null
    const point = pointFromPointer(pointer, true, 0)
    return point ? renderer.sceneRef.current?.hitTest(point) ?? null : null
  }

  function pick(pointer: Pointer) {
    const point = pointFromPointer(pointer, true, 0)
    return !blocked && renderer.ready && current.current.owner === owner && picking?.enabled && point
      ? renderer.sceneRef.current?.pickDistance(point, picking.lines, picking.selectedId) ?? null : null
  }

  function notifyPreview(value: CalibrationMarker | null) {
    if (editor?.kind !== "distance") return
    editor.onGeometryPreview?.(value?.kind === "line" ? {
      start: imagePointToNormalized(value.start, dimensions), end: imagePointToNormalized(value.end, dimensions),
    } : null)
  }

  function begin(pointer: Pointer): Start {
    if (!canEdit || !editor || current.current.owner !== owner || gesture.current) return { kind: "ignored" }
    const start = pointFromPointer(pointer, true)
    if (!start) return { kind: "ignored" }
    const hit = hitTest(pointer)
    const localMarker = localScene ? localScene.getSnapshot().marker : marker
    if (editor.kind === "distance" && editor.intent === "update") {
      const candidate = pick(pointer)
      if (candidate && candidate.id !== editor.id) return { kind: "select", id: candidate.id }
      if (!hit) return { kind: "ignored" }
    }
    if (editor.kind === "distance" && editor.intent === "create" && marker && !hit) return { kind: "ignored" }
    const drag = beginMarkerDrag(localMarker, markerKind, hit, start, renderer.ready)
    if (editor.kind === "distance" && editor.lockAngle && drag.kind === "move-line") return { kind: "ignored" }
    const endpoint = (drag.kind === "resize-line" || drag.kind === "resize-circle-diameter") && drag.pointerOffset ? drag.endpoint : null
    const session = new ViewerToolGesture(pointer, {
      update: point => {
        if (editor.kind === "distance" && editor.lockAngle && drag.kind === "resize-line") {
          const base = localScene?.getSnapshot().marker ?? drag.marker
          const adjusted = drag.pointerOffset ? { x: point.x - drag.pointerOffset.x, y: point.y - drag.pointerOffset.y } : point
          const projected = base.kind === "line" && renderer.sceneRef.current?.projectLineEndpoint(base, drag.endpoint, adjusted)
          return projected && base.kind === "line" ? { ...base, [drag.endpoint]: projected } : base
        }
        return markerFromDrag(drag, point, dimensions, edgeInset)
      },
      minimumTravel: drag.kind === "create" && editor.kind === "distance" ? MIN_DISTANCE_DRAG_PX : 0,
      precision: endpoint && (hit === "start" || hit === "end") ? () => renderer.sceneRef.current?.togglePrecision(endpoint) : undefined,
      valid: candidate => candidate.kind === "circle" ? Number.isFinite(candidate.radiusPx) && candidate.radiusPx > 0
        : distanceLineHasValidSize(candidate),
    })
    gesture.current = { owner, session, constrainPointer: drag.kind === "create", notify: notifyPreview, frame: null, pendingPointer: null }
    localScene?.begin()
    setHover({ owner, part: hit })
    if (editor.kind === "distance" && hit && hit !== "edge") editor.onKeyboardTargetChange?.(hit)
    return { kind: "edit" }
  }

  function move(pointer: Pointer) {
    const active = gesture.current
    if (current.current.owner !== owner) return
    if (!active) { setHover({ owner, part: hitTest(pointer) }); return }
    if (active.owner !== owner || !canEdit) { cancel(active.owner); return }
    if (!active.session.track(pointer)) return
    if (localScene && renderer.ready) {
      active.pendingPointer = { clientX: pointer.clientX, clientY: pointer.clientY }
      if (active.frame === null) active.frame = window.requestAnimationFrame(() => {
        active.frame = null
        const pending = active.pendingPointer
        active.pendingPointer = null
        const options = current.current
        if (!pending || gesture.current !== active || options.owner !== active.owner || options.blocked
          || !options.editor || options.editor.kind !== "distance" && options.editor.kind !== "calibration"
          || !options.editor.editable || options.editor.tool !== "mark") return
        const point = pointFromPointer(pending, false, edgeInset, active.constrainPointer)
        if (!point) return
        const next = active.session.preview(pending, point)
        if (!next) return
        localScene.move(next)
        // Measurement panels and label placement must not block the pointer's geometry update.
        startTransition(() => active.notify(next))
      })
      return
    }
    const point = pointFromPointer(pointer, false, edgeInset, active.constrainPointer)
    const next = point && active.session.preview(pointer, point)
    if (!next) return
    if (localScene) localScene.move(next)
    else setPreview({ owner, marker: next })
    active.notify(next)
  }

  function end(pointer: Pointer) {
    const active = gesture.current
    if (!active) return
    if (active.frame !== null) window.cancelAnimationFrame(active.frame)
    active.frame = null
    active.pendingPointer = null
    if (active.owner !== owner || current.current.owner !== owner || !canEdit) { cancel(active.owner); return }
    const next = active.session.finish(pointer, pointFromPointer(pointer, false, edgeInset, active.constrainPointer))
    const committed = next ?? marker
    // Release the local session before notifying callers; a commit can switch editor/image immediately.
    gesture.current = null
    if (localScene) {
      if (next) localScene.finish(next)
      else localScene.cancel()
    } else setPreview(null)
    setHover({ owner, part: hitTest(pointer, committed) })
    if (next) onMarkerChange(next, "pointer")
    active.notify(null)
  }

  function keyDown(event: Arrow, delta?: ImagePoint) {
    if (!canEdit || !marker || gesture.current || current.current.owner !== owner || !ARROWS.has(event.key)) return
    event.preventDefault()
    if (event.repeat && !keyboard.current?.keys.has(event.key)) return
    const active = keyboard.current ?? { owner, marker, keys: new Set<string>(), notify: notifyPreview }
    active.keys.add(event.key)
    const input = { key: event.key, shiftKey: event.shiftKey, altKey: event.altKey, delta }
    const next = editor?.kind === "distance" && active.marker.kind === "line"
      ? distanceMarkerFromKeyboard(active.marker, editor.keyboardTarget ?? "body", input, dimensions, mirrored,
        editor.lockAngle ? (marker, endpoint, point) => renderer.sceneRef.current?.projectLineEndpoint(marker, endpoint, point) ?? null : undefined)
      : markerFromKeyboard(active.marker, input, dimensions, edgeInset, mirrored)
    // The reference's global keyboard translation remains available. Our separate
    // endpoint shortcuts use the same projection as dragging, keeping their intent precise.
    if (next) {
      if (localScene && !keyboard.current) localScene.begin()
      keyboard.current = { ...active, marker: next }
      if (localScene) localScene.move(next)
      else setPreview({ owner, marker: next })
      active.notify(next)
    }
  }

  function keyUp(key: string) {
    const active = keyboard.current
    if (!active || !active.keys.delete(key) || active.keys.size) return
    if (active.owner !== owner || current.current.owner !== owner || !canEdit) { cancel(active.owner); return }
    keyboard.current = null
    localScene?.finish(active.marker)
    setPreview(null)
    onMarkerChange(active.marker, "keyboard")
    active.notify(null)
  }

  return {
    preview: localScene ? local.editing || local.pending ? localScene.getSnapshot().marker : null : preview?.owner === owner ? preview.marker : null,
    localScene,
    hoveredPart: hover?.owner === owner ? hover.part : null,
    cancel, keyDown, keyUp,
    pointer: { begin, move, end, leave: () => setHover(null) },
    selection: { pick, select: (id: string) => {
      if (!blocked && current.current.owner === owner && picking?.enabled && picking.lines.some(line => line.id === id)) picking.onSelect(id)
    } },
  }
}

export { useMarkerToolController }
