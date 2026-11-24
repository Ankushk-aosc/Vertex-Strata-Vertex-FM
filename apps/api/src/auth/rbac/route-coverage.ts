import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import type { INestApplicationContext } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { IS_PUBLIC } from '../public.decorator';
import { PERMISSION } from './rbac';

export interface RouteInfo {
  controller: string;
  handler: string;
  method: string;
  path: string;
  permission?: string;
  isPublic: boolean;
}

/** Enumerates every Nest route with its @Permission / @Public metadata (API-PERM-01). */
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
      routes.push({
        controller: metatype.name,
        handler: name,
        method: RequestMethod[method as RequestMethod],
        path: `/${[base, path].flat().filter(Boolean).join('/')}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1'),
        permission: reflector.getAllAndOverride(PERMISSION, [handler, metatype]),
        isPublic: Boolean(reflector.getAllAndOverride(IS_PUBLIC, [handler, metatype])),
      });
    }
  }
  return routes;
}

export const unguardedRoutes = (app: INestApplicationContext) => listRoutes(app).filter((r) => !r.isPublic && !r.permission);
