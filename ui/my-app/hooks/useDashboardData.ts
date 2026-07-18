import { useMemo } from "react";
import useSWR from "swr";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

/**
 * Hook to centralize dashboard data fetching client-side.
 * The backend API routes `/auth/profile`, `/accounts`, and `/positions`
 * are assumed to return JSON data.
 */
export function useDashboardData() {
  const { data: user, error: userError } = useSWR("/api/profile", fetcher);
  const { data: accounts, error: accountsError } = useSWR("/api/accounts", fetcher);
  const { data: positions, error: positionsError } = useSWR("/api/positions", fetcher);

  return useMemo(
    () => ({
      user,
      accounts: accounts || [],
      positions: positions || [],
      isLoading: !user && !userError && !accounts && !accountsError && !positions && !positionsError,
      error: userError || accountsError || positionsError,
    }),
    [user, userError, accounts, accountsError, positions, positionsError]
  );
}
