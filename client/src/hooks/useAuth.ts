import { useState, useEffect, useCallback } from 'react';
import { User } from '../types';
import { SERVER_URL } from '../lib/constants';

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
}

let sharedAuthState: AuthState = {
  user: null,
  loading: true,
  error: null,
};

let initialFetchStarted = false;
const authListeners = new Set<(state: AuthState) => void>();

function setSharedAuthState(updater: Partial<AuthState> | ((prev: AuthState) => AuthState)) {
  sharedAuthState = typeof updater === 'function'
    ? updater(sharedAuthState)
    : { ...sharedAuthState, ...updater };
  authListeners.forEach((listener) => listener(sharedAuthState));
}

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function fetchCurrentUser(): Promise<any> {
  try {
    setSharedAuthState({ loading: true });
    const res = await fetch(`${SERVER_URL}/api/auth/me`, {
      credentials: 'include',
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data?.error || `Failed to fetch profile (status: ${res.status})`);
    }
    if (!data) {
      throw new Error('Invalid response from server while checking authentication');
    }
    if (data.authenticated && data.user) {
      setSharedAuthState({ user: data.user, error: null, loading: false });
    } else {
      setSharedAuthState({
        user: data.user ? { ...data.user, isGuest: true } : null,
        error: null,
        loading: false,
      });
    }
    return data;
  } catch (err: any) {
    setSharedAuthState({
      error: err.message || 'Failed to check authentication',
      loading: false,
    });
    return null;
  }
}

export function useAuth() {
  const [state, setState] = useState<AuthState>(sharedAuthState);

  useEffect(() => {
    authListeners.add(setState);
    setState(sharedAuthState);
    if (!initialFetchStarted) {
      initialFetchStarted = true;
      fetchCurrentUser();
    }
    return () => {
      authListeners.delete(setState);
    };
  }, []);

  const refreshUser = useCallback(async () => {
    return fetchCurrentUser();
  }, []);

  const register = useCallback(async (data: {
    email: string;
    username: string;
    password: string;
    displayName?: string;
  }) => {
    setSharedAuthState({ error: null });
    const res = await fetch(`${SERVER_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });

    const resData = await parseJsonSafe(res);
    if (!res.ok) {
      const msg = resData?.error || `Registration failed (status: ${res.status})`;
      setSharedAuthState({ error: msg });
      throw new Error(msg);
    }

    setSharedAuthState({ user: resData?.user ?? null, error: null });
    return resData?.user;
  }, []);

  const login = useCallback(async (identifier: string, password: string) => {
    setSharedAuthState({ error: null });
    const res = await fetch(`${SERVER_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ identifier, password }),
    });

    const resData = await parseJsonSafe(res);
    if (!res.ok) {
      const msg = resData?.error || `Login failed (status: ${res.status})`;
      setSharedAuthState({ error: msg });
      throw new Error(msg);
    }

    setSharedAuthState({ user: resData?.user ?? null, error: null });
    return resData?.user;
  }, []);

  const logout = useCallback(async () => {
    setSharedAuthState({ error: null });
    try {
      await fetch(`${SERVER_URL}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Best-effort
    }
    // Refresh to obtain a new guest session
    await refreshUser();
  }, [refreshUser]);

  const updateProfile = useCallback(async (updates: {
    displayName?: string;
    username?: string;
    avatarUrl?: string | null;
  }) => {
    setSharedAuthState({ error: null });
    const res = await fetch(`${SERVER_URL}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(updates),
    });

    const resData = await parseJsonSafe(res);
    if (!res.ok) {
      const msg = resData?.error || `Profile update failed (status: ${res.status})`;
      setSharedAuthState({ error: msg });
      throw new Error(msg);
    }

    setSharedAuthState({ user: resData?.user ?? null, error: null });
    return resData?.user;
  }, []);

  const { user, loading, error } = state;

  return {
    user,
    loading,
    error,
    isAuthenticated: Boolean(user && !user.isGuest && user.email),
    isGuest: Boolean(!user || user.isGuest),
    refreshUser,
    register,
    login,
    logout,
    updateProfile,
  };
}
