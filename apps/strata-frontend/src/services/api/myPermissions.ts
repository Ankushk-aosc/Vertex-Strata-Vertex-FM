import { useEffect, useState } from 'react';
import { apiGet } from './vertexApi';

/**
 * The signed-in user's permissions from GET /me (FIX-10), used only to hide actions the API would refuse with 403.
 * The API still checks every request; this never grants anything. One request per page load, shared by every screen.
 */
let pending: Promise<ReadonlySet<string>> | null = null;

export function fetchMyPermissions(): Promise<ReadonlySet<string>> {
  if (!pending) {
    pending = apiGet<{ permissions?: unknown }>('/me')
      .then((me) => new Set(Array.isArray(me.permissions) ? me.permissions.filter((p): p is string => typeof p === 'string') : []))
      .catch((e) => {
        pending = null; // try again next time rather than keep a failure
        throw e;
      });
  }
  return pending;
}

/** For tests and after a tenant switch. */
export function resetMyPermissions(): void {
  pending = null;
}

/**
 * `can(permission)`: true only once /me has answered with that permission. While loading, or when /me fails, it is
 * false, so a money action is never offered to someone it has not been confirmed for.
 */
export function useCan(): { can: (permission: string) => boolean; loaded: boolean } {
  const [perms, setPerms] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    let active = true;
    fetchMyPermissions()
      .then((p) => active && setPerms(p))
      .catch(() => active && setPerms(new Set()));
    return () => {
      active = false;
    };
  }, []);
  return { can: (permission: string) => perms?.has(permission) ?? false, loaded: perms !== null };
}
