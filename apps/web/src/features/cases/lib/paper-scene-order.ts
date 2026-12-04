import type paper from "paper/dist/paper-core"

/** Restores the normal stack before temporarily grouping the focused objects above it. */
class PaperSceneOrder {
  readonly foreground: paper.Group
  private readonly roots: readonly paper.Item[]
  private raised: { item: paper.Item; parent: paper.Item; index: number }[] = []

  constructor(scope: paper.PaperScope, roots: readonly paper.Item[]) {
    this.roots = roots
    this.foreground = new scope.Group({ name: "selected-tools" })
  }

  restore() {
    const raised = this.raised
    this.raised = []
    for (const { item, parent, index } of raised.sort((a, b) => a.index - b.index)) {
      if (item.parent !== this.foreground) continue
      if (!parent.isInserted()) { item.remove(); continue }
      this.reparent(item, parent, index)
    }
  }

  update(items: readonly paper.Item[]) {
    const visible = [...new Set(items)].filter(item => {
      const home = this.raised.find(entry => entry.item === item)?.parent
      return item.isInserted() && this.isVisible(item) && (!home || home.isInserted() && this.isVisible(home))
    })
    const selected = visible.filter(item => !visible.some(other => other !== item && item.isDescendant(other)))
    // Local gesture frames change paths, not the stack. Keep their parents and matrices untouched.
    if (selected.length === this.raised.length && selected.every(item => this.raised.some(entry => entry.item === item && item.parent === this.foreground))) {
      if (selected.length) return
    }
    this.restore()
    for (const root of this.roots) if (root.isInserted()) root.bringToFront()
    this.foreground.bringToFront()
    // Controls retain their order within the selected object's graphics.
    selected.sort((a, b) => a.isAbove(b) ? 1 : a.isBelow(b) ? -1 : 0)
    this.raised = selected.map(item => ({ item, parent: item.parent!, index: item.index }))
    for (const item of selected) this.reparent(item, this.foreground)
  }

  private isVisible(item: paper.Item) {
    for (let current: paper.Item | null = item; current; current = current.parent) if (!current.visible) return false
    return true
  }

  private reparent(item: paper.Item, parent: paper.Item, index = parent.children.length) {
    const matrix = parent.globalMatrix.inverted().append(item.globalMatrix)
    parent.insertChild(index, item)
    if (!item.matrix.equals(matrix)) item.matrix.set(matrix)
  }
}

export { PaperSceneOrder }
