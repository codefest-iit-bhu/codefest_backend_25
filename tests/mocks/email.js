import { vi } from "vitest";

vi.mock("@getbrevo/brevo", () => {
  class TransactionalEmailsApi {
    setApiKey() {}

    async sendTransacEmail() {
      return { messageId: "test-message" };
    }
  }

  return {
    TransactionalEmailsApi,
    TransactionalEmailsApiApiKeys: {
      apiKey: "apiKey",
    },
  };
});
