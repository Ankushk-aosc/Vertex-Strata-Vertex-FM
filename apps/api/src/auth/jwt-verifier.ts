import { Inject, Injectable } from '@nestjs/common';
import { type JWTPayload, createRemoteJWKSet, errors as joseErrors, jwtVerify } from 'jose';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { AppError, Errors } from '../core/errors';

const NETWORK_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH']);

/** The key set could not be fetched (network error, timeout or a non-200 JWKS response): the provider's fault, not the token's. */
function isProviderFailure(err: unknown): boolean {
  if (err instanceof joseErrors.JWKSTimeout) return true;
  const e = err as { code?: string; message?: string };
  if (e.code && NETWORK_CODES.has(e.code)) return true;
  return err instanceof joseErrors.JOSEError && /JSON Web Key Set HTTP response/.test(e.message ?? '');
}

/** Claims the API relies on (docs/04-shared-platform/IDENTITY_AND_AUTH.md). Roles in the token are ignored. */
export interface AccessTokenClaims extends JWTPayload {
  sub: string;
  /** Active tenant, from the Keycloak user attribute `tid`. */
  tid?: string;
  email?: string;
  email_verified?: boolean;
  /** Keycloak sets `typ: "Bearer"` on access tokens and `"ID"` on ID tokens. */
  typ?: string;
  /** Authentication Methods References (e.g. ['pwd', 'otp'] or ['sso']). */
  amr?: string[];
  /** Authentication Context Class Reference (e.g. 'aal2', 'urn:keycloak:acr:mfa'). */
  acr?: string;
  /** Unix timestamp (seconds) when the user last authenticated / completed MFA. */
  auth_time?: number;
  /** Keycloak identity provider alias when brokered from an external IdP (e.g. 'corp-idp'). */
  identity_provider?: string;
  idp?: string;
}

const MFA_AMR = new Set(['otp', 'mfa', 'hwk', 'swk', 'webauthn', 'totp']);
const STEP_UP_MAX_AGE_SECONDS = 900; // 15 minutes

/** True when the token came from a federated SSO identity provider rather than a local password. */
export function isSsoToken(claims: AccessTokenClaims): boolean {
  if (typeof claims.identity_provider === 'string' && claims.identity_provider.length > 0) return true;
  if (typeof claims.idp === 'string' && claims.idp.length > 0) return true;
  return Array.isArray(claims.amr) && claims.amr.includes('sso');
}

/** True when the token carries MFA evidence (amr otp/mfa/webauthn/..., or an MFA acr), of any age. */
export function hasMfa(claims: AccessTokenClaims): boolean {
  const hasAmr = Array.isArray(claims.amr) && claims.amr.some((m) => MFA_AMR.has(m));
  const hasAcr = typeof claims.acr === 'string' && /mfa|aal2|otp/i.test(claims.acr);
  return hasAmr || hasAcr;
}

/** True when the user authenticated within the step-up window (15 min). A token without auth_time is never fresh. */
export function isFreshAuth(claims: AccessTokenClaims, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  return typeof claims.auth_time === 'number' && nowSeconds - claims.auth_time <= STEP_UP_MAX_AGE_SECONDS;
}

/** True when the token carries MFA evidence within the step-up freshness window (15 min, auth_time required). */
export function hasStepUpMfa(claims: AccessTokenClaims, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  return hasMfa(claims) && isFreshAuth(claims, nowSeconds);
}

/**
 * Verifies Keycloak access tokens against the realm's JWKS: RS256 only (so `alg: none` and HMAC tricks fail),
 * issuer, audience `vertex-api`, expiry/not-before with 30 s clock tolerance, and token type.
 * Keys are cached for 10 minutes and refetched (at most every 30 s) when an unknown `kid` appears.
 */
@Injectable()
export class JwtVerifier {
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    const url = config.OIDC_JWKS_URL ?? `${config.OIDC_ISSUER}/protocol/openid-connect/certs`;
    this.jwks = createRemoteJWKSet(new URL(url), { cacheMaxAge: 600_000, cooldownDuration: 30_000, timeoutDuration: 5_000 });
  }

  async verify(token: string): Promise<AccessTokenClaims> {
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, this.jwks, {
        issuer: this.config.OIDC_ISSUER,
        audience: this.config.OIDC_AUDIENCE,
        algorithms: ['RS256'],
        clockTolerance: 30,
        requiredClaims: ['sub', 'exp', 'iat'],
      }));
    } catch (err) {
      if (isProviderFailure(err)) {
        throw new AppError(503, 'DEPENDENCY_UNAVAILABLE', { detail: 'The identity provider is unavailable', retryAfter: 5 });
      }
      throw Errors.unauthenticated(err instanceof joseErrors.JWTExpired ? 'The token has expired' : 'The token is invalid', true);
    }
    if (payload.typ !== undefined && payload.typ !== 'Bearer') throw Errors.unauthenticated('An access token is required', true);
    return payload as AccessTokenClaims;
  }
}
