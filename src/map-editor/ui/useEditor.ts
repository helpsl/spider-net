import { useState, useSyncExternalStore } from 'react'
import { Editor, type EditorSnapshot } from '../editor/Editor'

// One Editor per mounted app, plus a re-render whenever its UI state changes.
export function useEditor(): [Editor, EditorSnapshot] {
  const [editor] = useState(() => new Editor())
  const snap = useSyncExternalStore(editor.subscribe, editor.getSnapshot)
  return [editor, snap]
}
