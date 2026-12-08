import { vi } from "vitest";

vi.mock("@getbrevo/brevo", () => {
  class TransactionalEmailsApi {
    setApiKey() {}

    async sendTransacEmail() {
      return { messageId: "test-message" };
    }
  }

  class SendSmtpEmail {}

  return {
    TransactionalEmailsApi,
    TransactionalEmailsApiApiKeys: {
      apiKey: "apiKey",
    },
    SendSmtpEmail,
  };
});
