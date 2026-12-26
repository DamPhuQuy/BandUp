import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { clearAuthTokens, refreshAccessToken } from '../api/client';
import type { CurrentUser } from '../types/common.types';

interface AuthState {
  user: CurrentUser | null;
  loading: boolean;
  setSession: (user: CurrentUser | null) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const setSession = useCallback((current: CurrentUser | null) => {
    setUser(current);
    if (!current) clearAuthTokens();
  }, []);

  useEffect(() => {
    let alive = true;
    const handleExpired = () => setSession(null);
    window.addEventListener('studywell:auth-expired', handleExpired);

    refreshAccessToken()
      .then((current) => {
        if (alive) setSession(current);
      })
      .catch(() => {
        if (alive) setSession(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      window.removeEventListener('studywell:auth-expired', handleExpired);
    };
  }, [setSession]);

  const value = useMemo(() => ({ user, loading, setSession }), [
    user,
    loading,
    setSession,
  ]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used within AuthProvider');
  return value;
}
