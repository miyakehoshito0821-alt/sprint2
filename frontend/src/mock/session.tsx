import { createContext, useContext, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { User } from './types';

interface AuthState {
  user: User | null;
  setUser: (u: User | null) => void;
}

const AuthContext = createContext<AuthState | null>(null);

const KEY = 'mock-session-user';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(() => {
    try {
      const raw = sessionStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });
  const setUser = (u: User | null) => {
    setUserState(u);
    try {
      if (u) sessionStorage.setItem(KEY, JSON.stringify(u));
      else sessionStorage.removeItem(KEY);
    } catch {
      // sessionStorage unavailable: the mock still works for this tab
    }
  };
  return <AuthContext.Provider value={{ user, setUser }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('AuthProvider missing');
  return ctx;
}

export function useMe() {
  const { user } = useAuth();
  if (!user) throw new Error('not logged in');
  return user;
}

export const isPm = (u: User) => u.roles.includes('pm');
export const isAdmin = (u: User) => u.roles.includes('admin');

// Thin wrappers so screens read like they will with the generated client.
export function useMockQuery<T>(key: unknown[], fn: () => Promise<T>) {
  const { user } = useAuth();
  return useQuery({ queryKey: [...key, user?.id], queryFn: fn, retry: false });
}

export function useMockMutation<A, R>(fn: (args: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries() });
}
