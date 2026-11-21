#!/usr/bin/env node
/** Remove build output from every workspace package. */
import { readdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packagesDir = join(repoRoot, "packages");

const entries = await readdir(packagesDir, { withFileTypes: true });
const targets = entries.filter((e) => e.isDirectory()).map((e) => join(packagesDir, e.name, "dist"));

await Promise.all(
  targets.map(async (dir) => {
    await rm(dir, { recursive: true, force: true });
  }),
);

console.log(`Cleaned ${targets.length} package(s).`);
