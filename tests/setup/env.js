import { randomBytes } from "node:crypto";

const blockedMongoUri = "mongodb://127.0.0.1:9/refused-not-used";

Object.assign(process.env, {
  NODE_ENV: "test",
  PORT: "0",
  JWT_SECRET: randomBytes(32).toString("hex"),
  JWT_SECRET_REFRESH: randomBytes(32).toString("hex"),
  GOOGLE_CLIENT_ID: "test-google-client-id",
  GOOGLE_CLIENT_SECRET: "test-google-client-secret",
  BACKEND_URL: "http://127.0.0.1:5000",
  FRONTEND_URL: "http://127.0.0.1:5173/",
  LOCAL_BACKEND_URL: "http://127.0.0.1:5000",
  LOCAL_FRONTEND_URL: "http://127.0.0.1:5173/",
  MONGO_URI: blockedMongoUri,
  LOCAL_MONGO_URI: blockedMongoUri,
  MONGO_SCRIPT_URI: blockedMongoUri,
  BREVO_API_KEY: "test-brevo-key",
  BREVO_SENDER_EMAIL: "noreply@example.test",
  BREVO_SENDER_NAME: "Codefest Test",
  SMTP_APP_PASS: "test-smtp-unused",
});
