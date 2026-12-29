import { PresetGroups, PresetList, RangeText, RangeValue, Sections, type ControlItem } from '../../src/verdant-viewer/Controls';
import { AlbedoText, ApplyPreset, PresetParams } from '../../src/verdant-viewer/Preset';
import { scene, state } from '../../src/verdant-viewer/Scene';
import { ThumbOf } from '../../src/verdant-viewer/Sliders';
import './verdant.scss';

export const title = "Verdant - Lawrence's site";
export const description = 'A botanical plant generator: over a hundred species grown by one model, under any gravity, leaning to the light and climbing supports.';

/** The shown values by key, for the controls' own keys. */
const values = state as unknown as Record<string, unknown>;

/** The gravities offered as buttons (m/s², name). */
const Gravities: [string, string][] = [['9.81', '1g'], ['3.72', 'Mars'], ['1.62', 'Moon'], ['0', '0g']];

/**
 * One control as the HTML the browser already knows how to work: a slider,
 * a drop-down, a checkbox, colour wells or a text box, showing the starting
 * plant's value. data-item ("section.item") is how the page's script finds
 * its entry in Controls.ts to carry changes to the viewer.
 */
function Control({ it, at }: { it: ControlItem, at: string }) {
  if (it.type === 'head')
    return <>
      <h3>{it.lbl}</h3>
      {it.note && <p className="ctrl-note">{it.note}</p>}
    </>;
  if (it.type === 'range') {
    const v = RangeValue(it, state);
    return <label className="ctrl" data-item={at}>
      <span className="ctrl-head">
        <span>{it.lbl}</span>
        <output>{RangeText(it, v)}</output>
        {it.playBtn && <button id="play-age" type="button">Play</button>}
      </span>
      <input type="range" name={it.k} min={String(ThumbOf(it, it.min))} max={String(it.maxFn ? it.maxFn() : ThumbOf(it, it.max))}
        step={String(it.log ? 1 : it.step)} value={v == null ? undefined : String(ThumbOf(it, v))} />
    </label>;
  }
  if (it.type === 'select') {
    return <label className="ctrl" data-item={at}>
      <span className="ctrl-head"><span>{it.lbl}</span></span>
      <select name={it.k}>
        {it.opts.map(([value, text]) => <option value={String(value)} selected={(it.get ? it.get() : String(values[it.k])) === String(value)}>{text}</option>)}
      </select>
    </label>;
  }
  if (it.type === 'colors') {
    return <div className="ctrl" data-item={at}>
      <span className="ctrl-head">
        <span>{it.lbl}</span>
        <span className="ctrl-wells">
          {[it.k0, it.k1].map((k) => k && <input type="color" name={k} aria-label={it.lbl} value={(values[k] as string | null) || '#808080'} />)}
        </span>
      </span>
      <span className="ctrl-albedo">{[it.k0, it.k1].map((k) => k && <output data-for={k}>{AlbedoText(k, values[k] as string | null)}</output>)}</span>
    </div>;
  }
  if (it.type === 'check') {
    return <label className="ctrl ctrl-check" data-item={at}>
      <span>{it.lbl}</span>
      <input type="checkbox" name={it.k} checked={!!values[it.k]} />
    </label>;
  }
  const text = it.k ? JSON.stringify((PresetParams().orders || []).slice(1), null, 0) : JSON.stringify(PresetParams(), null, 1);
  return <div className="ctrl" data-item={at}>
    <label className="ctrl-head text2" htmlFor={`json-${at}`}>{it.lbl}</label>
    <textarea id={`json-${at}`} rows={it.rows || 6} spellcheck={false}>{text}</textarea>
    <span className="ctrl-row">
      <button type="button">Apply</button>
      <span className="json-msg" role="status"></span>
    </span>
  </div>;
}

export function Page() {
  ApplyPreset(scene.activePreset);   // (the plant the page opens on: its values are the controls' starting ones)
  return <div id="verdant-root" className="verdant">
      <article id="verdant-frame" className="verdant-frame" style={{ viewTransitionName: 'project-verdant' }}>
        <canvas id="verdant-canvas" tabIndex={0}
          aria-label="The plant, in 3D. Drag to turn it; scroll or pinch to zoom; drag with two fingers, the right button or Shift to move." />
        <p id="error-banner" role="alert" hidden></p>
        <p id="toast" role="status"></p>
        <div id="perf-panel" role="dialog" aria-label="Performance report">
          <p className="ctrl-row">
            <strong>Performance report</strong>
            <button id="perf-copy" type="button">Copy</button>
            <button id="perf-close" type="button" aria-label="Close">✕</button>
          </p>
          <textarea id="perf-text" readOnly spellcheck={false}></textarea>
        </div>
      </article>
    <div className="verdant-hud">
      <p className="verdant-bar">
        <button id="canvas-fullscreen" type="button">Full screen</button>
        <button id="copy-json" type="button" title="The plant's parameters: what differs from the defaults">Copy JSON</button>
        <button id="export-glb" type="button" title="The plant as shown, as triangles: a glTF binary">Export .glb</button>
        <button id="perf-report" type="button" title="Measures this plant's drawing at three views and shows a report to copy">Performance report</button>
      </p>
      <p className="verdant-stats text2">
        <span><span className="dot" id="grav-dot"></span> <span id="grav-label">Gravity (9.81 m/s² — 1.00g)</span></span>
        <span>Triangles <strong id="st-tris">0</strong></span>
        <span title="Triangles drawn this frame, with leaves and needles at their level of detail">Drawn <strong id="st-drawn">0</strong></span>
        <span>Branches <strong id="st-br">0</strong></span>
        <span>Leaves <strong id="st-lf">0</strong></span>
        <span>Vigor <strong id="st-vg">1</strong></span>
        <span>Built in <strong id="st-ms">0.0ms</strong></span>
        <span title="Frames a second">FPS <strong id="st-fps">–</strong></span>
        <span className="verdant-gpu" title="The graphics card's time to draw the leaves alone, the wood alone and a whole frame, measured once the plant is shown. Click to measure again">GPU <strong id="st-gpu">–</strong></span>
      </p>
    </div>

    {/* The controls lie over the plant, so a change shows as it is made; closed, only their title is left. */}
    <form id="verdant-controls" className="verdant-controls" autocomplete="off">
     <details id="verdant-panel" className="verdant-panel" open>
      <summary><h1>Verdant</h1><span className="text2">Controls</span></summary>
      <p className="verdant-intro text2">
        Plants grown by one botanical model: every species here is only a set of parameters.
        The generator is <a href="https://github.com/helpsl/Verdant">on GitHub</a>.
      </p>

      <details className="verdant-section" open>
        <summary>Plants</summary>
        <input type="search" id="preset-filter" placeholder={`Find among ${PresetList.length} plants`} aria-label="Find a plant" />
        {PresetGroups.map(([group, list]) =>
          <details className="preset-group" open={list.some(([id]) => id === scene.activePreset)}>
            <summary>{group} <span className="text2">{list.length}</span></summary>
            <div className="preset-grid">
              {list.map(([id, name]) => <button type="button" data-preset={id} aria-pressed={String(id === scene.activePreset)}>{name}</button>)}
            </div>
          </details>)}
        <label className="ctrl">
          <span className="ctrl-head">
            <span>Seed</span>
            <output id="v-seed">{state.seed}</output>
            <button id="reseed" type="button">Random</button>
          </span>
          <input type="range" id="i-seed" name="seed" min="1" max="99999" step="1" value={String(state.seed)} />
        </label>
      </details>

      {Sections.map((sec, s) => {
        // (the gravity buttons go under the section's first sub-heading, Gravity)
        const firstHead = sec.gravButtons ? sec.items.findIndex((it) => it.type === 'head') : -1;
        return <details className="verdant-section">
          <summary>{sec.title}</summary>
          {sec.items.map((it, i) => <>
            <Control it={it} at={`${s}.${i}`} />
            {i === firstHead && <div className="grav-buttons">
              {Gravities.map(([g, name]) => <button type="button" data-g={g} aria-pressed={String(Math.abs(state.gravity - +g) < 0.08)}>{name}</button>)}
            </div>}
          </>)}
        </details>;
      })}
     </details>
    </form>
  </div>;
}
