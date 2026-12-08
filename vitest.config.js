import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    setupFiles: [
      "./tests/setup/env.js",
      "./tests/mocks/email.js",
      "./tests/setup/database.js",
    ],
    globalSetup: "./tests/setup/globalSetup.js",
    fileParallelism: false,
    isolate: false,
    pool: "forks",
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
    hookTimeout: 120000,
    testTimeout: 30000,
    passWithNoTests: true,
    env: {
      NODE_ENV: "test",
      PORT: "5000",
      JWT_SECRET: "test-jwt-secret",
      JWT_SECRET_REFRESH: "test-jwt-refresh-secret",
      GOOGLE_CLIENT_ID: "test-google-client-id",
      GOOGLE_CLIENT_SECRET: "test-google-client-secret",
      BACKEND_URL: "http://127.0.0.1:5000",
      FRONTEND_URL: "http://127.0.0.1:5173",
      LOCAL_BACKEND_URL: "http://127.0.0.1:5000",
      LOCAL_FRONTEND_URL: "http://127.0.0.1:5173",
      MONGO_URI: "mongodb://127.0.0.1:9/refused-not-used",
      LOCAL_MONGO_URI: "mongodb://127.0.0.1:9/refused-not-used",
      MONGO_SCRIPT_URI: "mongodb://127.0.0.1:9/refused-not-used",
      BREVO_API_KEY: "test-brevo-key",
      BREVO_SENDER_EMAIL: "noreply@example.test",
      BREVO_SENDER_NAME: "Codefest Test",
      SMTP_APP_PASS: "test-smtp-unused",
    },
    coverage: {
      provider: "v8",
      reportOnFailure: true,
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
