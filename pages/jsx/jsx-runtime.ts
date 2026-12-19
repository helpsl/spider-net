/**
 * The site's own JSX runtime: TSX pages render straight to HTML text at
 * build time. TypeScript compiles `<div className="x">hi</div>` (with
 * "jsx": "react-jsx" and this module as the jsxImportSource) into
 * `jsx("div", { className: "x", children: "hi" })`; these functions turn
 * that into `<div class="x">hi</div>`.
 *
 * Nothing here runs in the browser. There's no state, no events and no
 * hydration: a component is a function from props to HTML.
 *
 * Elements are typed from the browser's own DOM types, so attributes use
 * the DOM property names React also uses (className, htmlFor, tabIndex,
 * playsInline) and are checked against each element: an <img> takes `alt`
 * and `loading`, a <video> takes `controls`, and a typo is a type error.
 */

/**
 * Marks Html objects. A registered symbol, rather than instanceof, so HTML
 * rendered by one bundled copy of this runtime is recognised by another.
 */
const HtmlMarker = Symbol.for('site.jsx.html');

/** HTML that's already safe to output as it is: rendered markup, never user text. */
export class Html {
  readonly text: string;
  readonly [HtmlMarker] = true;
  constructor(text: string) {
    this.text = text;
  }
  toString() {
    return this.text;
  }
}

function isHtml(value: unknown): value is Html {
  return typeof value === 'object' && value !== null && HtmlMarker in value;
}

/** Anything a component can return or take as children. */
export type Child = Html | string | number | boolean | null | undefined | Child[];

/** A function component: props in, HTML out. */
export type Component<Props> = (props: Props) => Html;

export type PropsWithChildren<Props = unknown> = Props & { children?: Child };

// ---------------------------------------------------------------------------
// Element and attribute types

/** A CSS property value: strings as written; numbers get "px" unless the property is unitless. */
type CssValue = string | number;

/** Inline styles: camelCase CSS properties from the DOM's CSSStyleDeclaration, plus custom properties. */
export type CSSProperties = {
  [Name in keyof CSSStyleDeclaration as CSSStyleDeclaration[Name] extends string ? Name : never]?: CssValue;
} & {
  /** Newer properties not yet in this TypeScript version's DOM types. */
  viewTransitionName?: string;
  [custom: `--${string}`]: CssValue;
};

/** Attribute values an element accepts as given: text, numbers and on/off flags. */
type AttributeValue = string | number | boolean | null | undefined;

/** Writable DOM properties of an element that map to plain attribute values. */
type ElementProperties<E> = {
  [Name in keyof E as
    Name extends 'style' | 'children' | 'innerHTML' | 'outerHTML' | 'innerText' | 'outerText' | 'textContent' | 'nodeValue' ? never
    : E[Name] extends string | number | boolean ? Name : never]?: E[Name] | null;
};

/** Attributes every element accepts. */
interface CommonAttributes {
  children?: Child;
  style?: CSSProperties;
  /** ARIA role (a DOM property only in newer TypeScript DOM types). */
  role?: string;
  [aria: `aria-${string}`]: AttributeValue;
  [data: `data-${string}`]: AttributeValue;
}

/** Autofill tokens: the DOM types' list, plus the HTML standard's that it lacks. */
type Autocomplete = AutoFill | 'nickname' | 'sex' | 'bday' | 'language' | 'photo' | 'url';

type HtmlElementProps<E> = Omit<ElementProperties<E>, 'autocomplete'>
  & ('autocomplete' extends keyof E ? { autocomplete?: Autocomplete | null } : unknown)
  & CommonAttributes;

/** Attributes that HTML has but the DOM doesn't reflect as a property. */
interface UnreflectedAttributes {
  meta: { charset?: string };
}

/**
 * SVG attributes. SVG's DOM properties are animated objects rather than
 * values, so these are listed by attribute name, as written in SVG.
 */
interface SvgAttributes extends CommonAttributes {
  xmlns?: string;
  viewBox?: string;
  width?: CssValue;
  height?: CssValue;
  d?: string;
  fill?: string;
  stroke?: string;
  className?: string;
  [other: string]: AttributeValue | Child | CSSProperties;
}

type IntrinsicHtmlElements = {
  [Tag in keyof HTMLElementTagNameMap]: HtmlElementProps<HTMLElementTagNameMap[Tag]>
    & (Tag extends keyof UnreflectedAttributes ? UnreflectedAttributes[Tag] : unknown)
};
type IntrinsicSvgElements = { [Tag in Exclude<keyof SVGElementTagNameMap, keyof HTMLElementTagNameMap>]: SvgAttributes };

// eslint-disable-next-line @typescript-eslint/no-namespace
export declare namespace JSX {
  /** What a JSX expression produces. */
  type Element = Html;
  interface IntrinsicElements extends IntrinsicHtmlElements, IntrinsicSvgElements { }
  interface ElementChildrenAttribute {
    children: unknown;
  }
}

// ---------------------------------------------------------------------------
// Rendering

const EscapedCharacters: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapes text for use in HTML content or a quoted attribute. */
export function EscapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => EscapedCharacters[c]);
}

/** Elements that never have content or a closing tag. */
const VoidElements = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/** DOM property names whose attribute is spelt differently (other than by case). */
const AttributeNames: Record<string, string> = { className: 'class', htmlFor: 'for', httpEquiv: 'http-equiv', acceptCharset: 'accept-charset' };

/** Properties whose numbers are plain numbers, not pixel lengths (as React treats them). */
const UnitlessProperties = new Set([
  'animationIterationCount', 'aspectRatio', 'borderImageOutset', 'borderImageSlice', 'borderImageWidth',
  'columnCount', 'columns', 'flex', 'flexGrow', 'flexShrink', 'fontWeight', 'gridArea', 'gridColumn',
  'gridColumnEnd', 'gridColumnStart', 'gridRow', 'gridRowEnd', 'gridRowStart', 'lineClamp', 'lineHeight',
  'opacity', 'order', 'orphans', 'scale', 'tabSize', 'widows', 'zIndex', 'zoom', 'fillOpacity',
  'floodOpacity', 'stopOpacity', 'strokeDasharray', 'strokeDashoffset', 'strokeMiterlimit',
  'strokeOpacity', 'strokeWidth',
]);

/** `viewTransitionName` → `view-transition-name`; `WebkitMask` → `-webkit-mask`; `--x` stays. */
function cssPropertyName(name: string) {
  if (name.startsWith('--'))
    return name;
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, '-$1-');
}

/** Turns a style object into CSS declarations, in the order written. */
export function CssText(style: CSSProperties) {
  return Object.entries(style)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([name, value]) => {
      const text = typeof value === 'number' && value !== 0 && !name.startsWith('--') && !UnitlessProperties.has(name)
        ? `${value}px`
        : String(value);
      return `${cssPropertyName(name)}:${text}`;
    })
    .join(';');
}

/** The attribute name for a prop: SVG keeps its case (viewBox); HTML attributes are lowercase. */
function attributeName(prop: string, isSvg: boolean) {
  if (prop in AttributeNames)
    return AttributeNames[prop];
  return isSvg || prop.includes('-') ? prop : prop.toLowerCase();
}

function renderAttributes(props: Record<string, unknown>, isSvg: boolean) {
  let html = '';
  for (const [prop, value] of Object.entries(props)) {
    if (prop === 'children' || prop === 'key' || value === undefined || value === null || value === false)
      continue;
    const name = attributeName(prop, isSvg);
    if (prop === 'style') {
      const css = CssText(value as CSSProperties);
      if (css)
        html += ` style="${EscapeHtml(css)}"`;
    } else if (value === true) {
      // aria-* and data-* attributes spell true out; others are on/off flags.
      html += name.startsWith('aria-') || name.startsWith('data-') ? ` ${name}="true"` : ` ${name}`;
    } else {
      html += ` ${name}="${EscapeHtml(String(value))}"`;
    }
  }
  return html;
}

/** Renders children: text is escaped, Html is kept, arrays are flattened, and null/booleans are skipped. */
export function RenderChildren(children: Child): string {
  if (children === null || children === undefined || typeof children === 'boolean')
    return '';
  if (isHtml(children))
    return children.text;
  if (Array.isArray(children))
    return children.map(RenderChildren).join('');
  return EscapeHtml(String(children));
}

/** SVG element names, which keep their attributes' case. */
const SvgElements = new Set(['svg', 'path', 'g', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'defs', 'use', 'symbol', 'title', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'text', 'tspan']);

/** Called by compiled JSX for every element and component. */
export function jsx(type: string | Component<Record<string, unknown>>, props: Record<string, unknown>): Html {
  if (typeof type === 'function')
    return type(props);
  const attributes = renderAttributes(props, SvgElements.has(type));
  if (VoidElements.has(type))
    return new Html(`<${type}${attributes}>`);
  return new Html(`<${type}${attributes}>${RenderChildren(props.children as Child)}</${type}>`);
}

/** Same as jsx; TypeScript calls this one when an element has several children. */
export const jsxs = jsx;

/** `<>...</>`: just the children. */
export function Fragment(props: { children?: Child }): Html {
  return new Html(RenderChildren(props.children));
}
