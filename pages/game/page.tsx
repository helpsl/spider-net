import { withBasePath } from '../url';
import { CanvasControls } from '../CanvasControls';
const sectionStyle = { maxWidth: 800, margin: '0 auto' } as const;

export function Page() {
  return <>
    <article id="game-frame" className="game-frame" style={{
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
    <CanvasControls settings />

    <section style={sectionStyle}>
      <h1>Space, the game</h1>
      <p>
        A small spaceship over an Earth-sized planet, 6,371 km across like the real thing, generated
        as you go: continents and oceans, hills, ridged mountains, beaches and snowy peaks, all
        computed on the graphics card. Fly round it, or climb until the sky turns black and you can
        see the whole globe. The sun stays put while the planet turns, so it&apos;s night on the far side.
      </p>
      <p>
        The planets, their orbits and the skies took my{' '}
        <a href={withBasePath('/solar-system/')}>solar system explorer</a> shader as their reference.
      </p>

      <h2>Controls</h2>
      <ul>
        <li>
          W A S D, arrow keys, left gamepad stick, or drag on the left half: turn and pitch. There
          are no limits: loop, fly upside down or straight up; let go and the ship rolls upright.
        </li>
        <li>No ceiling either: keep climbing and the sky turns black. The air thins as you go, so
          top speed rises, to about 8 km/s in space.</li>
        <li>Space and Shift, gamepad triggers, or drag up and down on the right half: speed up and slow down</li>
        <li>R, Start, or the Reset button: back to the start</li>
        <li>T, gamepad Y, or the Next target button: track the next player</li>
        <li>M or the mode button: change game mode (when playing alone, or hosting)</li>
        <li>
          N or the Travel button: go to the moon, another planet, or one of its moons, where they
          really are today. You land on anything with ground; over a giant (Jupiter, Saturn, Uranus,
          Neptune) you fly above the clouds. Earth takes you back to the start. Or fly there: far
          out, top speed grows to get you anywhere in a few minutes.
        </li>
        <li>H, J and Ctrl+V, or the buttons under the game: host a game, join one, or paste an invite</li>
      </ul>

      <h2>Game modes</h2>
      <ul>
        <li>Free flight: just fly.</li>
        <li>
          Ring race: a course of twelve rings, timed from the first. Passing a ring earns up to 100
          points, the closer to its middle the more; a miss earns none, but you carry on to the
          next. Finishing quickly adds a time bonus. R starts again. Your best is kept, and in a
          game with others everyone races the same course and sees each other&apos;s scores.
        </li>
        <li>
          Dogfight: guns with F or gamepad A, and homing missiles with G, gamepad B or the Missile
          button once you have a lock. On a touch screen the guns fire by themselves when a target
          is right in front of you. Alone you fight AI drones; with others, each other.
        </li>
        <li>
          Landing: fuel burns as you fly, faster at full throttle. Find landing pads by their
          beacons and land on one gently (under 144 km/h, on flat ground) to refuel; open the
          throttle to take off. Too fast, too steep or in the sea and the ship is lost.
        </li>
      </ul>

      <h2>Targeting</h2>
      <p>
        Playing with others, a fighter-style head-up display tracks them. The cross shows where
        your nose points. The nearest player to it is your target, boxed with their name and range,
        or shown by an arrow at the edge of the screen when they&apos;re out of view. Hold them
        inside the circle, within 3 km, and the lock box closes in until it turns red: locked.
        The panel at the lower right shows their range, closure speed, aspect and altitude.
      </p>
      <p>On a phone, turn it sideways for a bigger view.</p>
    </section>
  </>;
}
