import { withBasePath } from '../url';
import './PortfolioPreview.scss';

interface Props {
  /** The cover picture, in public/. A project without one yet gets a plain cover. */
  img?: string;
  title: string;
  description: string;
  /**
   * A page on this site (/tank/), or a full address for a project hosted
   * elsewhere. A project that isn't out yet has none, and its card has no link.
   */
  url?: string;
  /** Where an external project lives, for its link: "View on Shadertoy". */
  site?: string;
  tags: string[];
}

export default function PortfolioPreview({ img, title, description, url, site, tags }: Props) {
  const isExternal = url !== undefined && /^https?:\/\//.test(url);
  return <div className="card container">
    {/* A project on this site shares its view-transition-name with the
        project page's main visual, so the cover morphs into it when the page
        opens (motion.scss). External projects open in a new tab instead. */}
    <div className={img ? 'titleCard' : 'titleCard plain'} style={{
      backgroundImage: img ? `url(${withBasePath(img)})` : undefined,
      viewTransitionName: url === undefined || isExternal ? undefined : `project-${url.replace(/\//g, '')}`,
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
      {url === undefined
        ? <p className="unreleased">Not released yet</p>
        : isExternal
          ? <a className="link" href={url} target="_blank" rel="noopener">
            <span className="linkInner">View on {site ?? new URL(url).hostname}</span>
          </a>
          : <a className="link" href={withBasePath(url)}>
            <span className="linkInner">View</span>
          </a>}
    </div>
  </div>;
}
