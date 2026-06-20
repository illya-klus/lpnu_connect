/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiJson, setUnauthorizedHandler } from '../lib/api';
import type { Profile, Role } from '../types/api';

const TOKEN_KEY = 'lpnu_token';

export interface RegisterProfileInput {
  name: string;
  faculty: string;
  dept?: string | null;
  course: number;
  group: string;
  bio?: string | null;
}

export interface ProfileUpdateInput {
  name: string;
  faculty: string;
  dept?: string | null;
  course: number;
  group: string;
  bio?: string | null;
  interests: string[];
  avatar_url?: string | null;
  telegram?: string | null;
  phone?: string | null;
  show_contacts: boolean;
}

interface AuthContextType {
  profile: Profile | null;
  loading: boolean;
  isAuthenticated: boolean;
  role: Role | null;
  isAdmin: boolean;
  isModerator: boolean;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    email: string,
    password: string,
    profile: RegisterProfileInput,
  ) => Promise<void>;
  bootstrapEmptyDatabase: () => Promise<{ inserted: boolean; message: string }>;
  runFullSeed: (wipe: boolean) => Promise<{ message: string; stdout_tail?: string }>;
  updateProfile: (body: ProfileUpdateInput) => Promise<Profile>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

function storeToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return setUnauthorizedHandler(() => {
      setProfile(null);
      setLoading(false);
    });
  }, []);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    return getStoredToken();
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    apiJson<Profile>('/auth/me', { token })
      .then(setProfile)
      .catch(() => {
        clearToken();
        setProfile(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    setLoading(true);
    try {
      const res = await apiJson<{ access_token: string; profile: Profile }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      storeToken(res.access_token);
      setProfile(res.profile);
    } finally {
      setLoading(false);
    }
  }, []);

  const registerWithEmail = useCallback(
    async (email: string, password: string, body: RegisterProfileInput) => {
      setLoading(true);
      try {
        await apiJson('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            name: body.name,
            faculty: body.faculty,
            dept: body.dept ?? null,
            course: body.course,
            group: body.group,
            bio: body.bio ?? null,
            interests: [] as string[],
            telegram: null as string | null,
            phone: null as string | null,
            show_contacts: false,
          }),
        });
        const res = await apiJson<{ access_token: string; profile: Profile }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        storeToken(res.access_token);
        setProfile(res.profile);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const bootstrapEmptyDatabase = useCallback(async () => {
    const secret = import.meta.env.VITE_DEV_AUTH_SECRET as string | undefined;
    if (!secret) throw new Error('VITE_DEV_AUTH_SECRET is not set');
    return apiJson<{ inserted: boolean; message: string }>('/auth/bootstrap-empty-db', {
      method: 'POST',
      headers: { 'X-Dev-Auth': secret },
    });
  }, []);

  const runFullSeed = useCallback(
    async (wipe: boolean) => {
      const token = await getIdToken();
      if (!token) throw new Error('Not signed in');
      const q = wipe ? '?wipe=true' : '';
      return apiJson<{ message: string; stdout_tail?: string }>(`/admin/run-full-seed${q}`, {
        method: 'POST',
        token,
      });
    },
    [getIdToken],
  );

  const updateProfile = useCallback(
    async (body: ProfileUpdateInput) => {
      const token = await getIdToken();
      if (!token) throw new Error('Not signed in');
      const updated = await apiJson<Profile>('/users/me', {
        method: 'PATCH',
        token,
        body: JSON.stringify(body),
      });
      setProfile(updated);
      return updated;
    },
    [getIdToken],
  );

  const logout = useCallback(async () => {
    clearToken();
    setProfile(null);
  }, []);

  const role = profile?.role ?? null;
  const value = useMemo(
    () => ({
      profile,
      loading,
      isAuthenticated: !!profile,
      role,
      isAdmin: role === 'admin',
      isModerator: role === 'moderator' || role === 'admin',
      loginWithEmail,
      registerWithEmail,
      bootstrapEmptyDatabase,
      runFullSeed,
      updateProfile,
      logout,
      getIdToken,
    }),
    [
      profile,
      loading,
      role,
      loginWithEmail,
      registerWithEmail,
      bootstrapEmptyDatabase,
      runFullSeed,
      updateProfile,
      logout,
      getIdToken,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
