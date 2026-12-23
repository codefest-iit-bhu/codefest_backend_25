import { TransactionalEmailsApi } from "@getbrevo/brevo";
import { beforeEach, vi } from "vitest";

vi.mock("@getbrevo/brevo", async (importOriginal) => {
  const brevo = await importOriginal();
  class TestTransactionalEmailsApi extends brevo.TransactionalEmailsApi {}
  TestTransactionalEmailsApi.prototype.sendTransacEmail = vi.fn();

  return { ...brevo, TransactionalEmailsApi: TestTransactionalEmailsApi };
});

export const sendTransacEmail =
  TransactionalEmailsApi.prototype.sendTransacEmail;

beforeEach(() => {
  sendTransacEmail.mockReset();
  sendTransacEmail.mockResolvedValue({ messageId: "test-message" });
});
