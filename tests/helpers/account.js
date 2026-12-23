import jwt from "jsonwebtoken";
import request from "supertest";
import { app } from "../../app.js";
import { User } from "../../models/user.js";

export async function createAccount(name, role = "user") {
  const user = await User.create({
    name,
    email: `${name.toLowerCase()}@example.test`,
    role,
  });
  const token = jwt.sign({ _id: user.id }, process.env.JWT_SECRET, {
    expiresIn: "5m",
  });

  return {
    id: user.id,
    request(method, path) {
      return request(app)
        [method](`/api/v1${path}`)
        .auth(token, { type: "bearer" });
    },
  };
}
