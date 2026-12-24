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
  SES_SMTP_HOST: "127.0.0.1",
  SES_SMTP_USERNAME: "test-smtp-username",
  SES_SMTP_PASSWORD: "test-smtp-password",
  SES_SENDER_EMAIL: "noreply@example.test",
  SES_SENDER_NAME: "Codefest Test",
});
