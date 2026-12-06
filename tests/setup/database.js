import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, inject } from "vitest";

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
    await mongoose.connect(uri, { dbName: "codefest_test" });
  }

  await mongoose.connection.syncIndexes();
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

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});
