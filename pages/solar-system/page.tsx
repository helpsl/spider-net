export const title = "Solar system explorer - Lawrence's site";
export const description = 'Planets, orbits and a cockpit HUD, all in one multipass fragment shader.';

const sectionStyle = { maxWidth: 800, margin: '0 auto' } as const;

export function Page() {
  return <>
    <article id="shader-frame" style={{
      position: 'relative',
      aspectRatio: '16 / 9',
      width: '100%',
      // As wide as fits, but never taller than the screen (phones in landscape).
      maxWidth: 'min(800px, calc((100svh - 16px) * 16 / 9))',
      margin: '0 auto',
      // Matches the project card's cover on the portfolio page (motion.scss).
      viewTransitionName: 'project-solar-system',
    }}>
      <canvas id="shader-canvas" tabIndex={0}
        aria-label="Space the simulator: a flight through the solar system. Drag to look; keys fly."
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          outline: 'none',
          background: 'black',
          // Drags steer the camera; don't let them scroll or zoom the page.
          touchAction: 'none',
          userSelect: 'none',
        }} />
      <p id="shader-message" hidden style={{
        position: 'absolute',
        inset: 0,
        margin: 0,
        // display: grid is set when it's shown; here it would override `hidden`.
        placeItems: 'center',
        padding: 16,
        textAlign: 'center',
        color: 'white',
      }} />
    </article>

    <p style={{ ...sectionStyle, display: 'flex', gap: 8, alignItems: 'center' }}>
      <button id="shader-play" type="button">Pause</button>
      <button id="shader-fullscreen" type="button">Full screen</button>
      <span id="shader-fps" aria-live="off" style={{ marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}></span>
    </p>

    <section style={sectionStyle}>
      <h1>Solar system explorer</h1>
      <p>
        Planets, orbits and a cockpit HUD, all drawn by a single multipass fragment shader. It starts
        on a guided tour; drag or press a key to take over. It&apos;s also{' '}
        <a href="https://www.shadertoy.com/view/sc3GR8">on Shadertoy</a>, where you can read the code.
      </p>
      <ul>
        <li>Drag: look around; the buttons on the screen toggle the HUD and its helpers</li>
        <li><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>: fly; <kbd>Q</kbd> / <kbd>E</kbd>: down / up</li>
        <li><kbd>1</kbd>–<kbd>8</kbd>: lock on to a planet and launch towards it</li>
        <li><kbd>R</kbd>: align with the planet&apos;s orbit or the sun&apos;s spin axis</li>
        <li><kbd>,</kbd> / <kbd>.</kbd>: time warp down / up; <kbd>,</kbd> at 1× returns to now</li>
        <li><kbd>T</kbd>: toggle markers; <kbd>H</kbd>: toggle the HUD</li>
      </ul>
    </section>
  </>;
}
