import { Fragment, ReactNode, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Loader2, LogOut, Settings2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { canEditKb, canReadKb, kbViewerKind, KB_PREFIX } from "@/lib/routeAccess";

export { KB_PREFIX };

export interface KbMediaView { kind: "image" | "video"; path?: string; url?: string; caption?: string; src?: string | null; embed?: string | null }
export interface KbStepView { id: string; title: string; body: string; tip: string; mistake: string; media: KbMediaView[] }
export type KbAudience = "operacional" | "clientes" | "todos";
export const AUDIENCE_LABEL: Record<KbAudience, string> = { operacional: "Só o time", clientes: "Clientes", todos: "Time e clientes" };
export interface KbContentView {
  audience: KbAudience;
  title: string; summary: string; categoryId: string | null; executor: string; minutes: number | null; trailPosition: number | null;
  prerequisites: string[]; warning: string; steps: KbStepView[];
}
export interface KbCategory { id: string; name: string; position: number; count?: number }

export const BRAND = {
  royal: "#0840A5", navy: "#081226", ice: "#F3F6FB", line: "#DCE4F3", muted: "#4A5873", tint: "#E6EEFF", sky: "#A9C1FF",
};

export const dateBr = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "MM";

export function MindMark({ color = BRAND.royal, size = 28 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M18 32H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4h-6" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M18 10l8 8-8 8-8-8z" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
      <circle cx="18" cy="10" r="3.2" fill={color} /><circle cx="10" cy="18" r="3.2" fill={color} /><circle cx="26" cy="18" r="3.2" fill={color} />
    </svg>
  );
}

/** Texto do passo: linhas, listas "1." e "-", citações ">" e **negrito**. Sem HTML: nada do texto vira código na página. */
export function RichText({ text, className = "" }: { text: string; className?: string }) {
  const inline = (line: string) =>
    line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong>
        : part.startsWith("`") && part.endsWith("`") ? <code key={i} className="rounded bg-slate-100 px-1 text-[0.92em]">{part.slice(1, -1)}</code>
          : <Fragment key={i}>{part}</Fragment>);
  const lines = text.split("\n");
  return (
    <div className={`space-y-1.5 ${className}`}>
      {lines.map((raw, i) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <div key={i} className="h-1.5" />;
        const num = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
        if (num) return <div key={i} className="flex gap-2"><span className="min-w-[1.4em] font-bold text-[#0840A5]">{num[1]}.</span><span>{inline(num[2])}</span></div>;
        const bullet = line.match(/^(\s*)[-*•]\s+(.*)$/);
        if (bullet) return <div key={i} className="flex gap-2" style={{ paddingLeft: bullet[1].length ? 18 : 0 }}><span className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-[#0840A5]" /><span>{inline(bullet[2])}</span></div>;
        if (/^>\s?/.test(line)) return <div key={i} className="border-l-2 border-[#A9C1FF] pl-3 text-slate-600">{inline(line.replace(/^>\s?/, ""))}</div>;
        const h = line.match(/^#{1,6}\s+(.*)$/);
        if (h) return <p key={i} className="pt-1 font-bold">{inline(h[1])}</p>;
        return <p key={i}>{inline(line)}</p>;
      })}
    </div>
  );
}

export function KbLoading() {
  return <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-[#0840A5]" aria-label="Carregando" /></div>;
}
export function KbError({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : "Não foi possível carregar.";
  return <div className="mx-auto mt-10 max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{msg}</div>;
}

/** Área da Base de Conhecimento: exige login do time interno; "editor" exige admin ou função Processos. */
export function KbShell({ children, editor = false, search }: { children: ReactNode; editor?: boolean; search?: ReactNode }) {
  const { role, roleData, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const readable = canReadKb(role, roleData);
  const isClient = kbViewerKind(role, roleData) === "cliente";
  const editable = canEditKb(role, roleData);

  useEffect(() => {
    if (!loading && !role) navigate(`${KB_PREFIX}/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
  }, [loading, role, navigate, location.pathname, location.search]);

  if (loading || !role) return <div className="min-h-screen bg-[#F3F6FB]"><KbLoading /></div>;
  if (!readable || (editor && !editable)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F6FB] p-6">
        <div className="max-w-md rounded-2xl border border-[#DCE4F3] bg-white p-8 text-center">
          <MindMark size={40} />
          <h1 className="mt-4 text-xl font-extrabold text-[#081836]">{readable ? (isClient ? "Esta área é da equipe Mercado Mind" : "Só quem tem a função Processos cadastra") : "Seu acesso não está liberado"}</h1>
          <p className="mt-2 text-sm text-slate-600">{readable ? (isClient ? "Volte para a base para ver os passo a passos." : "Peça ao admin para liberar a função Processos na Gestão de usuários.") : "A Base de Conhecimento é para o time e para clientes ativos da Mercado Mind. Fale com o seu consultor."}</p>
          <Link to={readable ? KB_PREFIX : `${KB_PREFIX}/login`} className="mt-5 inline-flex min-h-[44px] items-center rounded-lg bg-[#0840A5] px-5 font-bold text-white">{readable ? "Voltar para a base" : "Entrar"}</Link>
        </div>
      </div>
    );
  }

  const name: string = roleData?.user_name || roleData?.name || (isClient ? "Cliente Mercado Mind" : "Time Mercado Mind");
  const dark = editor;
  return (
    <div className="min-h-screen bg-[#F3F6FB] text-[#081836]">
      <header className={`flex flex-wrap items-center gap-x-5 gap-y-3 border-b px-4 py-3 sm:px-8 ${dark ? "border-[#1F3360] bg-[#081226] text-white" : "border-[#DCE4F3] bg-white"}`}>
        <Link to={KB_PREFIX} className={`flex items-center gap-2.5 text-lg font-extrabold ${dark ? "text-white" : "text-[#0840A5]"}`}>
          <MindMark color={dark ? "#FFFFFF" : BRAND.royal} />
          <span>Mercado Mind</span>
          <span className={`border-l pl-2.5 text-sm font-semibold ${dark ? "border-[#1F3360] text-[#B8C4DE]" : "border-[#DCE4F3] text-[#4A5873]"}`}>Base de Conhecimento</span>
          {dark && <span className="rounded-full bg-[#A9C1FF] px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-[#081226]">GERENCIAR</span>}
        </Link>
        {search && <div className="order-last w-full sm:order-none sm:w-auto sm:flex-1 sm:max-w-xl">{search}</div>}
        <div className="ml-auto flex items-center gap-2">
          {editable && !editor && (
            <Link to={`${KB_PREFIX}/gerenciar`} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCE4F3] px-3 text-sm font-bold text-[#0840A5] hover:bg-[#E6EEFF]">
              <Settings2 className="h-4 w-4" /> Gerenciar processos
            </Link>
          )}
          {editor && <Link to={KB_PREFIX} className="inline-flex min-h-[40px] items-center rounded-lg px-3 text-sm font-semibold text-[#B8C4DE] hover:text-white">Ver a base</Link>}
          <div className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${dark ? "bg-white text-[#081226]" : "bg-[#0840A5] text-white"}`}>{initials(name)}</div>
          <div className="hidden leading-tight sm:block">
            <div className="text-sm font-bold">{name}</div>
            <div className={`text-xs ${dark ? "text-[#B8C4DE]" : "text-[#4A5873]"}`}>{editable ? "Função: Processos" : isClient ? "Cliente Mercado Mind" : "Time Mercado Mind"}</div>
          </div>
          <button type="button" aria-label="Sair" onClick={() => { signOut(); navigate(`${KB_PREFIX}/login`); }} className={`ml-1 flex h-10 w-10 items-center justify-center rounded-lg ${dark ? "text-[#B8C4DE] hover:bg-[#1F3360]" : "text-[#4A5873] hover:bg-[#F3F6FB]"}`}>
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>
      {children}
    </div>
  );
}
