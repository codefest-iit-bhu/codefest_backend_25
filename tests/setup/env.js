const required = [
  "JWT_SECRET",
  "JWT_SECRET_REFRESH",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "BACKEND_URL",
  "FRONTEND_URL",
  "BREVO_API_KEY",
  "BREVO_SENDER_EMAIL",
];

if (process.env.NODE_ENV !== "test") {
  throw new Error(
    `Refusing to run tests with NODE_ENV=${process.env.NODE_ENV}. Tests must not use the development or production configuration.`
  );
}

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing test environment variable ${key}`);
  }
}

const blockedUris = [
  process.env.MONGO_URI,
  process.env.LOCAL_MONGO_URI,
  process.env.MONGO_SCRIPT_URI,
];

for (const uri of blockedUris) {
  if (!uri || !uri.includes("127.0.0.1:9/refused-not-used")) {
    throw new Error(
      "A development or production MongoDB URI is configured. Tests refuse to start."
    );
  }
}
