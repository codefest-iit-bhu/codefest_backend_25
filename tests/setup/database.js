import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, inject } from "vitest";

let connected = false;

beforeAll(async () => {
  const uri = inject("mongoUri");
  if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/codefest_test\?replicaSet=codefest_test$/.test(uri)) {
    throw new Error("Expected the loopback MongoDB URI from test setup");
  }
  if (mongoose.connection.readyState !== 0) {
    throw new Error("Mongoose already has a connection before test setup");
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  connected = true;
  await mongoose.connection.syncIndexes();
});

afterEach(async () => {
  if (!connected) return;

  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) =>
      collection.deleteMany({})
    )
  );
});

afterAll(async () => {
  if (connected) await mongoose.disconnect();
});
