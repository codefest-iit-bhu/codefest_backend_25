import nodemailer from "nodemailer";
import { beforeEach, vi } from "vitest";

vi.mock("nodemailer", () => ({
  default: { createTransport: vi.fn() },
}));

export const createTransport = nodemailer.createTransport;
export const sendMail = vi.fn();

beforeEach(() => {
  createTransport.mockReset();
  createTransport.mockReturnValue({ sendMail });
  sendMail.mockReset();
  sendMail.mockResolvedValue({ messageId: "test-message" });
});
