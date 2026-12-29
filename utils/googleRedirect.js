import { frontendUrl } from "../config/constants.js";

export function googleRedirect(path, params, returnTo) {
  const location = new URL(path, frontendUrl);
  location.search = new URLSearchParams(params);
  if (typeof returnTo === "string" && returnTo) {
    // The client validates this route before navigating. The OAuth redirect
    // itself always uses the configured frontend origin.
    location.searchParams.set("returnTo", returnTo);
  }
  return location.href;
}
