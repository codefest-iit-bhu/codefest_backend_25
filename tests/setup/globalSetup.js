import { MongoMemoryReplSet } from "mongodb-memory-server";

export async function setup({ provide }) {
  const systemBinary =
    process.env.MONGOMS_SYSTEM_BINARY || process.env.MONGOD_BINARY;
  const server = await MongoMemoryReplSet.create({
    replSet: { ip: "127.0.0.1", count: 1, name: "codefest_test" },
    binary: { systemBinary },
  });

  provide("mongoUri", server.getUri("codefest_test"));
  return async () => {
    await server.stop();
  };
}
