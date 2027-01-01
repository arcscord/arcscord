import type { ViteUserConfig } from "vitest/config";
import { defaultExclude, defineConfig } from "vitest/config";

/** Only for V2 packages, since V1 uses the published `@arcscord/components` 1.x. */
export const componentsSourceAlias = {
  "@arcscord/components": new URL("../../packages/components/src/index.ts", import.meta.url).pathname,
};

export function createVitestConfig(options: ViteUserConfig = {}): ViteUserConfig {
  const optionAlias = Array.isArray(options.resolve?.alias)
    ? {}
    : options.resolve?.alias;

  return defineConfig({
    ...options,
    resolve: {
      tsconfigPaths: true,
      ...options.resolve,
      alias: {
        "@arcscord/adapter-api": new URL("../../packages/adapter-api/src/index.ts", import.meta.url).pathname,
        "@arcscord/adapter-discordjs": new URL("../../packages/adapter-discordjs/src/index.ts", import.meta.url).pathname,
        "@arcscord/core/testing": new URL("../../packages/core/src/testing/index.ts", import.meta.url).pathname,
        "@arcscord/core": new URL("../../packages/core/src/index.ts", import.meta.url).pathname,
        "@arcscord/better-error": new URL("../../packages/better_error/src/index.ts", import.meta.url).pathname,
        "@arcscord/error": new URL("../../packages/error/src/index.ts", import.meta.url).pathname,
        "@arcscord/webhooks/testing": new URL("../../packages/webhooks/src/testing/index.ts", import.meta.url).pathname,
        "@arcscord/webhooks": new URL("../../packages/webhooks/src/index.ts", import.meta.url).pathname,
        "arcscord/testing": new URL("../../packages/arcscord/src/testing/index.ts", import.meta.url).pathname,
        "arcscord": new URL("../../packages/arcscord/src/index.ts", import.meta.url).pathname,
        ...optionAlias,
      },
    },
    test: {
      ...options?.test,
      globals: true,
      exclude: [...defaultExclude, "**/dist/**", "**/*.no.test.*"],
    },
    oxc: {
      target: "es2022",
      ...options?.oxc,
    },
  });
}
