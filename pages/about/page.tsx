import { withBasePath } from '../url';
import './code.css';

export function Page() {
  return (
    <>
      <h1>This is a human</h1>
      <img src={withBasePath('/me.jpg')} style={{
        height: '50vw',
        width: '100%',
        objectFit: 'cover',
        objectPosition: 'top',
      }} />
      <span>{"It's a Lawrence"}</span>
      <ul>
        <li><code>Programmer</code></li>
        <li>Tea enthusiast</li>
        <li>general reclusive nerd</li>
        <li>lackluster social life</li>
      </ul>
    </>
  );
}
