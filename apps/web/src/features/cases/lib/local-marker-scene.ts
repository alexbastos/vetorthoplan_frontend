import type { CalibrationMarker } from "../types/case-workspace"

type LocalMarkerSnapshot = { marker: CalibrationMarker | null; editing: boolean; pending: boolean }

function sameMarker(a: CalibrationMarker | null, b: CalibrationMarker | null) {
  if (a === b) return true
  if (!a || !b || a.kind !== b.kind) return false
  const scalar = (p: number, q: number) => Math.abs(p - q) <= Math.max(1e-12, Number.EPSILON * 4 * Math.max(1, Math.abs(p), Math.abs(q)))
  const point = (p: { x: number; y: number } | undefined, q: { x: number; y: number } | undefined) => p === q
    || Boolean(p && q && scalar(p.x, q.x) && scalar(p.y, q.y))
  return a.kind === "line" && b.kind === "line" ? point(a.start, b.start) && point(a.end, b.end)
    : a.kind === "circle" && b.kind === "circle" && point(a.center, b.center) && point(a.edge, b.edge) && scalar(a.radiusPx, b.radiusPx)
}

/** The local scene owns the displayed geometry. Transport acknowledgements never reset an active control. */
class LocalMarkerScene {
  private snapshot: LocalMarkerSnapshot
  private interaction: LocalMarkerSnapshot
  private origin: CalibrationMarker | null
  private originPending = false
  private sequence = 0
  private readonly listeners = new Set<() => void>()

  constructor(marker: CalibrationMarker | null, sequence = 0) {
    this.snapshot = { marker, editing: false, pending: false }
    this.interaction = { marker: null, editing: false, pending: false }
    this.origin = marker
    this.sequence = sequence
  }

  getSnapshot = () => this.snapshot
  // React needs gesture boundaries; Paper reads every geometry update directly.
  getInteractionSnapshot = () => this.interaction
  subscribe = (notify: () => void) => { this.listeners.add(notify); return () => { this.listeners.delete(notify) } }

  accept(marker: CalibrationMarker | null, sequence: number) {
    if (sequence < this.sequence) return
    if (this.snapshot.editing) { this.sequence = sequence; return }
    // Old React/cache props can still arrive after release. Wait for the new local intent to reach the draft.
    if (this.snapshot.pending && sequence === this.sequence && !sameMarker(marker, this.snapshot.marker)) return
    this.sequence = sequence
    this.origin = marker
    this.publish({ marker, editing: false, pending: false })
  }

  begin() {
    this.origin = this.snapshot.marker
    this.originPending = this.snapshot.pending
    this.publish({ ...this.snapshot, editing: true })
  }

  move(marker: CalibrationMarker) { this.publish({ marker, editing: true, pending: false }) }
  finish(marker: CalibrationMarker) { this.publish({ marker, editing: false, pending: true }) }
  cancel() {
    if (this.snapshot.editing) this.publish({ marker: this.origin, editing: false, pending: this.originPending })
  }

  private publish(next: LocalMarkerSnapshot) {
    if (sameMarker(next.marker, this.snapshot.marker) && next.editing === this.snapshot.editing && next.pending === this.snapshot.pending) return
    this.snapshot = next
    if (next.editing !== this.interaction.editing || next.pending !== this.interaction.pending) {
      this.interaction = { marker: null, editing: next.editing, pending: next.pending }
    }
    this.listeners.forEach(notify => notify())
  }
}

export { LocalMarkerScene }
export type { LocalMarkerSnapshot }
