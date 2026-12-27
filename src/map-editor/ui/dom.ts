// A small keyed DOM patcher for the map editor's toolbars and panels: a view
// is a function from state to a tree of h() nodes, and patch() brings the page
// in line with it, reusing elements where it can. A field being typed in keeps
// its element (so its focus, caret and open list), and parts that come and go
// are inserted and removed in their place.

export type Child = VNode | string | number | null | undefined | false | Child[]
type Handler = (e: never) => void
export interface Props {
  key?: string | number
  class?: string
  style?: Record<string, string | number | undefined>
  ref?: (el: HTMLElement) => void
  value?: string | number
  checked?: boolean
  [attrOrEvent: string]: unknown
}

export interface ElementNode { kind: 'el'; tag: string; props: Props; children: Child[]; key?: string | number }
// An element made and kept up to date by something else (FlowGraph's editor).
export interface HostedNode {
  kind: 'host'; key: string
  create(): Element; update(el: Element): void; destroy(el: Element): void
}
export interface TextNode { kind: 'text'; text: string }
export type VNode = ElementNode | HostedNode
type Node0 = VNode | TextNode
// A node in its place: its slot is where it stands among its siblings (an
// absent child keeps its slot), or its key within a list.
interface Placed { node: Node0; slot: string }

const SVG = 'http://www.w3.org/2000/svg'

export function h(tag: string, props: Props | null, ...children: Child[]): ElementNode {
  const p = props ?? {}
  return { kind: 'el', tag, props: p, children, key: p.key }
}

export function hosted(key: string, create: () => Element, update: (el: Element) => void, destroy: (el: Element) => void): HostedNode {
  return { kind: 'host', key, create, update, destroy }
}

function flatten(children: Child[], prefix = '', out: Placed[] = []): Placed[] {
  children.forEach((c, i) => {
    if (c === null || c === undefined || c === false) return
    const slot = c && typeof c === 'object' && !Array.isArray(c) && c.key !== undefined ? `${prefix}#${c.key}` : `${prefix}${i}`
    if (Array.isArray(c)) flatten(c, `${slot}.`, out)
    else if (typeof c === 'string' || typeof c === 'number') out.push({ node: { kind: 'text', text: String(c) }, slot })
    else out.push({ node: c, slot })
  })
  return out
}

interface Mounted { node: Node0; slot: string; dom: Node }
const mountedChildren = new WeakMap<Node, Mounted[]>()
const handlers = new WeakMap<Element, Record<string, Handler | undefined>>()

/** Makes parent's children match `children` (what patch rendered there before is reused). */
export function patch(parent: Element, children: Child) {
  const next = flatten([children])
  const old = new Map((mountedChildren.get(parent) ?? []).map(m => [m.slot, m]))
  const result: Mounted[] = []
  const added: [HostedNode, Element][] = []
  for (const { node, slot } of next) {
    // The same element as before: the same slot, and the same kind of element.
    const m = old.get(slot)
    if (m && same(m.node, node)) { old.delete(slot); update(m, node); result.push({ node, slot, dom: m.dom }) }
    else { const dom = create(node, parent); result.push({ node, slot, dom }); if (node.kind === 'host') added.push([node, dom as Element]) }
  }
  for (const o of old.values()) remove(o)
  // In order, moving only what isn't in its place.
  let prev: Node | null = null
  for (const r of result) {
    const at: ChildNode | null = prev ? prev.nextSibling : parent.firstChild
    if (at !== r.dom) parent.insertBefore(r.dom, at)
    prev = r.dom
  }
  mountedChildren.set(parent, result)
  // A hosted element lays itself out from where it is (FlowGraph's wires).
  for (const [node, el] of added) node.update(el)
}

function same(a: Node0, b: Node0) {
  if (a.kind !== b.kind) return false
  if (a.kind === 'el' && b.kind === 'el') return a.tag === b.tag
  return true
}

function create(n: Node0, parent: Element): Node {
  if (n.kind === 'text') return document.createTextNode(n.text)
  if (n.kind === 'host') return n.create()   // brought up to date once it's in the page (patch)
  const svg = n.tag === 'svg' || parent.namespaceURI === SVG
  const el = svg ? document.createElementNS(SVG, n.tag) : document.createElement(n.tag)
  setProps(el, {}, n.props)
  patch(el, n.children)
  setValue(el, n.props)
  n.props.ref?.(el as HTMLElement)
  return el
}

function update(m: Mounted, n: Node0) {
  const o = m.node
  if (n.kind === 'text') { if (m.dom.textContent !== n.text) m.dom.textContent = n.text; return }
  if (n.kind === 'host') { n.update(m.dom as Element); return }
  const el = m.dom as Element
  setProps(el, (o as ElementNode).props, n.props)
  patch(el, n.children)
  setValue(el, n.props)
}

function remove(m: Mounted) {
  if (m.node.kind === 'host') m.node.destroy(m.dom as Element)
  ;(m.dom as ChildNode).remove()
}

// Event props, as their DOM event names: onClick → click, onPointerDown → pointerdown.
const eventName = (prop: string) => prop === 'onDoubleClick' ? 'dblclick' : prop.slice(2).toLowerCase()
const isEvent = (prop: string) => /^on[A-Z]/.test(prop)
// Style numbers in px, except where CSS takes a plain number.
const UNITLESS = new Set(['flex', 'flexGrow', 'flexShrink', 'zIndex', 'opacity', 'fontWeight', 'lineHeight', 'order'])

function setProps(el: Element, prev: Props, next: Props) {
  for (const name of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    if (name === 'key' || name === 'ref' || name === 'checked') continue
    if (name === 'value' && isField(el)) continue   // a field's value is its state: setValue
    const a = prev[name], b = next[name]
    if (isEvent(name)) {
      let hs = handlers.get(el)
      if (!hs) handlers.set(el, hs = {})
      const ev = eventName(name)
      if (!(ev in hs)) el.addEventListener(ev, e => (hs![ev] as ((e: Event) => void) | undefined)?.(e))
      hs[ev] = b as Handler | undefined
    } else if (name === 'style') {
      setStyle(el as HTMLElement, (a ?? {}) as Props['style'] & object, (b ?? {}) as Props['style'] & object)
    } else if (a !== b) {
      const attr = name === 'class' ? 'class' : name
      if (b === undefined || b === null || b === false) el.removeAttribute(attr)
      else el.setAttribute(attr, b === true ? '' : String(b))
    }
  }
}

function setStyle(el: HTMLElement, prev: Record<string, unknown>, next: Record<string, unknown>) {
  for (const name of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    const v = next[name]
    if (prev[name] === v) continue
    const css = v === undefined || v === null ? '' : typeof v === 'number' && !UNITLESS.has(name) ? `${v}px` : String(v)
    if (name.startsWith('--')) { if (css) el.style.setProperty(name, css); else el.style.removeProperty(name) }
    else (el.style as unknown as Record<string, string>)[name] = css
  }
}

const isField = (el: Element): el is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
  el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement

// value and checked are the field's state, not its attributes: set when they
// differ from what the field shows (a select's after its options). A number
// field keeps what's typed while it means the same number ("1." for 1).
function setValue(el: Element, p: Props) {
  if ('checked' in p && el instanceof HTMLInputElement && el.checked !== !!p.checked) el.checked = !!p.checked
  if (!('value' in p) || p.value === undefined) return
  if (!isField(el)) return
  const v = p.value
  if (el instanceof HTMLInputElement && el.type === 'number' && typeof v === 'number') {
    if ((v === 0 && el.value === '') || Number(el.value) !== v) el.value = String(v)
  } else if (el.value !== String(v)) el.value = String(v)
}
