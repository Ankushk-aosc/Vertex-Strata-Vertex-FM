import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Errors } from '../core/errors';

/** Product-owned route areas of the shared API. Everything else (/me, /suppliers, /documents, ...) is shared. */
export const PRODUCT_ROUTE_PREFIXES = { strata: '/api/v1/strata', fm: '/api/v1/fm' } as const;
export type ApiProduct = keyof typeof PRODUCT_ROUTE_PREFIXES;

/** Which product owns a route template (e.g. '/api/v1/fm/assets/:id' → 'fm'); undefined for shared routes. */
export function productOfRoute(routeUrl: string | undefined): ApiProduct | undefined {
  if (!routeUrl) return undefined;
  return (Object.keys(PRODUCT_ROUTE_PREFIXES) as ApiProduct[]).find((p) => routeUrl === PRODUCT_ROUTE_PREFIXES[p] || routeUrl.startsWith(`${PRODUCT_ROUTE_PREFIXES[p]}/`));
}

/**
 * Global guard (after AuthGuard): a route under /strata or /fm needs the caller's tenant to license that product
 * (FT-SH-01: "FM API 403 PRODUCT_NOT_LICENSED"; docs/01-product/PRODUCT_MODEL.md tenant.products[]).
 * It is enforced on the API, not only in the apps, whichever domain the request comes from. Public routes
 * (webhooks) carry no principal and are not product-gated here.
 */
@Injectable()
export class ProductGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const product = productOfRoute(req.routeOptions.url);
    if (!product || !req.principal) return true;
    if (!(req.principal.products ?? []).includes(product)) throw Errors.productNotLicensed(product);
    return true;
  }
}
