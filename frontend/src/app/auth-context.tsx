import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api, clearAuthTokens, setAuthTokens } from '../api/client';

export interface CurrentUser {
  id: string;
  email: string;
  display_name: string;
}
interface AuthState {
  user: CurrentUser | null;
  csrfToken: string;
  loading: boolean;
  setSession: (
    value: {
      user: CurrentUser;
      csrfToken: string;
      accessToken?: string;
    } | null,
  ) => void;
}
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [csrfToken, setCsrf] = useState('');
  const [loading, setLoading] = useState(true);
  const setSession = useCallback((
    value: {
      user: CurrentUser;
      csrfToken: string;
      accessToken?: string;
    } | null,
  ) => {
    setUser(value?.user ?? null);
    setCsrf(value?.csrfToken ?? '');
    if (!value) {
      clearAuthTokens();
    } else if (value.accessToken) {
      setAuthTokens(value.accessToken, value.csrfToken);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const handleExpired = () => setSession(null);
    window.addEventListener('studywell:auth-expired', handleExpired);

    api<{ user: CurrentUser; csrfToken: string }>('/api/auth/me')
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

  const value = useMemo(() => ({ user, csrfToken, loading, setSession }), [
    user,
    csrfToken,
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
