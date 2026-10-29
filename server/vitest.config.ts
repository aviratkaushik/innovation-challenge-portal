import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: ["src/test/setup.ts"],
    // Integration test files share one test database, so run files one after another.
    fileParallelism: false,
  },
});
