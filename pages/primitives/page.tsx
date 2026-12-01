import { CanvasControls } from '../CanvasControls';
import { withBasePath } from '../url';

const sectionStyle = { maxWidth: 800, margin: '0 auto' } as const;

export function Page() {
  return <>
    <article id="game-frame" className="game-frame" style={{
      position: 'relative',
      aspectRatio: '16 / 9',
    // Matches the project card's cover on the portfolio page (motion.scss).
    viewTransitionName: 'project-primitives',
      width: '100%',
      // As wide as fits, but never taller than the screen (phones in landscape).
      maxWidth: 'min(800px, calc((100svh - 16px) * 16 / 9))',
      margin: '0 auto',
    }} >
      <canvas id="game-canvas" tabIndex={0} aria-label="Spinning 3D shapes. Click to change shape, colour or wireframe." style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        outline: 'none',
        cursor: 'pointer',
        // Taps change the shape; don't let them scroll or zoom the page.
        touchAction: 'none',
      }} />
    </article>
    <CanvasControls />

    <section style={sectionStyle}>
      <h1>3D primitives</h1>
      <p>
        Cubes, spheres, cylinders, a torus and the Utah teapot, built in code and drawn with
        WebGPU. The shapes and this demo are ported from XNA&apos;s Primitives3D sample, running
        on the same browser framework as the <a href={withBasePath("/tank/")}>tanks game</a>.
      </p>
      <ul>
        <li>Click the top half, or press <kbd>A</kbd>: next shape</li>
        <li>Click the bottom left, or press <kbd>B</kbd>: next colour</li>
        <li>Click the bottom right, or press <kbd>Y</kbd>: toggle wireframe</li>
      </ul>
    </section>
  </>;
}
