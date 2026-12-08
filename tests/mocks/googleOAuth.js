import passport from "passport";
import { afterEach, beforeAll } from "vitest";

function oauth2() {
  const strategy = passport._strategy("google");

  if (!strategy?._oauth2) {
    throw new Error("Google OAuth strategy is not registered");
  }

  return strategy._oauth2;
}

function blockGoogleNetwork() {
  const client = oauth2();

  client.getOAuthAccessToken = (_code, _params, callback) => {
    callback(new Error("Google token request was not mocked"));
  };

  client.get = (_url, _accessToken, callback) => {
    callback(new Error("Google profile request was not mocked"));
  };
}

export function installGoogleNetworkGuard() {
  beforeAll(() => {
    blockGoogleNetwork();
  });

  afterEach(() => {
    blockGoogleNetwork();
  });
}

export function mockGoogleProfile({ email, name }) {
  const client = oauth2();

  client.getOAuthAccessToken = (_code, _params, callback) => {
    callback(null, "test-access-token", "test-google-refresh", {
      token_type: "Bearer",
      expires_in: 3600,
    });
  };

  client.get = (_url, _accessToken, callback) => {
    callback(
      null,
      JSON.stringify({
        sub: `google-${email}`,
        name,
        email,
        email_verified: true,
      }),
      { statusCode: 200 }
    );
  };
}

export function mockGoogleTokenFailure() {
  const client = oauth2();

  client.getOAuthAccessToken = (_code, _params, callback) => {
    const error = new Error("invalid_grant");
    error.statusCode = 400;
    error.data = JSON.stringify({
      error: "invalid_grant",
      error_description: "Bad code",
    });
    callback(error);
  };
}
