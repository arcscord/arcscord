import { existsSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { componentsSourceAlias, createVitestConfig } from "../../scripts/config/vitest.mts";

const envFile = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export default createVitestConfig({
  resolve: { alias: componentsSourceAlias },
  test: {
    // Not named *.test.ts, so that no other command ever runs them.
    include: ["src/**/*.live.ts"],
    // Every file uses the same bots.
    fileParallelism: false,
    testTimeout: 90_000,
    hookTimeout: 60_000,
  },
});
