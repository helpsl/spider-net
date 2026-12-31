import { Examples } from '../../src/csggraph/Examples';
import './csggraph.scss';

export const title = "CsgGraph - Lawrence's site";
export const description = 'Solid parts as flow graphs: boxes, outlines, cuts, fillets and patterns wired together, made into exact solids in the browser.';

/** How finely a part is meshed: millimetres off the surface and radians between vertices, by its name. */
const Details: [string, string][] = [['0.3 0.5', 'Draft'], ['0.05 0.25', 'Normal'], ['0.01 0.1', 'Fine']];

export function Page() {
  return <>
    <div id="csg-root" className="csg">
      <form className="csg-bar" autocomplete="off">
        <h1>CsgGraph</h1>
        <label>Part <select id="csg-example">{Object.keys(Examples).map((name) => <option>{name}</option>)}</select></label>
        <label>Detail <select id="csg-detail">{Details.map(([value, name]) => <option value={value} selected={name === 'Normal'}>{name}</option>)}</select></label>
        <span className="csg-buttons">
          <button id="csg-undo" type="button" disabled>Undo</button>
          <button id="csg-redo" type="button" disabled>Redo</button>
          <button id="csg-arrange" type="button" title="Lays the nodes out again">Arrange</button>
          <button id="canvas-fullscreen" type="button">Full screen</button>
        </span>
      </form>
      <div id="csg-flow" className="csg-flow"></div>
      <div className="csg-side">
        <article className="csg-view" style={{ viewTransitionName: 'project-csggraph' }}>
          <canvas id="csg-canvas" tabIndex={0} aria-label="The part in 3D. Drag or use the arrow keys to turn it; scroll, pinch or use + and - to zoom." />
          <span className="csg-shown">
            <label><input id="csg-only" type="checkbox" /> Selected shape only</label>
            <label><input id="csg-tags" type="checkbox" checked /> Colour by tag</label>
          </span>
          <button id="csg-frame" type="button" title="The whole part in view">Fit</button>
        </article>
        <p className="csg-working"><span id="csg-status" className="text2" role="status">Loading…</span> <button id="csg-stop" type="button" hidden>Stop</button></p>
        <ul id="csg-tag-list" className="csg-tag-list" aria-label="The colours of the faces' tags"></ul>
        <section id="csg-node" className="csg-node" hidden></section>
        <h2>Parameters</h2>
        <form id="csg-parameters" className="csg-parameters" autocomplete="off"></form>
        <form id="csg-add" className="csg-add" autocomplete="off">
          <input id="csg-add-name" placeholder="name" aria-label="A new parameter's name" spellcheck={false} />
          <button type="submit">Add a parameter</button>
        </form>
        <details id="csg-json">
          <summary>JSON</summary>
          <p className="text2">The graph, with its parameters and formulas. Change it here, or paste another.</p>
          <textarea id="csg-json-text" rows={14} spellcheck={false} aria-label="The graph as JSON"></textarea>
          <button id="csg-json-apply" type="button">Apply</button>
        </details>
      </div>
    </div>

    <section className="csg-about">
      <p>
        CsgGraph makes solid parts from a graph of operations: simple shapes and outlines, joined, cut, rounded and
        repeated. The result is an exact solid, with real cylinders and arcs, and it is only made into triangles at the end.
      </p>
      <h2>The graph</h2>
      <ul>
        <li>Each node is an operation, and the wires carry shapes from left to right, to the finished part.</li>
        <li>A node that takes several shapes always has a free pin for one more. A Cut takes its <em>tools</em> out of its <em>objects</em>.</li>
        <li>Fields take numbers, in millimetres and degrees, or formulas over the parameters, such as <code>=bore / 2 + 8</code>. They can use <code>+ - * / % ^</code>, <code>min</code>, <code>max</code>, <code>abs</code>, <code>floor</code>, <code>ceil</code>, <code>round</code>, <code>sqrt</code>, <code>sin</code>, <code>cos</code>, <code>tan</code> and <code>atan2</code>, with angles in degrees.</li>
        <li>Click a node&apos;s title to place it, change its outline or name its faces, at the side. Tick <em>Selected shape only</em> to see what it makes.</li>
        <li>The graph is always a tree. Wire a shape to a second node and it moves to the library, with an Instance for each use, which can be placed on its own.</li>
        <li>Right-click for new nodes. Delete removes what is selected, and Ctrl+Z takes a change back.</li>
      </ul>
      <h2>Tags</h2>
      <ul>
        <li>Faces have names, called tags, which stay with them through cuts and joins. Later operations use them: a Fillet can round the edges between two tags.</li>
        <li>The view gives each tag a colour of its own.</li>
      </ul>
      <p>
        The nodes come from the library&apos;s own description of its operations. Everything runs in your browser, as
        WebAssembly, on <a href="https://dev.opencascade.org">Open CASCADE Technology</a>, which is under the LGPL 2.1
        (<a id="csg-licences" href="#">licences</a>). The first visit downloads 6 MB.
        CsgGraph is <a href="https://github.com/helpsl/CsgGraph">on GitHub</a>.
      </p>
    </section>
  </>;
}
