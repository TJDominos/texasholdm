import { buildSync } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function loadTsModule(relativePath) {
  const dir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "rs-ts-"));
  const outfile = join(dir, "bundle.mjs");
  try {
    buildSync({
      entryPoints: [resolve(process.cwd(), relativePath)],
      bundle: true,
      platform: "node",
      format: "esm",
      outfile,
      target: "node22",
      logLevel: "silent",
    });
    return await import(pathToFileURL(outfile).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
