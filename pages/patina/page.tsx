import { Parts } from '../../src/patina/Parts';
import { Shown } from '../../src/patina/PartView';
import './patina.scss';

export const title = "Patina - Lawrence's site";
export const description = 'Smart materials as flow graphs: wear, grime and scratches worked out from a part’s own shape, baked in the browser.';

/** The size of a texel (metres, name). */
const Details: [string, string][] = [['0.0012', 'Draft'], ['0.0006', 'Normal'], ['0.0003', 'Fine']];

export function Page() {
  return <>
    <div id="patina-root" className="patina">
      <form className="patina-bar" autocomplete="off">
        <h1>Patina</h1>
        <label>Material <select id="patina-material" disabled><option>Loading…</option></select></label>
        <label id="patina-preset-label" hidden>Preset <select id="patina-preset"></select></label>
        <label>Part <select id="patina-part">{Object.entries(Parts).map(([kind, parts]) => <optgroup label={kind}>{Object.keys(parts).map((name) => <option>{name}</option>)}</optgroup>)}</select></label>
        <label>Detail <select id="patina-detail">{Details.map(([texel, name]) => <option value={texel} selected={name === 'Normal'}>{name}</option>)}</select></label>
        <span className="patina-buttons">
          <button id="patina-undo" type="button" disabled>Undo</button>
          <button id="patina-redo" type="button" disabled>Redo</button>
          <button id="patina-arrange" type="button" title="Lays the nodes out again">Arrange</button>
          <button id="canvas-fullscreen" type="button">Full screen</button>
        </span>
      </form>
      <div className="patina-graph">
        <div className="patina-bar patina-path">
          <nav id="patina-path" aria-label="The graph that is shown"></nav>
          <span className="patina-buttons">
            <button id="patina-open" type="button" title="Shows what is inside the sub-flow that is selected (or double-click it)">Open</button>
            <button id="patina-wrap" type="button" title="Puts the stages that are selected in a sub-flow of their own, to use again">Make sub-flow</button>
            <button id="patina-separate" type="button" title="Gives the sub-flow that is selected a copy of its own, so that a change to it changes no other">Separate copy</button>
          </span>
        </div>
        <div id="patina-flow" className="patina-flow"></div>
      </div>
      <div className="patina-side">
        <article className="patina-view" style={{ viewTransitionName: 'project-patina' }}>
          <canvas id="patina-canvas" tabIndex={0} aria-label="The part with the material baked on it, in 3D. Drag or use the arrow keys to turn it; scroll, pinch or use + and - to zoom." />
          <label>Show <select id="patina-shown">
            {Shown.filter((name) => name !== 'Value').map((name) => <option>{name}</option>)}
            <optgroup id="patina-values" label="Values"></optgroup>
          </select></label>
          <label className="patina-ruler"><input id="patina-ruler" type="checkbox" checked /> 100 mm ruler</label>
        </article>
        <p id="patina-status" className="text2" role="status">Loading…</p>
        <p id="patina-description"></p>
        <form id="patina-cut-form" className="patina-parameters" autocomplete="off" hidden>
          <label title="How far into the solid the front face is cut"><span>cut into it</span><output></output><input id="patina-cut" type="range" min="0" max="1" step="0.02" value="0" /></label>
        </form>
        <details id="patina-stock" hidden>
          <summary>Where it was cut from</summary>
          <p id="patina-stock-about" className="text2"></p>
          <form id="patina-stock-form" className="patina-parameters" autocomplete="off"></form>
        </details>
        <form id="patina-subflow" className="patina-subflow" autocomplete="off" hidden></form>
        <h2>Sub-flows</h2>
        <form className="patina-parameters" autocomplete="off">
          <label className="patina-wide"><span>add</span><select id="patina-add"><option value="">Choose…</option></select></label>
        </form>
        <div id="patina-settings" className="patina-settings"></div>
        <details id="patina-library">
          <summary>Your library</summary>
          <p className="text2">Sub-flows and whole materials of yours, for every material here. It stays in this browser; a file of it goes with Patina anywhere, as its &quot;library&quot;.</p>
          <ul id="patina-library-list" className="patina-library"></ul>
          <span className="patina-buttons">
            <button id="patina-library-keep" type="button" title="Offers this material as a node, to go over others">Put this material in</button>
            <button id="patina-library-save" type="button" disabled>Save as a file</button>
          </span>
          <form className="patina-parameters" autocomplete="off">
            <label className="patina-wide"><span>load a file</span><input id="patina-library-load" type="file" accept=".json,application/json" /></label>
          </form>
        </details>
        <details id="patina-images">
          <summary>Images</summary>
          <p className="text2">One of yours, laid on the front as a decal: a layer you can change like any other. It stays in this browser, and isn&apos;t in the JSON.</p>
          <form id="patina-images-form" className="patina-parameters" autocomplete="off"></form>
        </details>
        <details id="patina-conditions" hidden>
          <summary>Conditions</summary>
          <p className="text2">What the part is in. Everything that grows goes by these, but for what it is told itself.</p>
          <form id="patina-conditions-form" className="patina-parameters" autocomplete="off"></form>
        </details>
        <h2 id="patina-parameters-title">Parameters</h2>
        <form id="patina-parameters" className="patina-parameters" autocomplete="off"></form>
        <details id="patina-json">
          <summary>JSON</summary>
          <p className="text2">The material as Patina takes it. Change it here, or paste another.</p>
          <textarea id="patina-json-text" rows={14} spellcheck={false} aria-label="The material as JSON"></textarea>
          <button id="patina-json-apply" type="button">Apply</button>
        </details>
      </div>
    </div>

    <section className="patina-about">
      <p>
        Patina bakes a part&apos;s textures from its shape. A material isn&apos;t a picture but a set of
        stages: some draw a map of the part (scratches, water running down, how open it is to the sky),
        some work out a value from those (where the edges are worn, where grime gathers), and the layers
        paint the look from them, one over the other.
      </p>
      <h2>The graph</h2>
      <ul>
        <li>Each node is a stage, and the wires show what it reads. Its fields are its properties: numbers, or expressions over the names it reads.</li>
        <li>Drag a wire to another output, and its name takes the old one&apos;s place in the expressions. A wire to a node&apos;s last input (×) multiplies by it.</li>
        <li>Wire a layer&apos;s <em>look</em> to another&apos;s <em>below</em> to change the order they are painted in.</li>
        <li>Right-click for new stages. Delete removes what is selected, and Ctrl+Z takes a change back.</li>
        <li>Under Show, choose one of the values to see it on the part.</li>
      </ul>
      <h2>Sub-flows</h2>
      <ul>
        <li>A sub-flow is a graph of its own, with inputs and outputs, that others use as one node. Double-click one to open it; the names above the graph lead back.</li>
        <li>To make one, select stages (Shift adds another) and press Make sub-flow. What they read becomes its inputs, and what others read of them its outputs.</li>
        <li>A change to one changes every node that uses it. Separate copy gives a node its own. A built-in one that you change becomes this material&apos;s.</li>
        <li>A whole material is a node too, over what is under it, where its <em>where</em> says. Double-click it to see its own graph.</li>
        <li>Put sub-flows or materials in your library, and this browser offers them in all the others. Save it as a file to use them elsewhere.</li>
      </ul>
      <h2>Solids, films and growths</h2>
      <ul>
        <li>Stone, wood and laminates are solids: their pattern is worked out in 3D, in the order the stuff formed, and runs through edges, holes and breaks. Cut into the sliced block to see inside.</li>
        <li>Some finishes get their colour from a clear film a few hundred millionths of a millimetre thick, so it changes with the angle. Turn the part to see it.</li>
        <li>For a wall or a floor too large for a texture of its own, a material can be baked as a tile that repeats. Choose a room corner under Part: each side has a tile cut from the same solid.</li>
        <li>Mould, frost, limescale, moss, lichen and dust are sub-flows too. Add as many as you like over any of the materials. Each grows where the conditions let it, and where the mask wired to its <em>where</em> does: what looks up, corners, where water runs.</li>
      </ul>
      <p>
        Everything runs on your own graphics card, in WebGL 2, from one stage to the next; the textures are
        read back once, at the end. The same materials bake to the same textures outside the browser.
      </p>
    </section>
  </>;
}
