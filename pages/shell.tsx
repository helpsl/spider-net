import { withBasePath } from './url';
import { Children, type CSSProperties, type PropsWithChildren, StrictMode } from 'react';
import './style.scss';
import './motion.scss';

export { PageShell };

const SocialIconStyle: CSSProperties = {
  width: '2em',
  aspectRatio: 1,
  display: 'flex',
  fill: 'currentColor'
};

const MonogramStyle: CSSProperties = {
  aspectRatio: 1,
  minWidth: '2.5em',
  justifyContent: 'center',
  fontWeight: 900,
  borderStyle: 'solid',
  borderWidth: 'medium',
  borderColor: 'currentcolor',
  borderRadius: '50%',
  display: 'inline-flex',
  alignItems: 'center',
  padding: '0.25em',
  overflow: 'hidden'
};

const HeaderStyle: CSSProperties = {
  display: 'inline-flex',
  boxShadow: 'rgb(0 0 0 / 20%) 0 2px 8px',
  overflow: 'hidden',
  justifyContent: 'space-between',
  width: '100%',
  padding: '0.5em',
  alignItems: 'center'
};

const NavStyle: CSSProperties = {
  gap: '.5em',
  display: 'grid',
  gridAutoFlow: 'column',
  alignItems: 'baseline',
  fontVariant: 'small-caps'
};

function PageShell({ children }: PropsWithChildren) {
  return (
    <StrictMode>
      <header className="site-header" style={HeaderStyle}>
        <nav className="brand surface1" style={NavStyle} aria-label="Site navigation">
          <a href={withBasePath("/")} style={{ textDecoration: 'none' }}>
            <div style={MonogramStyle}>LH</div>
          </a>
          <a href={withBasePath("/projects/")}>Portfolio</a>
          <a href={withBasePath("/about/")}>Profile</a>
        </nav>
        <div className="secondary" style={{ display: 'flex' }}>
          <a style={SocialIconStyle} href="https://www.linkedin.com/in/lawrencehelps">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
              <path d="M 5 3 C 3.895 3 3 3.895 3 5 L 3 19 C 3 20.105 3.895 21 5 21 L 19 21 C 20.105 21 21 20.105 21 19 L 21 5 C 21 3.895 20.105 3 19 3 L 5 3 z M 5 5 L 19 5 L 19 19 L 5 19 L 5 5 z M 7.7792969 6.3164062 C 6.9222969 6.3164062 6.4082031 6.8315781 6.4082031 7.5175781 C 6.4082031 8.2035781 6.9223594 8.7167969 7.6933594 8.7167969 C 8.5503594 8.7167969 9.0644531 8.2035781 9.0644531 7.5175781 C 9.0644531 6.8315781 8.5502969 6.3164062 7.7792969 6.3164062 z M 6.4765625 10 L 6.4765625 17 L 9 17 L 9 10 L 6.4765625 10 z M 11.082031 10 L 11.082031 17 L 13.605469 17 L 13.605469 13.173828 C 13.605469 12.034828 14.418109 11.871094 14.662109 11.871094 C 14.906109 11.871094 15.558594 12.115828 15.558594 13.173828 L 15.558594 17 L 18 17 L 18 13.173828 C 18 10.976828 17.023734 10 15.802734 10 C 14.581734 10 13.930469 10.406562 13.605469 10.976562 L 13.605469 10 L 11.082031 10 z"></path>
            </svg>
          </a>
          <a style={SocialIconStyle} href="https://github.com/helpsl">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
              <path d="M10.9,2.1c-4.6,0.5-8.3,4.2-8.8,8.7c-0.5,4.7,2.2,8.9,6.3,10.5C8.7,21.4,9,21.2,9,20.8v-1.6c0,0-0.4,0.1-0.9,0.1 c-1.4,0-2-1.2-2.1-1.9c-0.1-0.4-0.3-0.7-0.6-1C5.1,16.3,5,16.3,5,16.2C5,16,5.3,16,5.4,16c0.6,0,1.1,0.7,1.3,1c0.5,0.8,1.1,1,1.4,1 c0.4,0,0.7-0.1,0.9-0.2c0.1-0.7,0.4-1.4,1-1.8c-2.3-0.5-4-1.8-4-4c0-1.1,0.5-2.2,1.2-3C7.1,8.8,7,8.3,7,7.6C7,7.2,7,6.6,7.3,6 c0,0,1.4,0,2.8,1.3C10.6,7.1,11.3,7,12,7s1.4,0.1,2,0.3C15.3,6,16.8,6,16.8,6C17,6.6,17,7.2,17,7.6c0,0.8-0.1,1.2-0.2,1.4 c0.7,0.8,1.2,1.8,1.2,3c0,2.2-1.7,3.5-4,4c0.6,0.5,1,1.4,1,2.3v2.6c0,0.3,0.3,0.6,0.7,0.5c3.7-1.5,6.3-5.1,6.3-9.3 C22,6.1,16.9,1.4,10.9,2.1z"></path>
            </svg>
          </a>
          <a style={SocialIconStyle} href="https://www.instagram.com/lawrencehelps">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
              <path d="M 8 3 C 5.243 3 3 5.243 3 8 L 3 16 C 3 18.757 5.243 21 8 21 L 16 21 C 18.757 21 21 18.757 21 16 L 21 8 C 21 5.243 18.757 3 16 3 L 8 3 z M 8 5 L 16 5 C 17.654 5 19 6.346 19 8 L 19 16 C 19 17.654 17.654 19 16 19 L 8 19 C 6.346 19 5 17.654 5 16 L 5 8 C 5 6.346 6.346 5 8 5 z M 17 6 A 1 1 0 0 0 16 7 A 1 1 0 0 0 17 8 A 1 1 0 0 0 18 7 A 1 1 0 0 0 17 6 z M 12 7 C 9.243 7 7 9.243 7 12 C 7 14.757 9.243 17 12 17 C 14.757 17 17 14.757 17 12 C 17 9.243 14.757 7 12 7 z M 12 9 C 13.654 9 15 10.346 15 12 C 15 13.654 13.654 15 12 15 C 10.346 15 9 13.654 9 12 C 9 10.346 10.346 9 12 9 z"></path>
            </svg>
          </a>
        </div>
      </header>
      <main style={{ margin: '2em 0 0' }} >
        {Children.map(children, (child, index) => {
          // --i staggers each section's entrance animation (motion.scss).
          return <section style={{ padding: '0 20px', '--i': index } as CSSProperties}>{child}</section>
        })}
      </main>
    </StrictMode>
  );
}
