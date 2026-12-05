import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

interface MLAccount {
  owner_id: string;
  ml_user_id: string;
  ml_user_data: any;
  client_name?: string | null;
  tax_rate?: number | null;
  role?: string;
  is_active?: boolean;
  refresh_fail_count?: number;
  contract_value?: number;
  format_contrat?: string;
  data_inicio?: string;
  data_conclusao?: string;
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
      const data = await apiRequest("/api/ml/accounts");
      
      // Se for funcionário, filtrar somente roles 'cliente'
      const role = localStorage.getItem('mm_role'); // Ou usar useAuth se preferir, mas como queryFn não é hook, pegamos do local
      if (role === 'funcionario' && data?.accounts) {
        data.accounts = data.accounts.filter((acc: any) => acc.role === 'cliente');
      }
      return data;
    },
    enabled,
    staleTime: 30 * 1000, // 30 segundos — necessário para detectar conexão recém-feita
    gcTime: 5 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: true, // Ao voltar ao painel após OAuth, refaz a query automaticamente
  });
};
