// Types for what the build (scripts/build.ts) provides to pages and games.

/** The site's base path, e.g. '/' or '/spider-net/', set at build time from BASE_PATH. */
declare const SITE_BASE_PATH: string;

/** Whether shaders' compile and link are checked (only while developing: asking WebGL for them waits for the driver), set at build time. */
declare const CHECK_SHADERS: boolean;

// Media imported by pages becomes the URL of a hashed copy in the build.
declare module '*.jpg' { const url: string; export default url; }
declare module '*.png' { const url: string; export default url; }
declare module '*.webp' { const url: string; export default url; }
declare module '*.mp4' { const url: string; export default url; }

// Stylesheets imported by pages are linked from that page's HTML.
declare module '*.scss';
declare module '*.css';

// `?raw` imports (e.g. shaders) are the file's text.
declare module '*?raw' { const text: string; export default text; }

// `?url` imports are the URL of a copy of the file in the build (see scripts/build.ts).
declare module '*?url' { const url: string; export default url; }

// `?worker` imports are the URL of the file bundled as a worker script (see scripts/build.ts).
declare module '*?worker' { const url: string; export default url; }
// `?moduleworker`: the same, bundled as an ES module (new Worker(url, { type: 'module' })).
declare module '*?moduleworker' { const url: string; export default url; }
