import { useEffect } from "react";
import { toast } from "@/hooks/use-toast";

const shown = new Map<string, number>();
const REPEAT_MS = 5 * 60_000;

/**
 * Avisos de busca em segundo plano viram a notificação branca do canto inferior direito
 * (a mesma do resto do painel), sem card amarelo e sem esconder os dados que já estão na tela.
 * O mesmo aviso não se repete por 5 minutos.
 */
export function useWarningToasts(warnings: string[] | undefined | null) {
  const key = (warnings || []).join("|");
  useEffect(() => {
    const now = Date.now();
    for (const w of warnings || []) {
      if (!w || now - (shown.get(w) || 0) < REPEAT_MS) continue;
      shown.set(w, now);
      const background = /segundo plano/i.test(w);
      toast({ title: background ? "Buscando dados novos" : "Aviso", description: w });
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
