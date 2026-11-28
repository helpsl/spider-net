import { Html, type Child } from './jsx/jsx-runtime';
import { PageShell } from './shell';

/** What every page module exports. */
export interface PageModule {
  Page: () => Html;
  /** The page's <title>; defaults to the site name. */
  title?: string;
  /** The page's meta description. */
  description?: string;
}

interface DocumentProps {
  title?: string;
  description?: string;
  /** Stylesheet URLs, in the order they apply. */
  stylesheets: string[];
  /** The page's script (canvas pages only), loaded as a module. */
  script?: string;
  children?: Child;
}

/**
 * The whole HTML document around a page: head, the site's header, and the
 * page itself. Pages are rendered to static HTML at build time; the only
 * script a page gets is its own client.ts, for its canvas.
 */
export function Document({ title, description, stylesheets, script, children }: DocumentProps) {
  return new Html('<!DOCTYPE html>' + (
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="description" content={description ?? 'List of personal projects and adventures'} />
        <title>{title ?? "Lawrence's site"}</title>
        {stylesheets.map((href) => <link rel="stylesheet" href={href} />)}
      </head>
      <body>
        <div id="page-view">
          <PageShell>{children}</PageShell>
        </div>
        {script && <script type="module" src={script}></script>}
      </body>
    </html>
  ).text);
}
