/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Dataset folder relative to the site root, ending in "/". Defaults to the bundled demo data. */
  readonly VITE_DATA_PATH?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
