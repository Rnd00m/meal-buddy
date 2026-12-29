import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("Node loads both compiled API routes without a TypeScript loader", async () => {
  // Keep the output inside the project so Node can resolve package dependencies.
  const out = await mkdtemp(".api-test-");
  try {
    const tsc = fileURLToPath(import.meta.resolve("typescript/bin/tsc"));
    execFileSync(process.execPath, [
      tsc,
      "-p",
      "tsconfig.api.json",
      "--outDir",
      out,
    ]);
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "--eval",
        'import "./api/photo.js"; import "./api/import.js"; import "./api/examples.js"; import "./api/[...path].js";',
      ],
      { cwd: out },
    );
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
