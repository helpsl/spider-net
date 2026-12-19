import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { runRenderCheck } from './editor/renderCheck'

// The map editor page's script (pages/map-editor/client.ts). Its stylesheets
// (styles/ and FlowGraph's editor's) are linked by the page, kept to its element.

// Diagnostics from the DevTools console: r20RenderCheck()
;(window as unknown as { r20RenderCheck: typeof runRenderCheck }).r20RenderCheck = runRenderCheck

createRoot(document.getElementById('map-editor')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
