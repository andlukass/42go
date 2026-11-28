import { cp, mkdir } from "node:fs/promises";
import { build, context } from "esbuild";

const options = {
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: "dist/index.js",
  external: [
    "@nestjs/*",
    "@google-cloud/firestore",
    "express",
    "firebase-admin/*",
    "firebase-functions/*",
    "reflect-metadata",
    "rxjs",
    "playwright",
    "cheerio",
  ],
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
  tsconfig: "tsconfig.json",
};
const reviewOptions = {
  ...options,
  entryPoints: ["../mobile/server/review/server.ts"],
  outfile: "dist/review.js",
};
if (process.argv.includes("--watch")) {
  const builder = await context(options);
  await builder.watch();
  const reviewBuilder = await context(reviewOptions);
  await reviewBuilder.watch();
} else {
  await Promise.all([build(options), build(reviewOptions)]);
}

await mkdir("dist/assets", { recursive: true });
await cp("../mobile/server/assets", "dist/assets", { recursive: true });
await cp("../mobile/server/review/portraits", "dist/portraits", { recursive: true });
