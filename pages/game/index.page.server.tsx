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
      viewTransitionName: 'project-game',
    }} >
      <canvas id="game-canvas" tabIndex={0} aria-label="Spaceship flying over a landscape. Click to fly." style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        outline: 'none',
        // The game handles touches itself: no scrolling or zooming from the canvas.
        touchAction: 'none',
        userSelect: 'none',
      }} />
    </article>

    <section style={sectionStyle}>
      <h1>Space, the game</h1>
      <p>
        Early days: a small spaceship flying over an endless landscape that&apos;s generated as you
        go. Hills, ridged mountains, sea, beaches and snowy peaks, all computed on the graphics card.
      </p>

      <h2>Controls</h2>
      <ul>
        <li>W A S D, arrow keys, left gamepad stick, or drag on the left half: steer and climb</li>
        <li>Space and Shift, gamepad triggers, or drag up and down on the right half: speed up and slow down</li>
        <li>R, Start, or the Reset button: back to the start</li>
      </ul>
      <p>On a phone, turn it sideways for a bigger view.</p>
    </section>
  </>;
}
