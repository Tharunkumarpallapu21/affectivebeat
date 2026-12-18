import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../lib/api';
import type { GenrePreference, User } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  preferences: GenrePreference[];
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string) => Promise<void>;
  enterGuest: () => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshPreferences: () => Promise<void>;
  updateSettings: (patch: Partial<User>) => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [preferences, setPreferences] = useState<GenrePreference[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshPreferences = useCallback(async () => {
    if (!getStoredToken()) return;
    try {
      const data = await apiFetch<GenrePreference[]>('/api/auth/preferences');
      setPreferences(data);
    } catch {
      // ignore
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const u = await apiFetch<User>('/api/auth/me');
      setUser(u);
      await refreshPreferences();
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [refreshPreferences]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ access_token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.access_token);
    setUser(res.user);
    await refreshPreferences();
  };

  const register = async (email: string, username: string, password: string) => {
    const res = await apiFetch<{ access_token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, username, password }),
    });
    setStoredToken(res.access_token);
    setUser(res.user);
    await refreshPreferences();
  };

  const enterGuest = async () => {
    const res = await apiFetch<{ access_token: string; user: User }>('/api/auth/guest', { method: 'POST' });
    setStoredToken(res.access_token);
    setUser(res.user);
    await refreshPreferences();
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
    setPreferences([]);
  };

  const updateSettings = async (patch: Partial<User>) => {
    const u = await apiFetch<User>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setUser(u);
  };

  const deleteAccount = async () => {
    await apiFetch('/api/auth/me', { method: 'DELETE' });
    logout();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        preferences,
        login,
        register,
        enterGuest,
        logout,
        refreshUser,
        refreshPreferences,
        updateSettings,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
