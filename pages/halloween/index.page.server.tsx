import type { CSSProperties } from 'react';
import './halloween.scss';

import laserPuzzleUnfinished from './images/IMG_20220917_130020.jpg';
import laserPuzzleInternals from './images/IMG-20221028-WA0000.jpg';
import laserPuzzlePlayed from './images/IMG-20221030-WA0001.jpg';
import hoodBlast from './videos/VID-20230110-WA0000.mp4';
import hoodTest from './videos/VID-20221030-WA0004.mp4';
import candleTest from './videos/VID-20221014-WA0000.mp4';
import longRun from './videos/VID-20230208-WA0000.mp4';

import writingOnTheWall from './images/IMG-20221010-WA0001.jpg';
import humanCircuit from './images/IMG_20220918_163517.jpg';
import dolls from './images/IMG-20221030-WA0000.jpg';
import tour from './images/IMG-20221030-WA0002.jpg';
import rig from './images/IMG_20220918_183319.jpg';
import room from './images/IMG-20221030-WA0018.jpg';

export const title = "Halloween 2022 - Lawrence's site";
export const description = 'Building a home-made escape room for Halloween: laser puzzles, candles, a hooded prop and an uncut run-through.';

interface Photo {
  src: string;
  alt: string;
  caption?: string;
  width: number;
  height: number;
}

function PhotoFigure({ src, alt, caption, width, height, className }: Photo & { className?: string }) {
  return <figure className={className}>
    <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" />
    {caption && <figcaption>{caption}</figcaption>}
  </figure>;
}

function VideoFigure({ src, label, caption }: { src: string, label: string, caption?: string }) {
  return <figure>
    <video src={src} controls preload="metadata" playsInline aria-label={label} />
    {caption && <figcaption>{caption}</figcaption>}
  </figure>;
}

const misc: Photo[] = [
  { src: writingOnTheWall, alt: 'Someone writing on a wall in ultraviolet light', caption: 'Writing on the wall', width: 1328, height: 747 },
  { src: humanCircuit, alt: 'A ladder beside a wooden frame in the garage', caption: 'Human circuit', width: 3456, height: 4608 },
  { src: dolls, alt: 'Antique dolls on a shelf against a breeze-block wall', caption: 'Dolls', width: 768, height: 1024 },
  { src: rig, alt: 'A hooded figure made of grey cloth in a dark corner', caption: 'The rig', width: 3456, height: 4608 },
  { src: room, alt: 'A room lit in blue and red ultraviolet light with a hooded figure', caption: 'The room', width: 768, height: 1024 },
];

export function Page() {
  return <div className="halloween">
    <header className="hw-hero" style={{ viewTransitionName: 'project-halloween' } as CSSProperties}>
      <div className="hw-hero-text">
        <p className="hw-kicker">October 2022</p>
        <h1>Halloween 2022</h1>
        <p className="hw-lede">Idea, make an escape room for halloween. How difficult could it be...</p>
        <ul className="hw-contents">
          <li><a href="#lasers">Laser puzzle</a></li>
          <li><a href="#candles">Candles</a></li>
          <li><a href="#hood">Hooded prop</a></li>
          <li><a href="#uncut">Uncut run</a></li>
          <li><a href="#misc">Everything else</a></li>
        </ul>
      </div>
      <PhotoFigure className="hw-hero-photo" src={tour} alt="A hand-painted 'Tour of Terror' sign in a garden at dusk, beside a lit torch" width={768} height={1024} />
    </header>

    <section id="lasers" className="hw-chapter">
      <div className="hw-text">
        <h2>First puzzle idea</h2>
        <p>Make a sliding puzzle, use lasers because lasers are fun.</p>
      </div>
      <div className="hw-mosaic">
        <PhotoFigure className="hw-a" src={laserPuzzleUnfinished} alt="Wooden sliding puzzle with a red laser beam crossing it" caption="Unfinished" width={4608} height={3456} />
        <PhotoFigure className="hw-b" src={laserPuzzleInternals} alt="Battery pack and wiring inside the puzzle box" caption="The insides" width={747} height={1328} />
        <PhotoFigure className="hw-c" src={laserPuzzlePlayed} alt="Players solving the puzzle in green-lit haze" caption="Being played" width={768} height={1024} />
      </div>
    </section>

    <section id="candles" className="hw-chapter">
      <div className="hw-text">
        <h2>Candles</h2>
        <p>Blow it out in the correct order?</p>
      </div>
      <VideoFigure src={candleTest} label="Candle puzzle test" />
    </section>

    <section id="hood" className="hw-chapter">
      <div className="hw-text">
        <h2>Hooded prop</h2>
        <p>Sometimes it&apos;s hard to time these things...</p>
      </div>
      <div className="hw-pair">
        <VideoFigure src={hoodTest} label="Hooded prop, first test" caption="Test" />
        <VideoFigure src={hoodBlast} label="Hooded prop, blast" caption="Blast" />
      </div>
    </section>

    <section id="uncut" className="hw-chapter hw-wide">
      <div className="hw-text">
        <h2>Partial capture, uncut</h2>
        <p>Only some of the puzzles, completely unedited. About 11 minutes.</p>
      </div>
      <VideoFigure src={longRun} label="Uncut capture of players going through the escape room" />
    </section>

    <section id="misc" className="hw-chapter hw-wide">
      <div className="hw-text">
        <h2>Everything else</h2>
        <p>Other images I&apos;ve taken.</p>
      </div>
      <div className="hw-gallery">
        {misc.map((photo) => <PhotoFigure key={photo.src} {...photo} />)}
      </div>
    </section>
  </div>;
}
