import { withBasePath } from '../url';
import './hero.scss';

export function Page() {
  return (
    <>
      <header className="hero">
        <img
          width={2048}
          height={2048}
          className="img"
          src={withBasePath("/hero2.webp")}
          alt=""
        />
        <div className="gradient"></div>
        <div className="gradient2"></div>
        <div className="overlay">
          <h1 className="title">
            <small className="subtitle">The personal site of</small>
            Lawrence Helps
          </h1>
          <div className="roles">
            <span className="role">👩‍💻 Developer<span className="invert">👩‍💻 Developer</span></span>
            <span className="role">🎶 Musician<span className="invert">🎶 Musician</span></span>
            <span className="role">✏️ Creator<span className="invert">✏️ Creator</span></span>
          </div>
          <p className="desc">Lover of tea, animu, and music.</p>
        </div>
      </header>

      <article>
        <h2>About me</h2>
        <p>
          Hello!<br />
          I’m Lawrence, and this is my website. I live in Norfolk, UK. I develop XR software for visualisation and training purposes. Desire to make spaceships, robots, music, games, tea, relaxing garden, so many things to do...
        </p>
        <p>
          <a href={withBasePath("/about/")}>Read more</a>
        </p>
      </article>
    </>
  )
}
