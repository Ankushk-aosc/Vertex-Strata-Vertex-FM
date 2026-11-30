import { useEffect, useState } from 'react';
import { fetchMe } from '../api/vertexApi';
import { getSignedInUser } from './oidc';

/** GET /me (docs/07-api/OPENAPI.yaml), the fields the header uses. */
interface MeResponse {
  user?: { id?: string; name?: string; email?: string };
  tenant?: { id?: string; name?: string };
  roles?: Array<{ role?: string }>;
}

export interface SignedInUserView {
  name: string;
  email: string;
  roleLabel: string;
  initials: string;
  tenantName?: string;
}

/** "fm_manager" -> "FM Manager" */
export function roleLabel(role: string | undefined): string {
  if (!role) return '';
  return role
    .split('_')
    .map((w) => (['fm', 'ai'].includes(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

/** The signed-in user for the header: GET /me, falling back to the token's own name and email. */
export function useSignedInUser(): SignedInUserView | null {
  const [view, setView] = useState<SignedInUserView | null>(null);
  useEffect(() => {
    let active = true;
    (async () => {
      const fromToken = await getSignedInUser().catch(() => null);
      const me: MeResponse | null = await fetchMe().catch(() => null);
      if (!active) return;
      const name = me?.user?.name || fromToken?.name || me?.user?.email || fromToken?.email || '';
      if (!name) return;
      setView({
        name,
        email: me?.user?.email || fromToken?.email || '',
        roleLabel: (me?.roles ?? []).map((r) => roleLabel(r.role)).filter(Boolean).join(', '),
        initials: initialsOf(name),
        tenantName: me?.tenant?.name,
      });
    })();
    return () => {
      active = false;
    };
  }, []);
  return view;
}
