import { existsSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import { build } from "esbuild";
const localBuildUrl = new URL("../../../scripts/local-build.mjs", import.meta.url);
// A standalone package copy has no checkout launcher.
const localBuild = existsSync(localBuildUrl) ? await import(localBuildUrl.href) : undefined;
const fingerprint = localBuild?.sourceFingerprint();

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  outfile: "dist/index.js",
});

await copyFile("src/lib/openh264.wasm", "dist/openh264.wasm");
localBuild?.recordBuild(undefined, fingerprint);
