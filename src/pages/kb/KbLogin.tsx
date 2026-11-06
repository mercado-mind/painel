import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { canReadKb } from "@/lib/routeAccess";
import { KB_PREFIX, MindMark } from "./kbShared";

const API_BASE_URL = import.meta.env.PROD
  ? (import.meta.env.VITE_API_URL || "")
  : (import.meta.env.VITE_API_URL_HOMOLOGACAO_2 || import.meta.env.VITE_API_URL || "http://localhost:3000");

/** /base-de-conhecimento/login: o mesmo e-mail e senha do painel. Entram o time e os clientes ativos. */
export default function KbLogin() {
  const { login, role, roleData, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next")?.startsWith(KB_PREFIX) ? params.get("next")! : KB_PREFIX;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!authLoading && role && canReadKb(role, roleData)) navigate(next, { replace: true });
  }, [authLoading, role, roleData, navigate, next]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 429) throw new Error("Muitas tentativas. Tente de novo em 1 minuto.");
        throw new Error(data.error || "E-mail ou senha inválidos.");
      }
      if (!canReadKb(data.roleData?.role, data.roleData)) throw new Error("Seu acesso à Base de Conhecimento não está liberado. Fale com o seu consultor.");
      login({ session: data.session, user: data.user, roleData: data.roleData });
      navigate(next, { replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível entrar.");
      setSending(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-wrap bg-[#F3F6FB] text-[#081836]">
      <section className="flex min-h-[320px] flex-[1_1_520px] flex-col justify-between gap-10 bg-[#0840A5] px-8 py-12 text-white sm:px-16 sm:py-16">
        <div className="flex items-center gap-3 text-xl font-extrabold"><MindMark color="#FFFFFF" size={34} /> Mercado Mind</div>
        <div>
          <span className="inline-block rounded-full border-2 border-[#A9C1FF] px-4 py-1.5 text-xs font-bold tracking-[0.18em] text-[#A9C1FF]">BASE DE CONHECIMENTO</span>
          <h1 className="mt-5 max-w-xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">O passo a passo do Mercado Livre, do jeito Mercado Mind.</h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-[#DCE6FF]">Anúncios, preço, Full, promoções e publicidade explicados passo a passo, com prints e vídeos de cada etapa.</p>
        </div>
        <p className="text-sm text-[#DCE6FF]">Chegou agora? Comece pela trilha “Comece por aqui” assim que entrar.</p>
      </section>
      <section className="flex flex-[1_1_460px] items-center justify-center px-6 py-12">
        <form onSubmit={submit} className="w-full max-w-[420px] rounded-2xl border border-[#DCE4F3] bg-white p-8 shadow-[0_10px_30px_rgba(8,24,54,.06)] sm:p-10">
          <h2 className="text-3xl font-extrabold tracking-tight">Entrar</h2>
          <p className="mb-7 mt-2 text-[15px] leading-relaxed text-[#4A5873]">Use o mesmo e-mail e senha que você já usa no painel.</p>
          <label htmlFor="kb-email" className="mb-1.5 block text-sm font-bold">E-mail</label>
          <input id="kb-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seunome@mercadomind.com.br"
            className="mb-4 h-12 w-full rounded-lg border-[1.5px] border-[#DCE4F3] px-3.5 text-[15px] outline-none focus:border-[#0840A5]" />
          <label htmlFor="kb-senha" className="mb-1.5 block text-sm font-bold">Senha</label>
          <div className="relative">
            <input id="kb-senha" type={show ? "text" : "password"} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
              className="h-12 w-full rounded-lg border-[1.5px] border-[#DCE4F3] px-3.5 pr-12 text-[15px] outline-none focus:border-[#0840A5]" />
            <button type="button" aria-label={show ? "Esconder senha" : "Mostrar senha"} onClick={() => setShow(!show)} className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center text-[#4A5873]">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="mb-6 mt-2.5 flex justify-end"><Link to="/forgot-password" className="text-sm font-semibold text-[#0840A5] hover:underline">Esqueci a senha</Link></div>
          <button type="submit" disabled={sending} className="flex h-[50px] w-full items-center justify-center gap-2 rounded-lg bg-[#0840A5] text-base font-bold text-white hover:bg-[#062F7A] disabled:opacity-70">
            {sending && <Loader2 className="h-4 w-4 animate-spin" />} Entrar na base
          </button>
          <p className="mt-5 text-center text-[13px] leading-relaxed text-[#4A5873]">Acesso para o time Mercado Mind e para clientes ativos.</p>
        </form>
      </section>
    </div>
  );
}
