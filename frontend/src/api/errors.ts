// Errors every screen handles the same way (05 §0.6).
// - 401 E-UNAUTHORIZED from any API call: the login state is gone, so forget everything cached
//   and go to S-01 (R-01-5, AC-01-4, AC-01-6)
// - 403 E-PASSWORD-CHANGE-REQUIRED: still on a temporary password, go to S-02 (R-03-3). S-02 asks
//   API-03 again when it opens, so a cached user from before a reissue is replaced
import { MutationCache, QueryCache, QueryClient, type Query } from '@tanstack/react-query';
import { ApiError } from './fetcher';

/** E-STATE-ERROR (03): the wording for any failure a screen has no specific message for. */
export const stateErrorMessage = '読み込めませんでした。通信状態を確かめて、もう一度お試しください。';

export const isForbidden = (error: unknown) => error instanceof ApiError && error.code === 'E-FORBIDDEN';

export const isUnauthorized = (error: unknown) =>
  error instanceof ApiError && error.code === 'E-UNAUTHORIZED';

export const isPasswordChangeRequired = (error: unknown) =>
  error instanceof ApiError && error.code === 'E-PASSWORD-CHANGE-REQUIRED';

export function createQueryClient(toLogin: () => void, toPassword: () => void): QueryClient {
  const signOut = (failed?: Query<unknown, unknown, unknown, readonly unknown[]>) => {
    // The failing query keeps its 401 (API-03's tells the layout the user is signed out).
    queryClient.removeQueries({ predicate: (query) => query !== failed });
    toLogin();
  };
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (isUnauthorized(error)) signOut(query);
        else if (isPasswordChangeRequired(error)) toPassword();
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        if (isUnauthorized(error)) signOut();
        else if (isPasswordChangeRequired(error)) toPassword();
      },
    }),
  });
  return queryClient;
}
