type HistoryDirection = "undo" | "redo"
type HistoryChannel = "camera" | "clinical" | "display"
type HistoryEntry = Readonly<{ channel: HistoryChannel; before: unknown; after: unknown }>

function historyValue(value: unknown): string {
  const ordered = (input: unknown): unknown => Array.isArray(input) ? input.map(ordered)
    : input && typeof input === "object" ? Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => [key, ordered(v)])) : input
  return JSON.stringify(ordered(value))
}

class ViewerHistory {
  private entries: HistoryEntry[] = []
  private cursor = 0
  private generation = 0
  private current = new Map<HistoryChannel, unknown>()
  private listeners = new Set<() => void>()
  busy = false

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private publish() { this.listeners.forEach(listener => listener()) }
  peek(direction: HistoryDirection) { return this.entries[direction === "undo" ? this.cursor - 1 : this.cursor] ?? null }
  snapshot(channel: HistoryChannel) { return this.current.get(channel) }

  record(channel: HistoryChannel, value: unknown) {
    if (this.busy) return
    const next = structuredClone(value), before = this.current.get(channel)
    if (before === undefined) { this.current.set(channel, next); return }
    if (historyValue(before) === historyValue(next)) return
    this.entries.splice(this.cursor)
    this.entries.push(Object.freeze({ channel, before, after: next }))
    this.cursor++
    this.current.set(channel, next)
    this.publish()
  }

  async step(direction: HistoryDirection, apply: (entry: HistoryEntry, value: unknown) => Promise<boolean> | boolean) {
    const entry = this.peek(direction)
    if (!entry || this.busy) return false
    const expected = direction === "undo" ? entry.after : entry.before
    if (historyValue(this.current.get(entry.channel)) !== historyValue(expected)) { this.clear(); return false }
    const generation = this.generation, target = direction === "undo" ? entry.before : entry.after
    this.busy = true; this.publish()
    try {
      if (!await apply(entry, structuredClone(target)) || generation !== this.generation) return false
      this.cursor += direction === "undo" ? -1 : 1
      this.current.set(entry.channel, structuredClone(target))
      return true
    } finally {
      if (generation === this.generation) { this.busy = false; this.publish() }
    }
  }

  clear() {
    this.generation++; this.entries = []; this.cursor = 0; this.current.clear(); this.busy = false
    this.publish()
  }
}

export { ViewerHistory, historyValue }
export type { HistoryDirection, HistoryChannel, HistoryEntry }
