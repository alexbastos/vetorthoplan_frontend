import type { SceneFamily } from "./scene-selection"

type CalibrationMeasureToken = Readonly<{ entry: number; tool: SceneFamily }>

/** The tool chosen before the image had a scale. It is a local request awaiting scale, never a clinical object or a save command.
 * The workspace owns one instance per image/matrix/QueryClient context. */
class CalibrationMeasureIntent {
  private pending: { token: CalibrationMeasureToken; revision: number | null; release?: () => void } | null = null

  private acquire?: () => (() => void) | undefined
  constructor(acquire?: () => (() => void) | undefined) { this.acquire = acquire }

  request(entry: number, tool: SceneFamily = "distance"): CalibrationMeasureToken {
    if (this.pending?.token.entry === entry && this.pending.token.tool === tool) return this.pending.token
    this.cancel()
    const token = Object.freeze({ entry, tool })
    this.pending = { token, revision: null, release: this.acquire?.() }
    return token
  }

  awaitingScale(entry: number): CalibrationMeasureToken | null {
    return this.pending?.token.entry === entry && this.pending.revision === null ? this.pending.token : null
  }

  confirm(token: CalibrationMeasureToken, revision: number): boolean {
    if (this.pending?.token !== token || this.pending.revision !== null || !Number.isSafeInteger(revision) || revision < 0) return false
    this.pending.revision = revision
    return true
  }

  isConfirmed(token: CalibrationMeasureToken, revision: number): boolean {
    return this.pending?.token === token && this.pending.revision === revision
  }

  /** Consume synchronously before an effect creates anything; duplicate effects
   * and late acknowledgements cannot reclaim the same request. */
  consume(token: CalibrationMeasureToken, revision: number): boolean {
    if (!this.isConfirmed(token, revision)) return false
    this.cancel()
    return true
  }

  cancel() { const previous = this.pending; this.pending = null; previous?.release?.() }
}

export { CalibrationMeasureIntent }
export type { CalibrationMeasureToken }
