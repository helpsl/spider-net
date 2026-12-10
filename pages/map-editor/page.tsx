import { DEFAULT_H, DEFAULT_W, EDGE_TOOLS, FLOOR_COLORS, FLOOR_TOOLS, TILE_SIZE } from '../../src/map-editor/tools';
import './map-editor.scss';

export const title = "Map Editor - Lawrence's site";
export const description = 'A battle map editor for tabletop games: draw walls, doors, windows and lights, paint the floor in layers, and export the map for a virtual tabletop.';

const sectionStyle = { maxWidth: 800, margin: '0 auto' } as const;

export function Page() {
  return <>
    {/* The view-transition-name matches the project card's cover on the portfolio page (motion.scss). */}
    <article id="map-editor" className="map-editor" style={{ viewTransitionName: 'project-map-editor' }}>
      <div className="app">
        <div className="toolbar top-bar">
          <div className="tool-group">
            <button id="me-undo" disabled title="Ctrl+Z">Undo</button>
            <button id="me-redo" disabled title="Ctrl+Y">Redo</button>
          </div>
          <div className="tool-group size-group">
            <label>W <input id="me-width" type="number" value={String(DEFAULT_W)} min="1" max="100" /></label>
            <label>H <input id="me-height" type="number" value={String(DEFAULT_H)} min="1" max="100" /></label>
          </div>
          <div className="tool-group">
            <button id="me-save">Save</button>
            <button id="me-load">Load</button>
            <input id="me-load-file" type="file" accept=".json" hidden />
          </div>
          <div className="tool-group lighting-group">
            <button id="me-lighting" className="lighting-btn">Lighting: OFF</button>
            <label id="me-ambient-item" className="prop-item ambient-item" hidden>
              Ambient
              <input id="me-ambient" type="color" value="#000000" />
            </label>
          </div>
        </div>

        <div className="toolbar draw-bar">
          <div className="tool-group">
            {EDGE_TOOLS.map(({ type, label, swatch }) => (
              <button data-tool={type} className={type === 'wall' ? 'active' : undefined}
                style={{ '--swatch': swatch }}>{label}</button>
            ))}
          </div>
          <div className="tool-group floor-group">
            <button id="me-paint" className="floor-btn" style={{ '--swatch': FLOOR_COLORS.stone }} title="Paint Tool">
              Paint (Stone)
            </button>
            <div id="me-paint-menu" className="paint-menu" hidden>
              <div className="paint-color">
                <input id="me-paint-color" type="color" value={FLOOR_COLORS.stone} aria-label="Paint colour" />
                <span>Custom Color</span>
              </div>
              <hr />
              <button id="me-presets-toggle" className="presets-toggle">▶ Presets</button>
              <div id="me-presets" className="presets" hidden>
                {FLOOR_TOOLS.map(({ type, label }) => (
                  <button data-floor={type} className="floor-btn" style={{ '--swatch': FLOOR_COLORS[type] }} title={label}>{label}</button>
                ))}
              </div>
              <hr />
              <label id="me-radius-label" htmlFor="me-radius">Radius: 25</label>
              <input id="me-radius" type="range" min="5" max="100" value="25" />
              <label id="me-opacity-label" htmlFor="me-opacity">Opacity: 100%</label>
              <input id="me-opacity" type="range" min="0.05" max="1" step="0.05" value="1" />
              <label id="me-falloff-label" htmlFor="me-falloff">Falloff: 0%</label>
              <input id="me-falloff" type="range" min="0" max="1" step="0.05" value="0" />
            </div>
            <button id="me-fill" className="fill-btn" title="Flood Fill">Bucket</button>
            <button data-tool="eraser">Eraser</button>
          </div>
          <button id="me-export" className="export">Export uvtt</button>
        </div>

        <div id="me-light-props" className="toolbar props-bar" hidden>
          <span className="props-label">Light</span>
          <label className="prop-item">Range
            <input id="me-light-range" type="range" min="1" max="50" value="5" />
            <span id="me-light-range-value" className="val">5</span>
          </label>
          <label className="prop-item">Intensity
            <input id="me-light-intensity" type="range" min="0.1" max="2.0" step="0.1" value="1" />
            <span id="me-light-intensity-value" className="val">1.0</span>
          </label>
          <label className="prop-item color-prop">Color
            <input id="me-light-color" type="color" value="#ffffff" />
          </label>
          <label className="prop-item shadows-prop">
            <input id="me-light-shadows" type="checkbox" checked />
            Cast Shadows
          </label>
        </div>

        <div id="me-portal-props" className="toolbar props-bar" hidden>
          <span id="me-portal-label" className="props-label">Door</span>
          <label className="prop-item">Width
            <input id="me-portal-width" type="range" min="10" max="100" step="5" value="50" />
            <span id="me-portal-width-value" className="val">50px</span>
          </label>
        </div>

        <div id="me-canvas-wrap" className="canvas-wrap">
          <canvas id="me-canvas" width={DEFAULT_W * TILE_SIZE} height={DEFAULT_H * TILE_SIZE}
            aria-label="The map. Draw on it with the chosen tool." />
        </div>
      </div>

      <div id="me-layers" className="layers-panel">
        <div className="layers-head">
          <h3>Layers</h3>
          <div className="layers-add">
            <button data-add="layer" title="New Layer">+ L</button>
            <button data-add="group" title="New Group">+ G</button>
          </div>
        </div>
        <div className="layer-list" />
      </div>
    </article>

    <section style={sectionStyle}>
      <h1>Map Editor</h1>
      <p>
        A battle map editor for tabletop games. Draw the walls, set doors, windows and lights into
        them, paint the floor in layers, and preview how the lights fall. The finished map exports
        as a Universal VTT file, which virtual tabletops read with its walls, doors and lights in place.
      </p>

      <h2>Tools</h2>
      <ul>
        <li><b>Wall (Pen)</b>: click to place points, drag as you click to curve the wall. Click the first point to close it; right-click or <kbd>Esc</kbd> ends it. <kbd>Shift</kbd> keeps to 45° steps, <kbd>Alt</kbd> turns snapping off.</li>
        <li><b>Select</b>: drag points, handles, whole walls, doors and lights. Double-click a point to curve or straighten it, or a wall to cut it there. <kbd>Delete</kbd> removes the selected wall, point, door or window.</li>
        <li><b>Door</b> and <b>Window</b>: click on a wall to set one in; the wheel changes its width. Click a door or window to open or close it.</li>
        <li><b>Light</b>: click to place one, drag to move it; the wheel changes its range.</li>
        <li><b>Paint</b>, <b>Bucket</b> and <b>Eraser</b>: work on the chosen layer. The bucket stops at walls, doors and windows.</li>
        <li>Right-click removes the wall, door or light under the pointer. The middle button drags the map around.</li>
      </ul>

      <h2>Layers</h2>
      <p>
        Each layer has its own opacity and blend mode. Painting on a group paints its mask: the
        group&apos;s layers show only where the mask is painted.
      </p>

      <h2>Saving</h2>
      <p>
        Save and Load keep the whole map, layers included, as a file on your own device. Nothing is
        sent anywhere.
      </p>
    </section>
  </>;
}
