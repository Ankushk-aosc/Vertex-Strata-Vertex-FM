/**
 * QA-D02: POST /identity/api-clients/verify is @Public (the client-credentials guard resolves only active clients),
 * so it verified the bearer token in the handler, after the body pipe: an anonymous call with a bad body got 422 with
 * the field rules instead of 401. Guards run before pipes, so this guard verifies the token first (signature, issuer,
 * audience, expiry) and leaves the claims on the request for the handler.
 */
import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Errors } from '../core/errors';
import { type AccessTokenClaims, JwtVerifier } from './jwt-verifier';

export const BEARER_CLAIMS = Symbol('bearerClaims');
export type WithBearerClaims = { [BEARER_CLAIMS]?: AccessTokenClaims };

@Injectable()
export class BearerTokenGuard implements CanActivate {
  constructor(private readonly verifier: JwtVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined> } & WithBearerClaims>();
    const header = req.headers.authorization;
    const token = /^Bearer\s+(\S+)$/i.exec(typeof header === 'string' ? header : '')?.[1];
    if (!token) throw Errors.unauthenticated('A client-credentials token is required', true);
    req[BEARER_CLAIMS] = await this.verifier.verify(token);
    return true;
  }
}
