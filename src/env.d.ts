/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API base, default "/api/v1". Set a full URL when the panel is served from another origin. */
  readonly VITE_API_BASE?: string
  /** "true" runs the panel with fake data and no backend. Any login works, "reseller..." signs in as a reseller. */
  readonly VITE_DEMO?: string
  /** Panel version, set at build time from package.json. */
  readonly VITE_APP_VERSION?: string
  /** Base URL of the docs site (VitePress, docs/). Unset: the panel shows no docs links. */
  readonly VITE_DOCS_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** The light build has no types of its own; its default export is the same class. */
declare module 'hls.js/light' {
  export { default } from 'hls.js'
}
