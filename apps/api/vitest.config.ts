import { defineConfig } from "vitest/config";
import path from "path";
export default defineConfig({
  resolve: { alias: { "@ayu/shared": path.resolve(__dirname, "../../packages/shared/src/index.ts") } },
  test: { setupFiles: ["tests/setup.ts"], testTimeout: 60000, hookTimeout: 180000, pool: "forks" },
});
