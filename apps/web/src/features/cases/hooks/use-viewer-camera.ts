"use client"

import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react"

import { ViewerCameraStore, type ViewerCameraSession } from "../lib/viewer-camera-store"
import { clientPointToImage, getViewerCameraProjection, type CameraPoint, type CameraViewport,
  type ViewerCamera, type ViewerCameraCommand } from "../lib/viewer-camera"
import { ViewerCameraPresentation, viewerCameraInput } from "../lib/viewer-camera-presentation"
import type { WorkspaceHistory, CameraHistoryPose } from "../lib/workspace-history"
import type { WorkspaceViewerState } from "../lib/workspace-viewer-state"

const historyPose = (camera: ViewerCamera): CameraHistoryPose => ({ center: camera.center, scale: camera.scale, rotation: camera.rotation, mirrored: camera.mirrored })

function useViewerCamera({ context, imageKey, widthPx, heightPx, mirrored, viewportRef, cameraStore, history, viewerState }: {
  context?: object; imageKey: string; widthPx: number; heightPx: number; mirrored: boolean
  viewportRef: RefObject<HTMLDivElement | null>
  cameraStore?: ViewerCameraStore
  history?: WorkspaceHistory
  viewerState?: WorkspaceViewerState
}) {
  // The workspace QueryClient is isolated per organization. A context change discards this store.
  const store = useMemo(() => cameraStore ?? new ViewerCameraStore(), [context, cameraStore])
  const presentation = useMemo(() => new ViewerCameraPresentation(callback => window.requestAnimationFrame(callback),
    frame => window.cancelAnimationFrame(frame)), [store, context, imageKey, widthPx, heightPx])
  const session = useMemo<{ current: ViewerCameraSession | null }>(() => ({ current: null }), [presentation])
  const [camera, setCamera] = useState<ViewerCamera | null>(null)
  const [viewport, setViewport] = useState<CameraViewport>({ width: 0, height: 0 })
  const latestMirror = useRef(mirrored)
  latestMirror.current = mirrored
  const latestHistory = useRef(history)
  latestHistory.current = history
  const latestVisual = useRef(viewerState)
  latestVisual.current = viewerState
  const hydratedMirror = useRef<boolean | null>(null)
  const interaction = useRef(false)

  function recordCamera() {
    interaction.current = false
    const value = presentation.getSnapshot()
    if (session.current && value && getViewerCameraProjection(value)) latestHistory.current?.recordCamera(historyPose(value))
    if (session.current && value && getViewerCameraProjection(value)) latestVisual.current?.captureCamera(value)
  }

  function dispatch(command: ViewerCameraCommand, consolidate = true) {
    const current = session.current
    if (!current) return
    const next = store.dispatch(current, command)
    if (!consolidate && !interaction.current) {
      interaction.current = true
      latestVisual.current?.cameraAvailable()
    }
    presentation.set(next)
    if (consolidate) setCamera(next)
    if (command.type === "reset") recordCamera()
  }
  useLayoutEffect(() => {
    const current = store.open({ organizationId: "workspace", caseId: imageKey, imageId: imageKey, matrixId: imageKey,
      image: { widthPx, heightPx } }, { width: 0, height: 0 }, context)
    session.current = current
    setCamera(current ? store.getSnapshot(current) : null)
    let seeded = false
    const observer = new ResizeObserver(([entry]) => {
      if (session.current !== current || !current) return
      const size = { width: entry.contentRect.width, height: entry.contentRect.height }
      store.dispatch(current, { type: "resize", viewport: size })
      // A suspended camera cannot accept mirror commands. Reconcile the latest setting after every useful layout,
      // including restoration of a cached camera whose referenceScale did not change.
      const next = store.dispatch(current, { type: "mirror", mirrored: hydratedMirror.current ?? latestMirror.current })
      presentation.set(next); setCamera(next); setViewport(size)
      latestVisual.current?.cameraAvailable()
      if (!seeded && next && getViewerCameraProjection(next)) { seeded = true; latestHistory.current?.seedCamera(historyPose(next)) }
    })
    if (viewportRef.current) observer.observe(viewportRef.current)
    return () => {
      observer.disconnect()
      if (current) store.close(current)
      if (session.current === current) session.current = null
      presentation.dispose()
    }
  }, [store, context, presentation, imageKey, widthPx, heightPx, viewportRef])

  useLayoutEffect(() => viewerState?.attachCamera({
    read: presentation.getSnapshot,
    isInteracting: () => interaction.current,
    settle: () => { presentation.settle(); recordCamera() },
    apply: saved => {
      const current = session.current, before = presentation.getSnapshot()
      if (!current || !before || !getViewerCameraProjection(before)) return false
      const next = saved ? store.dispatch(current, { type: "restore", pose: { center: saved.center, scale: saved.scale,
        referenceScale: saved.reference_scale, rotation: saved.rotation_degrees, mirrored: saved.mirrored } })
        : (store.dispatch(current, { type: "mirror", mirrored: false }), store.dispatch(current, { type: "reset" }))
      if (!next || !getViewerCameraProjection(next)) return false
      hydratedMirror.current = next.mirrored
      presentation.set(next); presentation.settle(); setCamera(next)
      return true
    },
  }), [viewerState, store, presentation])

  useLayoutEffect(() => {
    if (hydratedMirror.current !== null) {
      if (mirrored !== hydratedMirror.current) return
      hydratedMirror.current = null
    }
    const before = presentation.getSnapshot()
    dispatch({ type: "mirror", mirrored })
    if (before && before.mirrored !== mirrored) recordCamera()
  }, [mirrored, camera?.referenceScale, presentation])

  useLayoutEffect(() => history?.attachCamera(pose => {
    const current = presentation.getSnapshot()
    if (!session.current || !current || !getViewerCameraProjection(current)) return false
    dispatch({ type: "mirror", mirrored: pose.mirrored }, false)
    dispatch({ type: "gesture", referenceZoom: pose.scale / current.referenceScale, rotation: pose.rotation,
      anchor: pose.center, point: { x: current.viewport.width / 2, y: current.viewport.height / 2 } }, false)
    presentation.settle(); setCamera(presentation.getSnapshot())
    const next = presentation.getSnapshot()
    interaction.current = false
    if (next) latestVisual.current?.captureCamera(next)
    return true
  }), [history, presentation])

  function input(pointer: { clientX: number; clientY: number }) {
    const current = presentation.getSnapshot(), rect = viewportRef.current?.getBoundingClientRect()
    const view = current && getViewerCameraProjection(current)
    if (!current || !rect || !view) return null
    const point = clientPointToImage(view, { x: pointer.clientX, y: pointer.clientY }, rect)
    return point ? viewerCameraInput(current, point) : null
  }
  function setPan(pan: CameraPoint, consolidate = false) {
    const current = presentation.getSnapshot(), view = current && getViewerCameraProjection(current)
    if (view) dispatch({ type: "pan", delta: { x: pan.x - view.pan.x, y: pan.y - view.pan.y } }, consolidate)
  }
  return { camera, viewport, presentation, input, setPan, dispatch,
    consolidate: () => { if (session.current) { setCamera(store.getSnapshot(session.current)); recordCamera() } },
    settle: () => {
      if (!session.current) return
      presentation.settle()
      setCamera(store.getSnapshot(session.current))
      recordCamera()
    } }
}

export { useViewerCamera }
