import PortfolioPreview from './PortfolioPreview';
import game from './game.json';
import h22 from './halloween.json';
import primitives from './primitives.json';
import tanks from './tanks.json';
import './page.css';

const projects = [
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
      {projects.map((project) => <PortfolioPreview key={project.title} {...project} />)}
    </div>
  </>;
}
