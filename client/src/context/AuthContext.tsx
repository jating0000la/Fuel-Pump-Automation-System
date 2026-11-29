import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppPage, AuthUser, UserRole } from '@pump/shared';
import { fetchCurrentUser, login as loginApi } from '../services/api';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  hasRole: (...roles: UserRole[]) => boolean;
  hasPageAccess: (page: AppPage) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('pump_auth_token');
    if (!token) {
      setLoading(false);
      return;
    }
    fetchCurrentUser()
      .then(setUser)
      .catch(() => localStorage.removeItem('pump_auth_token'))
      .finally(() => setLoading(false));
  }, []);

  async function login(username: string, password: string) {
    const response = await loginApi({ username, password });
    localStorage.setItem('pump_auth_token', response.token);
    setUser(response.user);
  }

  function logout() {
    localStorage.removeItem('pump_auth_token');
    setUser(null);
  }

  function hasRole(...roles: UserRole[]) {
    return user ? roles.includes(user.role) : false;
  }

  function hasPageAccess(page: AppPage) {
    return user?.role === 'admin' || Boolean(user?.permissions?.includes(page));
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, hasRole, hasPageAccess }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
