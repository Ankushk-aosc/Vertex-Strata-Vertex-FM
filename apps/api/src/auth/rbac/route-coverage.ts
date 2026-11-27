import { RequestMethod } from '@nestjs/common';
import { HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import type { INestApplicationContext } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { IDEMPOTENT } from '../../core/idempotency';
import { type ObjectFields, ZodPipe, objectFields } from '../../core/validation';
import { IS_PUBLIC } from '../public.decorator';
import { PERMISSION } from './rbac';

export interface RouteInfo {
  controller: string;
  handler: string;
  method: string;
  path: string;
  permission?: string;
  isPublic: boolean;
  /** The default success status: @HttpCode() if set, else 201 for POST and 200 otherwise (Nest's rule). */
  status: number;
  /** @Idempotent(): the route requires an Idempotency-Key header. */
  idempotent: boolean;
  /** Fields of the whole-body `@Body(new ZodPipe(schema))`, when the route validates its body that way. */
  body?: ObjectFields;
  /** Fields of the whole-query `@Query(new ZodPipe(schema))`, when the route validates its query that way. */
  query?: ObjectFields;
}

/** The fields validated by a whole-body or whole-query ZodPipe parameter of a handler. */
function validatedFields(metatype: object, name: string, type: RouteParamtypes): ObjectFields | undefined {
  const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, metatype, name) ?? {}) as Record<string, { data?: unknown; pipes?: unknown[] }>;
  for (const [key, arg] of Object.entries(args)) {
    if (Number(key.split(':')[0]) !== type || arg.data !== undefined) continue;
    const pipe = (arg.pipes ?? []).find((p): p is ZodPipe<unknown> => p instanceof ZodPipe);
    if (pipe) return objectFields(pipe.schema);
  }
  return undefined;
}

/** Enumerates every Nest route with its @Permission / @Public metadata (API-PERM-01) and contract metadata (C5). */
export function listRoutes(app: INestApplicationContext): RouteInfo[] {
  const discovery = app.get(DiscoveryService);
  const scanner = app.get(MetadataScanner);
  const reflector = app.get(Reflector);
  const routes: RouteInfo[] = [];
  for (const wrapper of discovery.getControllers()) {
    const { instance, metatype } = wrapper;
    if (!instance || !metatype) continue;
    const proto = Object.getPrototypeOf(instance);
    const base = Reflect.getMetadata(PATH_METADATA, metatype) ?? '';
    for (const name of scanner.getAllMethodNames(proto)) {
      const handler = proto[name];
      const method = Reflect.getMetadata(METHOD_METADATA, handler);
      if (method === undefined) continue;
      const path = Reflect.getMetadata(PATH_METADATA, handler) ?? '';
      const explicit = Reflect.getMetadata(HTTP_CODE_METADATA, handler) as number | undefined;
      routes.push({
        controller: metatype.name,
        handler: name,
        method: RequestMethod[method as RequestMethod],
        status: explicit ?? (method === RequestMethod.POST ? 201 : 200),
        idempotent: Boolean(Reflect.getMetadata(IDEMPOTENT, handler)),
        body: validatedFields(metatype, name, RouteParamtypes.BODY),
        query: validatedFields(metatype, name, RouteParamtypes.QUERY),
        path: `/${[base, path].flat().filter(Boolean).join('/')}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1'),
        permission: reflector.getAllAndOverride(PERMISSION, [handler, metatype]),
        isPublic: Boolean(reflector.getAllAndOverride(IS_PUBLIC, [handler, metatype])),
      });
    }
  }
  return routes;
}

export const unguardedRoutes = (app: INestApplicationContext) => listRoutes(app).filter((r) => !r.isPublic && !r.permission);
