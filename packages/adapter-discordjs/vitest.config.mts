import { componentsSourceAlias, createVitestConfig } from "../../scripts/config/vitest.mts";

export default createVitestConfig({
  resolve: { alias: componentsSourceAlias },
  test: {
    typecheck: {
      enabled: true,
      tsconfig: "tsconfig.eslint.json",
    },
  },
});
