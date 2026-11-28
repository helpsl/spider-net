import { withBasePath } from '../url';
import type { CSSProperties } from 'react';
import './PortfolioPreview.scss';

interface Props {
  img: string;
  title: string;
  description: string;
  url: string;
  tags: string[];
}

export default function PortfolioPreview({ img, title, description, url, tags }: Props) {
  return <div className="card container">
    {/* Shares its view-transition-name with the project page's main visual,
        so the cover morphs into it when the page opens (motion.scss). */}
    <div className="titleCard" style={{ backgroundImage: `url(${withBasePath(img)})`, viewTransitionName: `project-${url.replace(/\//g, '')}` } as CSSProperties}>
      <h1 className="title">{title}</h1>
    </div>
    <div className="descCard">
      <p className="desc">{description}</p>
      <span>Tagged:</span><div className="tags" style={{ display: 'inline', margin: 8, padding: '8px 2px' }} >
        {tags.map((t) => (
          <div key={t} className="tag" data-tag={t}>
            {t}
          </div>
        ))}
      </div>
      <a className="link" href={withBasePath(url)}>
        <span className="linkInner">View</span>
      </a>
    </div>
  </div>;
}
