import mongoose from "mongoose";
import { mongoUri } from "./constants.js";

export const connectDB = async () => {
  const { connection } = await mongoose.connect(mongoUri, {
    dbName: "codefest",
  });
  console.log(`Database connected with ${connection.host}`);
};
