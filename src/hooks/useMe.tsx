import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

export const useMe = (enabled: boolean = true) => {
  return useQuery({
    queryKey: ["authMe"],
    queryFn: async () => {
      const sessionStr = localStorage.getItem("mm_session");
      if (!sessionStr) {
        const error: any = new Error("Sem sessão");
        error.status = 401;
        throw error;
      }
      return apiGet("/api/auth/me");
    },
    enabled,
    staleTime: 30 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: (failureCount, error: any) => error?.status >= 500 && failureCount < 1,
    refetchOnWindowFocus: true,
  });
};
