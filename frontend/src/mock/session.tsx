// The login state comes from the API (API-03 getUser, 05 §0.2). Screens not yet moved to the
// generated client still read the mock fixtures by the mock user ids, so until task 25 useMe() hands
// them the mock user with the same e-mail address, carrying the real name, roles and
// mustChangePassword.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isUnauthorized } from '../api/errors';
import { getGetUserQueryKey, useGetUser } from '../api/generated/endpoints';
import type { Me, MeResponse } from '../api/generated/model';
import { users as mockUsers } from './fixtures';
import type { User } from './types';

export function toScreenUser(me: Me): User {
  const mock = mockUsers.find((u) => u.email === me.email);
  const roles: User['roles'] = [...(me.isPm ? (['pm'] as const) : []), ...(me.isAdmin ? (['admin'] as const) : [])];
  return {
    ...(mock ?? { id: me.id, email: me.email, active: true, callNames: [] }),
    name: me.name,
    roles,
    mustChangePassword: me.mustChangePassword,
  };
}

/** Store API-01's / API-04's answer as the current user, without asking API-03 again. */
export function useSignedIn() {
  const queryClient = useQueryClient();
  return (data: MeResponse) => queryClient.setQueryData(getGetUserQueryKey(), data);
}

export function useAuth() {
  const query = useGetUser({ query: { retry: false } });
  const signedOut = isUnauthorized(query.error);
  const user = query.data && !signedOut ? toScreenUser(query.data.user) : null;
  return {
    user,
    /** Still asking API-03 whether the login state is valid. */
    checking: query.isPending,
    /** API-03 failed for a reason other than 401 (E-STATE-ERROR). */
    failed: !!query.error && !signedOut,
  };
}

/** The logged-in user as the API knows it (real ids), for screens on the generated client. */
export function useApiMe(): Me {
  const query = useGetUser({ query: { retry: false } });
  if (!query.data) throw new Error('not logged in');
  return query.data.user;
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
