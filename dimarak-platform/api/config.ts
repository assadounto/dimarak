export const mode = process.env.AUTH_MODE === "oidc" ? "oidc" : "demo";
export const origin = (
  process.env.PUBLIC_ORIGIN || "http://127.0.0.1:3040"
).replace(/\/$/, "");
export const callback = `${origin}/api/auth/oidc/callback`;
export const secureCookie =
  process.env.COOKIE_SECURE === "true" || origin.startsWith("https:");
export const cookieName = "dimarak_session";
export const oidcCookie = "dimarak_oidc_state";
export const socialProviders = (process.env.OIDC_SOCIAL_PROVIDERS || "")
  .split(",")
  .map((value) => value.trim())
  .filter((value) => value === "google" || value === "github");
export const safeReturn = (value?: string): string =>
  value?.startsWith("/") &&
  !value.startsWith("//") &&
  !value.includes("\\") &&
  !/[\r\n]/.test(value)
    ? value
    : "/";
