// The logged-in user, from API-03 getUser (05 §0.2). Roles drive what the screens offer
// (05 §0.3 役割の判定: PM or system administrator).
import { useQueryClient } from '@tanstack/react-query';
import { isUnauthorized } from './errors';
import { getGetUserQueryKey, useGetUser } from './generated/endpoints';
import type { Me, MeResponse } from './generated/model';

/** Store API-01's / API-04's answer as the current user, without asking API-03 again. */
export function useSignedIn() {
  const queryClient = useQueryClient();
  return (data: MeResponse) => queryClient.setQueryData(getGetUserQueryKey(), data);
}

export function useAuth() {
  const query = useGetUser({ query: { retry: false } });
  const signedOut = isUnauthorized(query.error);
  return {
    user: query.data && !signedOut ? query.data.user : null,
    /** Still asking API-03 whether the login state is valid. */
    checking: query.isPending,
    /** API-03 failed for a reason other than 401 (E-STATE-ERROR). */
    failed: !!query.error && !signedOut,
  };
}

/** The logged-in user, for screens inside AppLayout (which shows them only once logged in). */
export function useMe(): Me {
  const { user } = useAuth();
  if (!user) throw new Error('not logged in');
  return user;
}

export const isPm = (u: Me) => u.isPm;
export const isAdmin = (u: Me) => u.isAdmin;
