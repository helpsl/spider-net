import { CanvasControls } from '../CanvasControls';
const sectionStyle = { maxWidth: 800, margin: '0 auto' } as const;

export function Page() {
  return <>
    <article id="game-frame" className="game-frame" style={{
      position: 'relative',
      aspectRatio: '16 / 9',
    // Matches the project card's cover on the portfolio page (motion.scss).
    viewTransitionName: 'project-tank',
      width: '100%',
      // As wide as fits, but never taller than the screen (phones in landscape).
      maxWidth: 'min(800px, calc((100svh - 16px) * 16 / 9))',
      margin: '0 auto',
    }} >
      <canvas id="game-canvas" tabIndex={0} aria-label="Tanks game. Click to play." style={{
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
    <CanvasControls />

    <section style={sectionStyle}>
      <h1>Tanks</h1>
      <p>
        A small peer-to-peer multiplayer game: drive a tank around and see everyone else&apos;s,
        connected directly browser to browser over WebRTC. It&apos;s built on a browser framework
        modelled on XNA&apos;s structure, and the game is a port of XNA&apos;s peer-to-peer
        networking sample.
      </p>

      <h2>Controls</h2>
      <ul>
        <li>Arrow keys, left stick, or drag on the left half of the game: drive</li>
        <li>W A S D, right stick, or drag on the right half: aim the turret</li>
        <li>Esc, or the Leave button: leave the session</li>
      </ul>
      <p>On a phone, turn it sideways for a bigger game. Every action also has an on-screen button.</p>

      <h2>Playing with someone else</h2>
      <ol>
        <li>Host a game (<kbd>A</kbd>), then copy an invite link (<kbd>I</kbd>).</li>
        <li>Send the link to the other player. When they open it, their game connects to yours automatically and their tank appears.</li>
        <li>If it doesn&apos;t connect, they can copy a reply code (<kbd>C</kbd>) and send it back for you to paste (<kbd>Ctrl</kbd>+<kbd>V</kbd>, or the Paste button).</li>
      </ol>
      <p>
        Each invite link works once; copy a new one for the next player. Up to 16 players can join,
        and everyone connects to everyone directly. To try it on one computer, host in one tab and
        join from another (<kbd>B</kbd>).
      </p>

      <h2>Network and privacy</h2>
      <p>
        Game data goes directly between players&apos; browsers. To find a route between different
        networks, browsers ask Google&apos;s and Cloudflare&apos;s public STUN servers for their public
        address, so those servers see each player&apos;s IP address, as does every other player in the
        session. Invite links pass connection details through public MQTT brokers, encrypted with a key
        only the link holds; the brokers see the IP addresses of the browsers that connect to them, but
        not what they send. Some networks block direct connections; there is no relay server, so those
        players can&apos;t join.
      </p>
    </section>
  </>;
}
