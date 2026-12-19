import './map-editor.scss';

export const title = "Map Editor - Lawrence's site";
export const description = 'A battle map editor for Roll20: draw rooms, walls, doors, windows and lights, paint the floor in layers, script the level with flows, and export it with a Mod that runs them.';

const sectionStyle = { maxWidth: 800, margin: '0 auto' } as const;

/** The Roll20 Mod, built with the site from src/map-editor/runtime/roll20.ts (scripts/build.ts). */
const modUrl = `${SITE_BASE_PATH}map-editor/LevelRuntime.js`;

export function Page() {
  return <>
    {/* The editor (src/map-editor, a React app) is mounted here by the page's script.
        The view-transition-name matches the project card's cover on the portfolio page (motion.scss). */}
    <article id="map-editor" className="map-editor" style={{ viewTransitionName: 'project-map-editor' }}>
      <noscript><p style={{ padding: '1em' }}>The map editor needs JavaScript.</p></noscript>
    </article>

    <section style={sectionStyle}>
      <h1>Map Editor</h1>
      <p>
        A battle map editor for Roll20. Draw the rooms and walls, set doors, windows and lights
        into them, paint the floor in layers, and preview how the lights fall. The map exports as
        a Universal VTT file, which Roll20 reads with its walls, doors and lights in place. A
        level&apos;s flows (what happens when a token steps into a zone, a door opens or the GM
        gives a command) export beside it, and a Mod script runs them in the game.
      </p>

      <h2>Tools</h2>
      <ul>
        <li><b>Wall (Pen)</b>: click to place points, drag as you click to curve the wall. Click the first point to close it; right-click or <kbd>Esc</kbd> ends it. <kbd>Shift</kbd> keeps to 45° steps, <kbd>Alt</kbd> turns snapping off. A wall can be solid, one-way or transparent, as Roll20&apos;s barriers are.</li>
        <li><b>Room</b>: draw a room as a rectangle or a polygon (double-click ends a polygon): its walls, and its floor if you choose, come with it. <b>Shape</b> fills or erases a rectangle, ellipse or polygon of floor.</li>
        <li><b>Select</b>: drag points, handles, whole walls, doors and lights. Double-click a point to curve or straighten it, or a wall to cut it there. <kbd>Delete</kbd> removes what is selected.</li>
        <li><b>Door</b> and <b>Window</b>: click on a wall to set one in, and drag it along the wall. A door or window can start open or locked, and has its own colour; a door can be secret, and a window&apos;s curtains drawn.</li>
        <li><b>Light</b>: click to place one, drag to move it; right-click removes it. Its bar sets its bright and dim ranges, colour and cone, and whether it starts on.</li>
        <li><b>Zone</b> and <b>Marker</b>: the areas and points a level&apos;s flows refer to. A zone can be stairs to another map.</li>
        <li><b>Stamp</b>: furniture and props; right-click removes one. <b>Paint</b>, <b>Bucket</b> and <b>Eraser</b> work on the chosen layer; the bucket stops at walls, doors and windows.</li>
        <li>The wheel scrolls the map, and with <kbd>Ctrl</kbd> (or <kbd>⌘</kbd>) zooms. Over a light it changes the light&apos;s range, over a door or window its width. The middle button, or <kbd>Space</kbd> and drag, moves the map.</li>
      </ul>

      <h2>Flows</h2>
      <p>
        The Flow view (or Split, beside the map) scripts the level as a graph of nodes: events (a
        token enters or leaves a zone, a door opens, the level starts, a command), logic (branches,
        gates, delays, chances, variables), and actions (teleport tokens to a marker or another
        map, open, close or lock a door, turn a light on or off, set the daylight, say something,
        play a sound). Play tries the flow in the editor with a test token, running the same
        interpreter the Mod does.
      </p>

      <h2>Using it in Roll20</h2>
      <p>
        The flows need the Mod below, which runs in the game (Mods need a Pro or Elite
        subscription for the game&apos;s creator). The map works without it.
      </p>
      <p><a href={modUrl} download="LevelRuntime.js"><b>Download the Roll20 Mod (LevelRuntime.js)</b></a></p>
      <ol>
        <li>Once per game: in the game&apos;s <b>Settings</b>, <b>Mod (API) Scripts</b>, add a new script, paste in LevelRuntime.js and save it.</li>
        <li>Export the map from here with <b>Export uvtt</b> (map.dd2vtt) and <b>Export flow</b> (map.flow.txt).</li>
        <li>Upload map.dd2vtt to the page as usual: the map image, walls, doors and lights.</li>
        <li>Paste the contents of map.flow.txt into the map image&apos;s <b>GM Notes</b>.</li>
        <li>Select the map image and type <code>!flow load</code> in the chat. This also sets the wall, door, window and light properties a Universal VTT file can&apos;t carry (one-way and transparent walls, locked and secret doors, curtains, bright and dim light) and the page&apos;s settings.</li>
      </ol>
      <p>
        One-way and transparent walls need a game on Roll20&apos;s Jumpgate engine, whose walls have
        barrier types; in an older game they stay solid walls.
      </p>
      <p>
        <code>!flow status</code>, <code>!flow reset</code>, <code>!flow unload</code> and <code>!flow help</code> are for the GM;
        {' '}<code>!flow run &lt;name&gt;</code> fires a flow&apos;s command, and works from players&apos; macros.
      </p>

      <h2>Saving</h2>
      <p>
        Your work is kept in this browser as you go. Save and Load keep the whole map, layers and
        flows included, as a file on your own device. Nothing is sent anywhere.
      </p>
    </section>
  </>;
}
