import { createViewerCamera, reduceViewerCamera, type CameraImage, type CameraViewport, type ViewerCamera, type ViewerCameraCommand } from "./viewer-camera"

type ViewerCameraIdentity = Readonly<{
  organizationId: string
  caseId: string
  imageId: string
  /** Stable original-matrix identity/version. Never a signed preview URL or plan revision. */
  matrixId: string
  image: CameraImage
}>
type ViewerCameraSession = Readonly<{ token: symbol }>
type ImageIdentity = Pick<ViewerCameraIdentity, "organizationId" | "caseId" | "imageId">
type Entry = { identity: ViewerCameraIdentity; camera: ViewerCamera | null }
const imageKey = (identity: ImageIdentity) => JSON.stringify([identity.organizationId, identity.caseId, identity.imageId])
const nonempty = (value: string) => typeof value === "string" && value.trim().length > 0

/** In-memory camera snapshots only; owns no clinical document, cache query or persistence.
 * A new open/close/remove/clear invalidates captured sessions, even when reopening the same image.
 */
class ViewerCameraStore {
  private readonly entries = new Map<string, Entry>()
  private organizationId: string | null = null
  private context: object | undefined
  private active: { session: ViewerCameraSession; key: string } | null = null

  open(identity: ViewerCameraIdentity, viewport: CameraViewport, context?: object): ViewerCameraSession | null {
    this.active = null
    if (this.context !== context || nonempty(identity.organizationId) && this.organizationId !== identity.organizationId) this.clear()
    if (![identity.organizationId, identity.caseId, identity.imageId, identity.matrixId].every(nonempty)
      || ![identity.image.widthPx, identity.image.heightPx].every(value => Number.isFinite(value) && value > 0)) return null
    this.organizationId = identity.organizationId
    this.context = context
    const key = imageKey(identity), cached = this.entries.get(key)
    let entry: Entry
    if (cached && cached.identity.matrixId === identity.matrixId && cached.identity.image.widthPx === identity.image.widthPx
      && cached.identity.image.heightPx === identity.image.heightPx) {
      entry = cached
      entry.camera = entry.camera ? reduceViewerCamera(entry.camera, { type: "resize", viewport }) : createViewerCamera(identity.image, viewport)
    } else {
      entry = { identity: Object.freeze({ organizationId: identity.organizationId, caseId: identity.caseId, imageId: identity.imageId,
        matrixId: identity.matrixId, image: Object.freeze({ widthPx: identity.image.widthPx, heightPx: identity.image.heightPx }) }),
        camera: createViewerCamera(identity.image, viewport) }
      this.entries.set(key, entry)
    }
    const session = Object.freeze({ token: Symbol("viewer-camera-session") })
    this.active = { session, key }
    return session
  }

  getSnapshot(session: ViewerCameraSession): ViewerCamera | null {
    return this.active?.session === session ? this.entries.get(this.active.key)?.camera ?? null : null
  }

  dispatch(session: ViewerCameraSession, command: ViewerCameraCommand): ViewerCamera | null {
    if (this.active?.session !== session) return null
    const entry = this.entries.get(this.active.key)
    if (!entry) return null
    // Opening before layout is measured does not fabricate a camera; the first useful resize initializes it.
    entry.camera = entry.camera ? reduceViewerCamera(entry.camera, command)
      : command.type === "resize" ? createViewerCamera(entry.identity.image, command.viewport) : null
    return entry.camera
  }

  close(session: ViewerCameraSession): void {
    if (this.active?.session === session) this.active = null
  }

  remove(identity: ImageIdentity): void {
    const key = imageKey(identity)
    this.entries.delete(key)
    if (this.active?.key === key) this.active = null
  }

  /** The viewer owner must call this on logout/disposal; changing organization also clears automatically. */
  clear(): void {
    this.active = null
    this.organizationId = null
    this.context = undefined
    this.entries.clear()
  }
}

export { ViewerCameraStore }
export type { ViewerCameraIdentity, ViewerCameraSession }
