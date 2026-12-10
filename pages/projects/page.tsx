import PortfolioPreview from './PortfolioPreview';
import chat from './chat.json';
import game from './game.json';
import h22 from './halloween.json';
import mapEditor from './map-editor.json';
import primitives from './primitives.json';
import solarSystem from './solar-system.json';
import tanks from './tanks.json';
import verdant from './verdant.json';
import './page.css';

// Newest first.
const projects = [
  chat,
  verdant,
  solarSystem,
  mapEditor,
  game,
  tanks,
  primitives,
  h22,
];

export function Page() {
  return <>
    <h1 className="title">All Projects</h1>
    <p>{"Stuff which I've been working on"}</p>
    <div className="grid surface" >
      {projects.map((project) => <PortfolioPreview {...project} />)}
    </div>
  </>;
}
