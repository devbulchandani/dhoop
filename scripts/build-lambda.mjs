#!/usr/bin/env node
// Captain-owned build step: bundles the Hono Lambda with the single-file SPA
// embedded as text. All runtime dependencies (AWS SDK, Hono, Luxon, Zod) are
// bundled into build/lambda/index.cjs so the deployed zip is self-contained.
import { build } from "esbuild";
import { access, mkdir, rm, stat } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const htmlPath = resolve(root, "dist/index.html");
const outDir = resolve(root, "build/lambda");
const outFile = resolve(outDir, "index.cjs");

await access(htmlPath).catch(() => {
  console.error("dist/index.html is missing. Run `pnpm build:frontend` first (or `pnpm build`).");
  process.exit(1);
});

const htmlStat = await stat(htmlPath);
if (htmlStat.size < 500) {
  console.error(`dist/index.html is unexpectedly small (${htmlStat.size} bytes). Refusing to build.`);
  process.exit(1);
}

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

const result = await build({
  entryPoints: [resolve(root, "src/server/lambda.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  outfile: outFile,
  loader: { ".html": "text" },
  minify: false,
  sourcemap: false,
  legalComments: "none",
  logLevel: "info",
  metafile: true,
});

const outStat = await stat(outFile);
const bytes = outStat.size;
console.log(`Lambda bundle: build/lambda/index.cjs (${(bytes / 1024 / 1024).toFixed(2)} MiB), SPA HTML ${(htmlStat.size / 1024).toFixed(0)} KiB embedded.`);
if (bytes > 45 * 1024 * 1024) {
  console.error("Lambda bundle exceeds 45 MiB; investigate before deploying.");
  process.exit(1);
}
const outputs = Object.keys(result.metafile?.outputs ?? {});
if (!outputs.some((p) => p.endsWith("index.cjs"))) {
  console.error("esbuild did not produce index.cjs");
  process.exit(1);
}
