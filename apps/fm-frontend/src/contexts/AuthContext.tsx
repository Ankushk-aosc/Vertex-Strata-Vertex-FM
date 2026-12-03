import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { problemText } from '../lib/apiClient';
import { fetchMe, type MeRole } from '../lib/meApi';
import { getAccessToken } from '../lib/oidc';

/** The signed-in user from GET /me. Roles and permissions come from the API; the UI never invents them. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  tenantId: string;
  membershipId: string | null;
  roles: MeRole[];
  permissions: string[];
}

interface AuthContextType {
  /** Null until GET /me has answered (or when it fails). */
  user: AuthUser | null;
  /** False until /me confirms the permission. The API still checks every request. */
  hasPermission: (permission: string) => boolean;
  loaded: boolean;
  error: string | null;
}

interface Internal extends AuthContextType {
  ensureLoaded: () => void;
}

const AuthContext = createContext<Internal | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const ensureLoaded = useCallback(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      if (!(await getAccessToken().catch(() => null))) {
        started.current = false;
        return;
      }
      try {
        const me = await fetchMe();
        setUser(
          me.user
            ? { id: me.user.id, email: me.user.email, name: me.user.name, tenantId: me.tenant?.id ?? '', membershipId: me.membershipId, roles: me.roles, permissions: me.permissions }
            : null,
        );
        setLoaded(true);
      } catch (e) {
        started.current = false;
        setError(problemText(e, 'Your account could not be loaded.'));
      }
    })();
  }, []);

  const hasPermission = useCallback((perm: string) => !!user?.permissions.includes(perm), [user]);
  const value = useMemo<Internal>(() => ({ user, hasPermission, loaded, error, ensureLoaded }), [user, hasPermission, loaded, error, ensureLoaded]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  const { ensureLoaded } = context;
  useEffect(() => ensureLoaded(), [ensureLoaded]);
  return context;
};
