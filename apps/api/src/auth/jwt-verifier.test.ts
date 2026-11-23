import { SignJWT, generateKeyPair } from 'jose';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config';
import type { AppError } from '../core/errors';
import { JwtVerifier } from './jwt-verifier';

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
