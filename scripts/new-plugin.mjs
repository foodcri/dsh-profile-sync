#!/usr/bin/env node
/**
 * Scaffold a new plugin package from the standard template.
 *
 * Usage: npm run new-plugin -- <plugin-name>
 */
import { cp, mkdir, readFile, writeFile, access } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = join(repoRoot, "packages", "example-plugin");

/** Validate the plugin name: lowercase, digits and dashes. */
function parseName(argv) {
  const name = (argv[2] ?? "").trim();
  if (!name) {
    console.error("Usage: npm run new-plugin -- <plugin-name>");
    process.exit(1);
  }
  if (!/^[a-z][a-z0-9-]*$/.test(name)) {
    console.error(`Invalid name "${name}": use lowercase letters, digits and dashes, starting with a letter.`);
    process.exit(1);
  }
  return name;
}

const exists = async (p) => access(p, constants.F_OK).then(() => true, () => false);

const name = parseName(process.argv);
const targetDir = join(repoRoot, "packages", name);
const pkgName = `@dsh-plugins/${name}`;

if (await exists(targetDir)) {
  console.error(`packages/${name} already exists.`);
  process.exit(1);
}

await mkdir(targetDir, { recursive: true });
await cp(templateDir, targetDir, {
  recursive: true,
  filter: (src) => !/[\\/](dist|node_modules)$/.test(src),
});

// Rewrite package.json identity.
const pkgPath = join(targetDir, "package.json");
const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
pkg.name = pkgName;
pkg.description = `DSH plugin: ${name}`;
await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

// Rewrite the identity inside index.ts.
const indexPath = join(targetDir, "src", "index.ts");
const index = await readFile(indexPath, "utf8");
await writeFile(indexPath, index.replaceAll("@dsh-plugins/example-plugin", pkgName));

// Rewrite the identity inside index.test.ts.
const testPath = join(targetDir, "src", "index.test.ts");
const testFile = await readFile(testPath, "utf8");
await writeFile(testPath, testFile.replaceAll("@dsh-plugins/example-plugin", pkgName));

// Fresh package README.
await writeFile(
  join(targetDir, "README.md"),
  `# ${pkgName}\n\nDSH plugin.\n\n\`\`\`bash\nnpm run build\nnpm test\n\`\`\`\n`,
);

console.log(`Created packages/${name} (${pkgName})`);
console.log("Next: npm install && npm run build");
