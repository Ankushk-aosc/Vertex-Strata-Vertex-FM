import { Inject, Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Errors } from '../core/errors';
import { KeycloakAuthGuard } from '../core/keycloak-auth';
import type { Principal } from '../core/request-context';
import { ZodPipe } from '../core/validation';

export const SCHEME_PERMISSIONS = Symbol('SCHEME_PERMISSIONS');
export const strataIdSchema = z.string().uuid().transform((value) => value.toLowerCase());

export const addressSchema = z.object({
  line1: z.string().optional(),
  line2: z.string().optional(),
  suburb: z.string().optional(),
  state: z.string().optional(),
  postcode: z.string().optional(),
  country: z.string().optional(),
}).strict();

type StrataPermission = 'strata.scheme.manage' | 'strata.scheme.read' | 'strata.lot.read' | 'strata.contact.manage' | 'strata.report.run' | 'strata.ledger.read';
type StrataScope = { schemeId?: string; lotId?: string; contactId?: string; ownershipId?: string };
const PERMISSION = Symbol('strata-route-permission');
type ScopeOptions = { schemeInQuery: true } | { schemeCollection: true };
export const RequireStrataPermission = (permission: StrataPermission, options?: ScopeOptions) =>
  SetMetadata(PERMISSION, { permission, ...options });

export type SchemeReadScope = 'all' | readonly string[];

declare module 'fastify' {
  interface FastifyRequest {
    strataSchemeReadScope?: SchemeReadScope;
  }
}

export interface SchemePermissions {
  /** Collection requests require permission over the entire collection in the supplied scope. */
  can(principal: Principal, permission: StrataPermission, scope: StrataScope): Promise<boolean>;
  /** Null denies the list request; an empty list represents a permitted request with no visible schemes. */
  readableSchemes(principal: Principal): Promise<SchemeReadScope | null>;
}

@Injectable()
export class StrataPermissionGuard implements CanActivate {
  constructor(
    @Inject(SCHEME_PERMISSIONS) private readonly permissions: SchemePermissions,
    private readonly reflector: Reflector,
    private readonly authentication: KeycloakAuthGuard,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.authentication.canActivate(context);
    const request = context.switchToHttp()
      .getRequest<FastifyRequest<{ Params: StrataScope; Querystring: { schemeId?: string } }>>();
    const { principal, params, query } = request;
    if (!principal) throw Errors.unauthenticated();
    const policy = this.reflector.getAllAndOverride<{
      permission: StrataPermission; schemeInQuery?: true; schemeCollection?: true;
    } | undefined>(PERMISSION, [
      context.getHandler(), context.getClass(),
    ]);
    if (!policy) throw Errors.forbidden();
    if (policy.schemeCollection) {
      const allowed = await this.permissions.readableSchemes(principal);
      if (allowed === null) throw Errors.forbidden();
      request.strataSchemeReadScope = allowed;
      return true;
    }
    const scope: StrataScope = {};
    const uuid = new ZodPipe(strataIdSchema);
    for (const key of ['schemeId', 'lotId', 'contactId', 'ownershipId'] as const) {
      if (params?.[key] !== undefined) scope[key] = uuid.transform(params[key]);
    }
    if (policy.schemeInQuery) scope.schemeId = uuid.transform(query?.schemeId);
    if (!(await this.permissions.can(principal, policy.permission, scope))) throw Errors.forbidden();
    return true;
  }
}
