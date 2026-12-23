import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
    globals: false,
    setupFiles: [
      "./tests/setup/env.js",
      "./tests/mocks/email.js",
      "./tests/setup/database.js",
    ],
    sequence: { setupFiles: "list" },
    globalSetup: "./tests/setup/globalSetup.js",
    fileParallelism: false,
    pool: "forks",
    hookTimeout: 120000,
    testTimeout: 30000,
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "html"],
      reportsDirectory: "./coverage",
      include: [
        "app.js",
        "controllers/**/*.js",
        "routes/**/*.js",
        "middlewares/**/*.js",
        "models/**/*.js",
        "utils/**/*.js",
      ],
      exclude: ["server.js", "dummy_frontend/**", "scripts/**"],
    },
  },
});
