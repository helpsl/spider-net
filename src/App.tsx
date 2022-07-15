import { useState } from 'react';
import './App.scss';
import LHPic from './assets/images/LH.jpg';
import Canvas from './Components/Canvas';
import Dialog from './Components/Dialog';
import UserCard from './Components/UserCard';
import Controls from './Controls';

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
          }
        }}>
          <legend>Choose your favorite monster</legend>

          <input type="radio" id="kraken" name="monster" />
          <label htmlFor="kraken">Kraken</label><br />

          <input type="radio" id="sasquatch" name="monster" />
          <label htmlFor="sasquatch">Sasquatch</label><br />

          <input type="radio" id="mothman" name="monster" />
          <label htmlFor="mothman">Mothman</label>
        </fieldset>
      </header>
      <div className="App">
        <section className={page === 0 ? 'active' : ''}>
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

        <section className={page === 1 ? 'active' : ''}>
          <Controls />
        </section>
      </div>

      <div style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none'
      }}>
        <Canvas />
      </div>
    </>
  );
}
