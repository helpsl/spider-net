import { useState } from 'react';
import logo from './logo.svg';
import './App.scss';
import Form from './Components/Form';
import LHPic from './assets/images/LH.jpg';

function UserCard(props: { imgSrc: string, name: string; title: string; description: string; email: string; }) {
  return <div className="card">
    <img src={props.imgSrc} alt={`Picture of ${props.title}, ${props.name}`} style={{ width: "100%" }} />
    <div className="container">
      <h2>{props.name}</h2>
      <p className="title">{props.title}</p>
      <p>{props.description}</p>
      <p className="email">{props.email}</p>
      <p><button className="button">Contact</button></p>
    </div>
  </div>;
}

function App() {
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
          <UserCard
            imgSrc={LHPic}
            name="Lawrence Helps"
            title="CEO &amp; Founder"
            description="Some text that describes me lorem ipsum ipsum lorem."
            email="lawrence@helpsl.net"
          />
        </section>

        <section className={page === 1 ? 'active' : ''}>
          <Form style={{ width: 660 }}>
            <span className="App-header">
              <img src={logo} className="App-logo" alt="logo" />
              <p>
                Edit <code>src/App.tsx</code> and save to reload.
              </p>
              <a
                className="App-link"
                href="https://reactjs.org"
                target="_blank"
                rel="noopener noreferrer"
              >
                Learn React
              </a>
            </span>
            <label htmlFor="aa">Button</label>
            <button>Hello</button>
            <label htmlFor="aa">TextArea</label>
            <textarea defaultValue="some stuff" />
            <label htmlFor="aa">Button</label>
            <input type="button" />
            <label htmlFor="aa">Checkbox</label>
            <input type="checkbox" />
            <label htmlFor="aa">Color</label>
            <input type="color" />
            <label htmlFor="aa">DateTime local</label>
            <input type="datetime-local" />
            <label htmlFor="aa">File</label>
            <input type="file" />
            <label htmlFor="aa">Number</label>
            <input type="number" />
            <label htmlFor="aa">Password</label>
            <input type="password" />
            <label htmlFor="aa">Radio</label>
            <input type="radio" />
            <label htmlFor="aa">Range</label>
            <input type="range" />
            <label htmlFor="aa">Text</label>
            <input type="text" />
            <label htmlFor="aa">Select</label>
            <select>
              <option value="volvo">Volvo</option>
              <option value="saab">Saab</option>
              <option value="mercedes">Mercedes</option>
              <option value="audi">Audi</option>
            </select>
            <div className="inputContainer" style={{
              display: 'grid',
              columnGap: 4,
              gridAutoFlow: 'column'
            }}>
              <input type="reset" />
              <input type="submit" />
            </div>
          </Form>
        </section>
      </div>
    </>
  );
}

export default App;

function setState(arg0: number): [any, any] {
  throw new Error('Function not implemented.');
}
