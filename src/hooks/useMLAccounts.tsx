import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

interface MLAccount {
  owner_id: string;
  ml_user_id: string;
  ml_user_data: any;
  client_name?: string | null;
  tax_rate?: number | null;
  role?: string;
}

interface AccountsResponse {
  accounts: MLAccount[];
}

export const useMLAccounts = (enabled: boolean = true) => {
  return useQuery<AccountsResponse>({
    queryKey: ["mlAccounts"],
    queryFn: async () => {
      const sessionStr = localStorage.getItem('mm_session');
      if (!sessionStr) return { accounts: [] };
      return await apiRequest("/api/ml/accounts");
    },
    enabled,
    staleTime: 5 * 60 * 1000, // 5 minutos de cache
    gcTime: 10 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
};
