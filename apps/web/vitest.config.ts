import { fileURLToPath } from "node:url";
import mdx from "fumadocs-mdx/vite";
import { defineConfig } from "vitest/config";

import * as sourceConfig from "./source.config";

export default defineConfig({
  // Loads content/docs through the same fumadocs collection the site uses.
  plugins: [
    {
      name: "fumadocs-meta-json",
      enforce: "post",
      // fumadocs-mdx 14 emits collection-qualified JSON imports. Vite 8's
      // SSR parser otherwise treats this raw JSON as JavaScript in tests.
      transform(code, id) {
        if (!/\.json\?collection=/.test(id) || !code.trimStart().startsWith("{")) return;
        return `export default ${JSON.stringify(JSON.parse(code))};`;
      },
    },
    mdx(sourceConfig),
  ],
  test: {
    server: {
      deps: {
        // These packages publish extensionless Next.js imports that need bundler resolution.
        inline: [/fumadocs-/, /@vercel\/geistdocs/],
      },
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
});
