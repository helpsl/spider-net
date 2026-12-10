import PortfolioPreview from './PortfolioPreview';
import aiModel from './ai-model.json';
import aiRunner from './ai-runner.json';
import anatomica from './anatomica.json';
import csgGraph from './csg-graph.json';
import openxrSim from './openxr-sim.json';
import patina from './patina.json';
import sorrel from './sorrel.json';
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
  mapEditor,
  chat,
  verdant,
  openxrSim,
  solarSystem,
  game,
  tanks,
  primitives,
  h22,
];

// Named and under way, but not put up yet.
const unreleased = [
  anatomica,
  csgGraph,
  patina,
  sorrel,
  aiRunner,
  aiModel,
];

export function Page() {
  return <>
    <h1 className="title">All Projects</h1>
    <p>{"Stuff which I've been working on"}</p>
    <div className="grid surface" >
      {projects.map((project) => <PortfolioPreview {...project} />)}
    </div>
    <h2 className="title">In the works</h2>
    <p>Projects that are under way but not out yet.</p>
    <div className="grid surface" >
      {unreleased.map((project) => <PortfolioPreview {...project} />)}
    </div>
  </>;
}
