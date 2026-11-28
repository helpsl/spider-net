import ReactDOMServer from 'react-dom/server'
import { PageShell } from './shell'
import { escapeInject, dangerouslySkipEscape } from 'vite-plugin-ssr/server'
import type { PageContextBuiltIn } from 'vite-plugin-ssr/types'

export { render }

// HTML-only rendering: pages are prerendered to static HTML at build time and
// React is never sent to the browser. There is deliberately no
// _default.page.client.tsx; a page that needs script (canvas pages only) adds
// its own index.page.client.ts, which runs as a plain module script.

async function render(pageContext: PageContextBuiltIn) {
  const { Page } = pageContext
  const pageHtml = ReactDOMServer.renderToStaticMarkup(
    <PageShell>
      <Page />
    </PageShell>
  )

  // See https://vite-plugin-ssr.com/head
  const title = (
    'title' in pageContext.exports &&
    typeof pageContext.exports.title === 'string' &&
    pageContext.exports.title
  ) || "Lawrence's site";
  const desc = (
    'description' in pageContext.exports &&
    typeof pageContext.exports.description === 'string' &&
    pageContext.exports.description
  ) || 'List of personal projects and adventures';

  const documentHtml = escapeInject`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="description" content="${desc}" />
        <title>${title}</title>
      </head>
      <body>
        <div id="page-view">${dangerouslySkipEscape(pageHtml)}</div>
      </body>
    </html>`

  return {
    documentHtml,
    pageContext: {
      // We can add some `pageContext` here, which is useful if we want to do page redirection https://vite-plugin-ssr.com/page-redirection
    }
  }
}
