import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

async function main() {
  const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.resolve("@arcscord/components"))), "../..");
  const packageJson = JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8"));

  assert.deepEqual(Object.keys(packageJson.dependencies), ["discord-api-types"]);
  assert.deepEqual(Object.keys(packageJson.peerDependencies), ["typescript"]);

  // Comments can mention Discord.js, such as in the examples of the documentation.
  const reference = /^(?!\s*(?:\*|\/\/)).*(?:from|import|require)\s*(?:\(\s*)?["'](?:discord\.js|@discordjs\/)/m;
  const files = await readdir(path.join(packageRoot, "dist"), { recursive: true });
  for (const file of files.filter(name => /\.(?:[cm]?js|d\.[cm]?ts)$/.test(name))) {
    const source = await readFile(path.join(packageRoot, "dist", file), "utf8");
    assert.doesNotMatch(source, reference, `${file} references Discord.js`);
  }

  // pnpm keeps every installed package here, even those of other packages.
  const installed = await readdir(path.join(process.cwd(), "node_modules/.pnpm"));
  assert.deepEqual(installed.filter(name => /^discord\.js@|^@discordjs\+/.test(name)), []);
  process.stdout.write("standalone consumer has no Discord.js installation\n");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
