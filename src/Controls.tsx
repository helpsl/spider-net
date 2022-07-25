import logo from './logo.svg';
import './Controls.scss';
import Form from './Components/Form';

export default function Controls() {
  return (
    <Form style={{ width: 660, margin: 'auto' }}>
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
  );
}
