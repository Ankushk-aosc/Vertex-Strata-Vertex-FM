import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config';
import { APP_CONFIG } from './config.module';
import { TenantTransaction } from './database';
import { Errors } from './errors';

const identity = z.object({ sub: z.string().min(1), tid: z.string().uuid(), mid: z.string().uuid() });

@Injectable()
export class KeycloakAuthGuard implements CanActivate {
  private keys?: ReturnType<typeof import('jose')['createRemoteJWKSet']>;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly transactions: TenantTransaction,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const authorization = request.headers.authorization;
    // Routes that require authentication reject requests without a principal.
    if (authorization === undefined) return true;
    const bearer = /^Bearer (\S+)$/i.exec(authorization)?.[1];
    if (!bearer || bearer.length > 16_384) throw Errors.unauthenticated();
    const claims = await this.verify(bearer);
    const tenantId = claims.tid.toLowerCase();
    const membershipId = claims.mid.toLowerCase();
    const member = await this.transactions.run((tx) => tx.selectFrom('platform.memberships as member')
      .innerJoin('platform.users as account', 'account.id', 'member.user_id')
      .innerJoin('platform.tenants as tenant', 'tenant.id', 'member.tenant_id')
      .select('account.id as actorId')
      .where('member.id', '=', membershipId).where('member.tenant_id', '=', tenantId)
      .where('member.status', '=', 'active').where('account.status', '=', 'active').where('tenant.status', '=', 'active')
      .where('account.kc_subject', '=', claims.sub).executeTakeFirst(), { tenantId });
    if (!member) throw Errors.unauthenticated();
    request.principal = { actorId: member.actorId, tenantId, membershipId, actorType: 'user' };
    return true;
  }

  private async verify(token: string) {
    const issuer = this.config.OIDC_ISSUER.replace(/\/$/, '');
    const url = new URL(`${issuer}/protocol/openid-connect/certs`);
    if (url.protocol !== 'https:' && !(this.config.NODE_ENV !== 'production' && url.protocol === 'http:')) {
      throw new Error('OIDC_ISSUER must use HTTPS in production');
    }
    const { createRemoteJWKSet, jwtVerify } = await import('jose');
    this.keys ??= createRemoteJWKSet(url, { cacheMaxAge: 600_000, timeoutDuration: 5_000 });
    try {
      const { payload } = await jwtVerify(token, this.keys, {
        issuer, audience: this.config.OIDC_AUDIENCE, algorithms: ['RS256'], requiredClaims: ['sub', 'exp'],
      });
      return identity.parse(payload);
    } catch {
      throw Errors.unauthenticated('Invalid or expired access token');
    }
  }
}
