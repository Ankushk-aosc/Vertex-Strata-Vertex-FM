import React, { createContext, useContext, useState } from 'react';
import { User, Role } from '../types/common';
import { mockCurrentUser } from '../lib/mockData';

interface AuthContextType {
  user: User;
  setUser: (user: User) => void;
  switchRole: (role: Role) => void;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User>(mockCurrentUser);

  const switchRole = (role: Role) => {
    setUser((prev) => ({
      ...prev,
      role,
      name:
        role === 's_mgr'
          ? 'Sarah Jenkins (Strata Mgr)'
          : role === 's_acct'
          ? 'Michael Chang (Accountant)'
          : role === 'fm_mgr'
          ? 'Dave Vance (FM Mgr)'
          : role === 'technician'
          ? 'Tom Bradley (Lead Tech)'
          : role === 'committee'
          ? 'David Thorne (Treasurer)'
          : role === 'owner'
          ? 'Elena Rostova (Owner)'
          : 'Sarah Jenkins',
    }));
  };

  const hasPermission = (perm: string): boolean => {
    if (user.permissions.includes('*')) return true;
    return user.permissions.includes(perm);
  };

  return (
    <AuthContext.Provider value={{ user, setUser, switchRole, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
