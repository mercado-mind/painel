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
    staleTime: 30 * 1000, // 30 segundos de cache para permitir atualizações mais rápidas
    gcTime: 30 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: true, // Habilitado para garantir dados frescos ao trocar de aba
  });
};
