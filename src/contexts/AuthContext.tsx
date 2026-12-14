import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthUser } from '../types';
import { apiFetch, setAuthToken } from '../services/api';

interface PublicBrand {
  school_name: string;
  app_name: string;
  logo_url: string;
  system_info: string;
  address?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  brand: PublicBrand;
  refreshBrand: () => Promise<void>;
  resetSessionForBackendSwitch: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  claimAdmin: (password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const DEFAULT_BRAND: PublicBrand = {
  school_name: 'Sekolah Islam Al-Jannah',
  app_name: 'Sistem Ujian Online Al-Jannah',
  logo_url: '/src/assets/images/aljannah_school_logo_1796105413648.jpg',
  system_info: 'Platform Asesmen Digital Terpadu untuk Pra Dasar, SD, SMP, dan SMA.',
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [brand, setBrand] = useState<PublicBrand>(DEFAULT_BRAND);

  const refreshBrand = useCallback(async () => {
    try {
      const data = await apiFetch<PublicBrand>('/api/public/school-profile');
      setBrand(data);
    } catch {
      // Keep default brand on transient failure
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await refreshBrand();
      try {
        const res = await apiFetch<{ user: AuthUser | null }>('/api/auth/me');
        if (active) setUser(res.user ?? null);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshBrand]);

  const login = async (identifier: string, password: string) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const claimAdmin = async (password: string) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
      setUser(null);
    }
  };

  const resetSessionForBackendSwitch = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    await refreshBrand();
  }, [refreshBrand]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        brand,
        refreshBrand,
        resetSessionForBackendSwitch,
        login,
        claimAdmin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider');
  return ctx;
}
