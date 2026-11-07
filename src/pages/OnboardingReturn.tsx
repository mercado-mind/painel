import { useEffect, useState } from "react";
import { ONB_TOKEN_KEY } from "./OnboardingSteps";

/** Volta do login do Mercado Livre: devolve o cliente ao link do onboarding, com o resultado. */
export default function OnboardingReturn() {
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const ml = new URLSearchParams(window.location.search).get("ml") || "error";
    let token: string | null = null;
    try { token = localStorage.getItem(ONB_TOKEN_KEY); } catch { /* sem storage */ }
    if (token && /^[A-Za-z0-9_-]{8,64}$/.test(token)) window.location.replace(`/cadastro-cliente/${encodeURIComponent(token)}?ml=${encodeURIComponent(ml)}`);
    else setLost(true);
  }, []);
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F3F6FB] px-4 text-center text-[#081226]">
      {lost ? <div><p className="text-lg font-extrabold">Mercado Livre: retorno recebido</p><p className="mt-2 text-[#4A5873]">Abra de novo o link que você recebeu no WhatsApp para ver as próximas etapas.</p></div>
        : <p className="text-[#4A5873]">Voltando para o seu cadastro…</p>}
    </div>
  );
}
