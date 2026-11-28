export const title = "Solar system explorer - Lawrence's site";
export const description = 'Planets, orbits and a cockpit HUD, all in one Shadertoy fragment shader.';

const sectionStyle = { maxWidth: 800, margin: '0 auto' } as const;

export function Page() {
  return <>
    <article style={{
      position: 'relative',
      aspectRatio: '16 / 9',
      width: '100%',
      // As wide as fits, but never taller than the screen (phones in landscape).
      maxWidth: 'min(800px, calc((100svh - 16px) * 16 / 9))',
      margin: '0 auto',
      // Matches the project card's cover on the portfolio page (motion.scss).
      viewTransitionName: 'project-solar-system',
    }}>
      {/* Shadertoy's own player: paused until you press play. */}
      <iframe
        src="https://www.shadertoy.com/embed/sc3GR8?gui=true&t=10&paused=true&muted=false"
        title="Solar system explorer, running on Shadertoy"
        allowFullscreen
        loading="lazy"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
      ></iframe>
    </article>

    <section style={sectionStyle}>
      <h1>Solar system explorer</h1>
      <p>
        Planets, orbits and a cockpit HUD, all drawn by a single fragment shader on Shadertoy.
        Press play to start it.
      </p>
      <p>
        <a href="https://www.shadertoy.com/view/sc3GR8">Open it on Shadertoy</a> to see the code and
        run it full size.
      </p>
    </section>
  </>;
}
