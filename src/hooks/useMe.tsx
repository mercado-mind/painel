import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

export const useMe = (enabled: boolean = true) => {
  return useQuery({
    queryKey: ["authMe"],
    queryFn: async () => {
      const sessionStr = localStorage.getItem('mm_session');
      if (!sessionStr) throw new Error("Sem sessão");
      return await apiGet('/api/auth/me');
    },
    enabled,
    staleTime: 10 * 60 * 1000, // 10 minutos de cache absoluto
    gcTime: 30 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false, // Impede de chamar a API só porque você clicou na aba
  });
};
