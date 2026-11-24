import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { Errors } from '../core/errors';
import { IdentityService } from './identity.service';
import { JwtVerifier } from './jwt-verifier';
import { IS_PUBLIC } from './public.decorator';

const BEARER = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/;

/**
 * Global guard (APP_GUARD): every route needs a valid access token unless marked @Public().
 * Sets request.principal; nothing downstream trusts a client-supplied tenant or role.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: JwtVerifier,
    private readonly identity: IdentityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) return true;

    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const header = req.headers.authorization;
    if (!header) throw Errors.unauthenticated();
    const match = BEARER.exec(header);
    if (!match?.[1]) throw Errors.unauthenticated('Use the Authorization: Bearer scheme', true);

    const claims = await this.verifier.verify(match[1]);
    req.principal = await this.identity.resolve(claims);
    return true;
  }
}
