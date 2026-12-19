import { MAX_HISTORY } from './constants'

export interface HistoryEntry {
  vec: string                       // JSON of all vector/layer state
  rasters: Record<string, string>   // layer id -> PNG data URL (shared between entries)
}

function sameRasters(a: Record<string, string>, b: Record<string, string>) {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every(k => a[k] === b[k])
}

// Linear undo stack. The current state is always entries[index].
export class History {
  private entries: HistoryEntry[] = []
  private index = -1
  private max: number

  constructor(max = MAX_HISTORY) { this.max = max }

  get canUndo() { return this.index > 0 }
  get canRedo() { return this.index < this.entries.length - 1 }

  // Records a new state; returns false if it equals the current one. Compared
  // before truncating, so a no-op snapshot doesn't discard the redo stack.
  push(entry: HistoryEntry): boolean {
    const cur = this.entries[this.index]
    if (cur && cur.vec === entry.vec && sameRasters(cur.rasters, entry.rasters)) return false
    this.entries = this.entries.slice(0, this.index + 1)
    this.entries.push(entry)
    if (this.entries.length > this.max) this.entries.shift()
    else this.index++
    return true
  }

  undo(): HistoryEntry | null { return this.canUndo ? this.entries[--this.index] : null }
  redo(): HistoryEntry | null { return this.canRedo ? this.entries[++this.index] : null }

  reset() { this.entries = []; this.index = -1 }
}
