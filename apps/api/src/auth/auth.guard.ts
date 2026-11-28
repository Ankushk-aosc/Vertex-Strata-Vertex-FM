import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { Errors } from '../core/errors';
import { ApiClientService, CLIENT_CREDENTIALS } from './api-client.service';
import { IdentityService } from './identity.service';
import { JwtVerifier } from './jwt-verifier';
import { MFA_EXEMPT, STEP_UP_MFA, mfaDecision } from './mfa';
import { IS_PUBLIC } from './public.decorator';

const BEARER = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/;

/**
 * Global guard (APP_GUARD): every route needs a valid access token unless marked @Public().
 * Sets request.principal; nothing downstream trusts a client-supplied tenant or role.
 * Routes marked @ClientCredentials() take an integration's client-credentials token (resolved by ApiClientService);
 * every other route takes a user's token. Neither kind of token works on the other kind of route.
 * User tokens then pass the MFA rules (P0-05, ./mfa.ts): staff need MFA evidence, step-up routes need fresh MFA.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: JwtVerifier,
    private readonly identity: IdentityService,
    private readonly apiClients: ApiClientService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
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
    const clientRoute = this.reflector.getAllAndOverride<boolean>(CLIENT_CREDENTIALS, [context.getHandler(), context.getClass()]);
    if (clientRoute) {
      req.principal = await this.apiClients.resolve(claims);
      return true;
    }
    req.principal = await this.identity.resolve(claims);
    const targets = [context.getHandler(), context.getClass()];
    const route = {
      exempt: this.reflector.getAllAndOverride<boolean>(MFA_EXEMPT, targets) === true,
      stepUp: this.reflector.getAllAndOverride<boolean>(STEP_UP_MFA, targets) === true,
    };
    const refusal = mfaDecision(req.principal, route, this.config.MFA_ENFORCEMENT);
    if (refusal) throw refusal;
    return true;
  }
}
