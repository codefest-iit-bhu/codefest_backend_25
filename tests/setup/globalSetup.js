import { MongoMemoryServer } from "mongodb-memory-server";

export async function setup({ provide }) {
  const server = await MongoMemoryServer.create();
  const uri = server.getUri();

  if (!uri.startsWith("mongodb://127.0.0.1:")) {
    await server.stop();
    throw new Error(
      "MongoDB Memory Server did not bind to 127.0.0.1. Refusing to continue."
    );
  }

  globalThis.__MONGOD__ = server;
  provide("mongoUri", uri);
}

export async function teardown() {
  if (globalThis.__MONGOD__) {
    await globalThis.__MONGOD__.stop();
  }
}
