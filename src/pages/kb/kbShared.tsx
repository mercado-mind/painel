import { Fragment, ReactNode, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ExternalLink, Loader2, LogOut, PlayCircle, Settings2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { canEditKb, canReadKb, firstSectionHome, kbViewerKind, KB_PREFIX } from "@/lib/routeAccess";

/** Tela inicial do painel de cada perfil (botão "Voltar para o painel"). */
export function panelHome(role: string | null | undefined, extraAccess?: string[] | null): string {
  if (role === "cliente" || role === "cliente_saas" || role === "cliente_white_label") return "/overview";
  if (role === "admin") return "/admin-dashboard";
  if (role === "acessos") return firstSectionHome(extraAccess);
  return "/anuncios";
}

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

/** Logo oficial (Central › Marketing › Logo Mercado Mind), pintada na cor pedida (o PNG branco serve de máscara). */
export function MindMark({ color = BRAND.royal, size = 28 }: { color?: string; size?: number }) {
  const mask = "url(/kb/logo-mercado-mind.png) center / contain no-repeat";
  return <span aria-hidden="true" className="inline-block shrink-0" style={{ width: size, height: size, backgroundColor: color, WebkitMask: mask, mask }} />;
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
          <Link to={panelHome(role, roleData?.extra_access)} className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-sm font-bold ${dark ? "text-[#B8C4DE] hover:bg-[#1F3360] hover:text-white" : "border border-[#DCE4F3] text-[#0840A5] hover:bg-[#E6EEFF]"}`}>
            <ArrowLeft className="h-4 w-4" /> Voltar para o painel
          </Link>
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

/** Print ou vídeo de um passo (YouTube, Loom, Vimeo e Drive viram player). */
export function MediaView({ m }: { m: KbContentView["steps"][number]["media"][number] }) {
  if (m.kind === "image") {
    return (
      <figure className="m-0">
        {m.src ? <a href={m.src} target="_blank" rel="noreferrer"><img src={m.src} alt={m.caption || "Print do passo"} loading="lazy" className="w-full rounded-xl border border-[#DCE4F3] bg-[#EEF2F9] object-contain" /></a>
          : <div className="flex h-40 items-center justify-center rounded-xl bg-[#EEF2F9] text-sm text-[#4A5873]">Imagem indisponível</div>}
        {m.caption && <figcaption className="mt-1.5 text-[13px] text-[#4A5873]">{m.caption}</figcaption>}
      </figure>
    );
  }
  return (
    <figure className="m-0">
      {m.embed ? (
        <div className="relative w-full overflow-hidden rounded-xl bg-[#081226]" style={{ paddingTop: "56.25%" }}>
          <iframe src={m.embed} title={m.caption || "Vídeo do passo"} className="absolute inset-0 h-full w-full" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />
        </div>
      ) : (
        <a href={m.url} target="_blank" rel="noreferrer" className="flex h-40 flex-col items-center justify-center gap-2 rounded-xl bg-[#081226] text-sm font-semibold text-[#DCE6FF] hover:text-white">
          <PlayCircle className="h-10 w-10" /> Abrir o vídeo <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
      {m.caption && <figcaption className="mt-1.5 text-[13px] text-[#4A5873]">{m.caption}</figcaption>}
    </figure>
  );
}

/** Etapa do onboarding (aba Etapas): o que o cliente vê no link. */
export interface OnboardingStepView {
  id: string; kind: "ml" | "colaborador" | "custo" | "extra"; title: string; description: string; steps: string[];
  videoUrl?: string | null; videoEmbed: string | null; position?: number; updatedAt?: string; updatedBy?: string | null;
  settings?: StepSettingsView; resourceHref?: string | null;
  /** Aba Etapas: inativa some do link do cliente; fixa excluída não aparece mais. */
  active?: boolean; deleted?: boolean;
}

/** Botões da etapa (aba Etapas): texto do botão principal, botão de apoio e o que a planilha de custo aceita. */
export interface StepSettingsView {
  buttonLabel: string;
  resource: { mode: "padrao" | "arquivo" | "link" | "nenhum"; label: string; url: string | null; filePath: string | null; fileName: string | null };
  allowUpload: boolean; allowLink: boolean; allowLater: boolean;
}

/** Vídeo sempre na largura do conteúdo (16:9), nunca maior que o layout. */
export function StepVideo({ src, title }: { src: string; title: string }) {
  return (
    <div className="w-full max-w-full overflow-hidden rounded-xl border border-[#DCE4F3] bg-black">
      <div className="relative aspect-video w-full">
        <iframe src={src} title={title} className="absolute inset-0 h-full w-full" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen loading="lazy" />
      </div>
    </div>
  );
}

/** Passo a passo numerado + vídeo, igual no link do cliente e na prévia do editor. */
export function OnboardingGuideView({ step }: { step: Pick<OnboardingStepView, "title" | "steps" | "videoEmbed"> }) {
  return (
    <div className="mt-5 space-y-4">
      {step.videoEmbed && <StepVideo src={step.videoEmbed} title={`Vídeo: ${step.title}`} />}
      {step.steps.length > 0 && (
        <ol className="space-y-2.5">
          {step.steps.map((text, i) => (
            <li key={i} className="flex gap-3 text-[16px] leading-relaxed">
              <span className="w-5 shrink-0 font-extrabold text-[#0840A5]">{i + 1}.</span>
              <span className="min-w-0">{text}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
