import { useState } from 'react';
import './App.scss';
import LHPic from './assets/images/LH.jpg';
import Dialog from './Components/Dialog';
import UserCard from './Components/UserCard';
import Controls from './Controls';
import ExampleGUI from './ExampleGUI';
import Renderer from './Renderer';

export default function App() {
  const [page, setPage] = useState(0);

  return (
    <>
      <header>
        <fieldset onChange={(ev) => {
          switch ((ev.target as HTMLInputElement).id) {
            case 'kraken': setPage(0); return;
            case 'sasquatch': setPage(1); return;
            case 'mothman': setPage(2); return;
            case 'lochness': setPage(3); return;
          }
        }} style={{
          display: 'flex',
          color: 'azure',
          background: 'cadetblue',
          accentColor: 'coral',
          colorScheme: 'dark',
          borderColor: 'chocolate',
          borderWidth: 'thick',
          borderStyle: 'ridge',
          padding: 10,
          margin: 10
        }}>
          <legend style={{ textShadow: '0 0 12px black' }}>Choose your favorite monster</legend>

          <input type="radio" id="kraken" name="monster" />
          <label htmlFor="kraken">Kraken</label><br />

          <input type="radio" id="sasquatch" name="monster" />
          <label htmlFor="sasquatch">Sasquatch</label><br />

          <input type="radio" id="mothman" name="monster" />
          <label htmlFor="mothman">Mothman</label>

          <input type="radio" id="lochness" name="monster" />
          <label htmlFor="lochness">Loch Ness</label>
        </fieldset>
      </header>
      <div className="App">
        <section style={{ transform: `translateX(calc(${-(page - 0)} * 100vw))` }}>
          <Dialog>
            <UserCard
              imgSrc={LHPic}
              name="Lawrence Helps"
              title="CEO &amp; Founder"
              description="Some text that describes me lorem ipsum ipsum lorem."
              email="lawrence@helpsl.net"
            />
          </Dialog>
        </section>

        <section style={{ transform: `translateX(calc(${-(page - 1)} * 100vw))` }}>
          <Controls />
        </section>

        <section style={{ transform: `translateX(calc(${-(page - 2)} * 100vw))` }}>
          <Renderer />
        </section>

        <section style={{ transform: `translateX(calc(${-(page - 3)} * 100vw))` }}>
          <ExampleGUI />
        </section>
      </div>


    </>
  );
}
