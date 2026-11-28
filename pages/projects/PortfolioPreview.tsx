import { withBasePath } from '../url';
import './PortfolioPreview.scss';

interface Props {
  img: string;
  title: string;
  description: string;
  /** A page on this site (/tank/), or a full address for a project hosted elsewhere. */
  url: string;
  /** Where an external project lives, for its link: "View on Shadertoy". */
  site?: string;
  tags: string[];
}

export default function PortfolioPreview({ img, title, description, url, site, tags }: Props) {
  const isExternal = /^https?:\/\//.test(url);
  return <div className="card container">
    {/* A project on this site shares its view-transition-name with the
        project page's main visual, so the cover morphs into it when the page
        opens (motion.scss). External projects open in a new tab instead. */}
    <div className="titleCard" style={{
      backgroundImage: `url(${withBasePath(img)})`,
      viewTransitionName: isExternal ? undefined : `project-${url.replace(/\//g, '')}`,
    }}>
      <h1 className="title">{title}</h1>
    </div>
    <div className="descCard">
      <p className="desc">{description}</p>
      <span>Tagged:</span><div className="tags" style={{ display: 'inline', margin: 8, padding: '8px 2px' }} >
        {tags.map((t) => (
          <div className="tag" data-tag={t}>
            {t}
          </div>
        ))}
      </div>
      {isExternal
        ? <a className="link" href={url} target="_blank" rel="noopener">
          <span className="linkInner">View on {site ?? new URL(url).hostname}</span>
        </a>
        : <a className="link" href={withBasePath(url)}>
          <span className="linkInner">View</span>
        </a>}
    </div>
  </div>;
}
