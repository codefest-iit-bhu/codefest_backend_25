import mongoose from "mongoose";
import { afterEach, beforeAll, inject } from "vitest";

let indexesReady = false;

function assertMemoryUri(uri) {
  if (typeof uri !== "string" || !uri.startsWith("mongodb://127.0.0.1:")) {
    throw new Error(
      "Refusing to connect. The test database URI is not a MongoDB Memory Server URI."
    );
  }

  if (
    uri === process.env.MONGO_URI ||
    uri === process.env.LOCAL_MONGO_URI ||
    uri.includes("refused-not-used")
  ) {
    throw new Error(
      "Refusing to connect to the blocked placeholder MongoDB URI."
    );
  }

  return uri;
}

beforeAll(async () => {
  const uri = assertMemoryUri(inject("mongoUri"));

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri, {
      dbName: "codefest_test",
      family: 4,
      serverSelectionTimeoutMS: 10000,
    });
  }

  if (!indexesReady && mongoose.connection.readyState === 1) {
    await mongoose.connection.syncIndexes();
    indexesReady = true;
  }
});

afterEach(async () => {
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) =>
      collection.deleteMany({})
    )
  );
});
