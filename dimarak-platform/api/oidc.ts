import * as oidc from "openid-client";
import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Database } from "./database.js";
import { callback, origin, safeReturn, socialProviders } from "./config.js";

export class IdentityProvider {
  private configuration?: Promise<oidc.Configuration>;
  constructor(private readonly db: Database) {}

  private client() {
    if (!this.configuration) {
      const issuer = process.env.OIDC_ISSUER;
      const clientId = process.env.OIDC_CLIENT_ID;
      if (!issuer || !clientId)
        throw new ServiceUnavailableException(
          "Configure the Dimarak identity provider.",
        );
      const url = new URL(issuer);
      const local = ["127.0.0.1", "localhost"].includes(url.hostname);
      if (url.protocol !== "https:" && !local)
        throw new Error("The OIDC issuer must use HTTPS.");
      const secret = process.env.OIDC_CLIENT_SECRET;
      this.configuration = oidc.discovery(
        url,
        clientId,
        secret ? { client_secret: secret } : undefined,
        secret ? oidc.ClientSecretBasic(secret) : oidc.None(),
        local ? { execute: [oidc.allowInsecureRequests] } : undefined,
      );
      this.configuration.catch(() => {
        this.configuration = undefined;
      });
    }
    return this.configuration;
  }

  async begin(returnPath?: string, provider?: string) {
    if (provider && !socialProviders.some((configured) => configured === provider))
      throw new BadRequestException("This sign-in provider is not configured.");
    const config = await this.client();
    const state = oidc.randomState(),
      nonce = oidc.randomNonce(),
      verifier = oidc.randomPKCECodeVerifier();
    await this.db.query("DELETE FROM oidc_flows WHERE expires_at <= now()");
    await this.db.query(
      "INSERT INTO oidc_flows(state,nonce,verifier,return_path,expires_at) VALUES($1,$2,$3,$4,now()+interval '10 minutes')",
      [state, nonce, verifier, safeReturn(returnPath)],
    );
    const url = oidc.buildAuthorizationUrl(config, {
      redirect_uri: callback,
      scope: "openid profile email",
      response_type: "code",
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: "S256",
      ...(provider ? { kc_idp_hint: provider } : {}),
    });
    return { state, url: url.href };
  }

  async finish(requestUrl: string, cookieState?: string) {
    const url = new URL(requestUrl, origin);
    const state = url.searchParams.get("state");
    if (!state || state !== cookieState)
      throw new BadRequestException(
        "Invalid authentication session. Start sign-in again.",
      );
    const [flow] = await this.db.query<{
      state: string;
      nonce: string;
      verifier: string;
      return_path: string;
    }>(
      "DELETE FROM oidc_flows WHERE state=$1 AND expires_at>now() RETURNING *",
      [state],
    );
    if (!flow)
      throw new BadRequestException("Authentication session has expired.");
    const config = await this.client();
    const tokens = await oidc.authorizationCodeGrant(config, url, {
      pkceCodeVerifier: flow.verifier,
      expectedState: flow.state,
      expectedNonce: flow.nonce,
      idTokenExpected: true,
    });
    const claims = tokens.claims();
    if (
      !claims?.sub ||
      typeof claims.email !== "string" ||
      claims.email_verified !== true
    )
      throw new BadRequestException("A verified email address is required.");
    return {
      issuer: config.serverMetadata().issuer,
      subject: claims.sub,
      email: claims.email.toLowerCase(),
      name:
        typeof claims.name === "string"
          ? claims.name
          : claims.email.split("@")[0],
      returnPath: flow.return_path,
    };
  }

  async logoutUrl() {
    const config = await this.client();
    if (!config.serverMetadata().end_session_endpoint) return origin;
    return oidc.buildEndSessionUrl(config, {
      client_id: process.env.OIDC_CLIENT_ID!,
      post_logout_redirect_uri: `${origin}/`,
    }).href;
  }
}
