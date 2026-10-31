// Errors every screen handles the same way (05 §0.6).
// - 401 E-UNAUTHORIZED from any API call: the login state is gone, so forget everything cached
//   and go to S-01 (R-01-5, AC-01-4, AC-01-6)
import { MutationCache, QueryCache, QueryClient, type Query } from '@tanstack/react-query';
import { ApiError } from './fetcher';

export const isUnauthorized = (error: unknown) =>
  error instanceof ApiError && error.code === 'E-UNAUTHORIZED';

export function createQueryClient(toLogin: () => void): QueryClient {
  const signOut = (failed?: Query<unknown, unknown, unknown, readonly unknown[]>) => {
    // The failing query keeps its 401 (API-03's tells the layout the user is signed out).
    queryClient.removeQueries({ predicate: (query) => query !== failed });
    toLogin();
  };
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (isUnauthorized(error)) signOut(query);
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        if (isUnauthorized(error)) signOut();
      },
    }),
  });
  return queryClient;
}
