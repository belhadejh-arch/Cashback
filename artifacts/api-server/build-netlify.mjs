import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";

const root = path.dirname(fileURLToPath(import.meta.url));
await mkdir(path.join(root, "dist/netlify"), { recursive: true });
// Compile workspace TypeScript packages as well as the API. They must not be
// shipped as bare @workspace imports pointing to uncompiled .ts files.
await build({
  entryPoints: [path.join(root, "src/netlify/cashback.ts")],
  outfile: path.join(root, "dist/netlify/cashback.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  external: ["@google-cloud/storage", "pg", "pg-native", "pino", "pino-http"],
  banner: {
    js: "import { createRequire as cashbackCreateRequire } from 'node:module'; globalThis.require ??= cashbackCreateRequire(import.meta.url);",
  },
});
