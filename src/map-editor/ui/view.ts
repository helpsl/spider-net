import type { Editor, EditorSnapshot } from '../editor/Editor'

export type ViewMode = 'map' | 'split' | 'flow'

// The UI's own state: what the editor doesn't keep (open menus, a field's
// text before it's applied).
export interface LocalUi {
  viewMode: ViewMode
  pageMenu: boolean
  paintMenu: boolean
  presets: boolean
  wInput: string
  hInput: string
  grid: { w: number; h: number } | null   // the size the W and H fields last followed
  command: string                         // the preview's !flow run text
}

export const initialUi = (): LocalUi => ({
  viewMode: 'map', pageMenu: false, paintMenu: false, presets: false, wInput: '', hInput: '', grid: null, command: '',
})

// What every part of the UI renders from: the editor, its snapshot, the UI's
// own state, and a way to show a change to that state.
export interface View {
  ed: Editor
  snap: EditorSnapshot
  ui: LocalUi
  set(patch: Partial<LocalUi>): void
}

// The DOM event's target, as the field it is.
export const field = (e: Event) => e.target as HTMLInputElement
export const select = (e: Event) => e.target as HTMLSelectElement
