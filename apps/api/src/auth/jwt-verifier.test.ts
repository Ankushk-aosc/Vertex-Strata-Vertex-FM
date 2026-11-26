import { SignJWT, generateKeyPair } from 'jose';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config';
import type { AppError } from '../core/errors';
import { JwtVerifier, hasStepUpMfa, isSsoToken } from './jwt-verifier';
import { TENANT_TRANSITIONS } from '../platform/tenants/tenants.service';

describe('JwtVerifier', () => {
  it('reports an unreachable identity provider as 503 DEPENDENCY_UNAVAILABLE, not 401', async () => {
    const config = loadConfig({ NODE_ENV: 'test', OIDC_JWKS_URL: 'http://127.0.0.1:9/certs' });
    const { privateKey } = await generateKeyPair('RS256');
    const token = await new SignJWT({ typ: 'Bearer' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k' })
      .setSubject('s')
      .setIssuer(config.OIDC_ISSUER)
      .setAudience(config.OIDC_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
    const err = (await new JwtVerifier(config).verify(token).then(() => null, (e: AppError) => e)) as AppError;
    expect(err).toMatchObject({ status: 503, code: 'DEPENDENCY_UNAVAILABLE' });
  });

  it('rejects a malformed token as 401 without contacting the identity provider', async () => {
    const config = loadConfig({ NODE_ENV: 'test', OIDC_JWKS_URL: 'http://127.0.0.1:9/certs' });
    const err = (await new JwtVerifier(config).verify('not.a.jwt').then(() => null, (e: AppError) => e)) as AppError;
    expect(err).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
  });
});

describe('SSO and Step-Up MFA helpers', () => {
  it('detects federated SSO tokens via identity_provider, idp, or amr', () => {
    expect(isSsoToken({ sub: 'u1' })).toBe(false);
    expect(isSsoToken({ sub: 'u1', identity_provider: 'corp-idp' })).toBe(true);
    expect(isSsoToken({ sub: 'u1', idp: 'entra' })).toBe(true);
    expect(isSsoToken({ sub: 'u1', amr: ['sso'] })).toBe(true);
  });

  it('requires fresh MFA evidence for step-up MFA', () => {
    const now = 1_700_000_000;
    expect(hasStepUpMfa({ sub: 'u1', amr: ['pwd'] }, now)).toBe(false);
    expect(hasStepUpMfa({ sub: 'u1', amr: ['pwd', 'otp'], auth_time: now - 60 }, now)).toBe(true);
    expect(hasStepUpMfa({ sub: 'u1', amr: ['pwd', 'otp'], auth_time: now - 1000 }, now)).toBe(false);
    expect(hasStepUpMfa({ sub: 'u1', acr: 'aal2', auth_time: now - 10 }, now)).toBe(true);
  });

  it('enforces valid tenant lifecycle transitions', () => {
    expect(TENANT_TRANSITIONS.provisioning).toEqual(['active', 'suspended']);
    expect(TENANT_TRANSITIONS.active).toEqual(['suspended', 'offboarding']);
    expect(TENANT_TRANSITIONS.offboarding).toEqual(['deleted']);
    expect(TENANT_TRANSITIONS.deleted).toEqual([]);
  });
});
