import { ChangeEvent, useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, ChevronRight, Download, ExternalLink, FileSpreadsheet, Link2, Loader2, ShoppingBag, Upload, UserPlus } from "lucide-react";
import { BRAND, MindMark, OnboardingGuideView, OnboardingStepView, StepSettingsView } from "./kb/kbShared";

const API_BASE_URL = import.meta.env.VITE_API_URL_HOMOLOGACAO_2 || import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "" : "http://localhost:3000");
export const ONB_TOKEN_KEY = "mm_onb_token";

type StepKey = "ml" | "colaborador" | "custo";
interface StepsData {
  storeName: string | null;
  responsibleName: string | null;
  panelEmail: string | null;
  steps: {
    ml: { done: boolean; connected?: boolean; nickname: string | null; syncRequestedAt?: string | null; syncStatus?: string | null; syncProgress?: number | null; syncMessage?: string | null };
    colaborador: { invitedAt: string | null; confirmedAt: string | null };
    custo: { sentAt: string | null; fileName: string | null; url: string | null; laterAt: string | null };
  };
  /** Etapas na ordem da aba Etapas (Base de Conhecimento), com passo a passo e vídeo. */
  flow: Array<OnboardingStepView & { doneAt: string | null }>;
  progress: { done: number; total: number; complete: boolean };
}

const ML_RETURN: Record<string, { ok: boolean; text: string }> = {
  success: { ok: true, text: "Mercado Livre conectado! Agora toque em Sincronizar meus anúncios." },
  duplicate: { ok: false, text: "Essa conta do Mercado Livre já está ligada a outro cadastro. Fale com o nosso time no WhatsApp." },
  failed: { ok: false, text: "Não deu certo conectar o Mercado Livre. Tente de novo." },
  failed_missing_params: { ok: false, text: "O Mercado Livre não confirmou a conexão. Tente de novo." },
  failed_exchange: { ok: false, text: "O Mercado Livre recusou a conexão. Tente de novo em alguns minutos." },
  error: { ok: false, text: "Algo deu errado ao conectar o Mercado Livre. Tente de novo." },
};

const COST_TEMPLATE = "﻿SKU;Nome do produto;Custo do produto (R$);Custo da embalagem (R$);Observação\nEX-001;Exemplo: Garrafa térmica 500 ml;32,90;1,50;Apague esta linha\n";

const dateBr = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${API_BASE_URL}/api/client-onboarding/forms/${path}`, { cache: "no-store", ...init });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Não foi possível concluir. Tente de novo.");
  return data;
}

export default function OnboardingSteps({ token, justSubmitted }: { token: string; justSubmitted: boolean }) {
  const [data, setData] = useState<StepsData | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [sheetUrl, setSheetUrl] = useState("");

  const t = encodeURIComponent(token);
  const load = useCallback(async () => {
    try { setData(await call(`${t}/etapas`)); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "Erro inesperado"); }
  }, [t]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ml = params.get("ml");
    if (ml) {
      setNotice(ML_RETURN[ml] || ML_RETURN.error);
      setOpen("ml");
      window.history.replaceState(null, "", window.location.pathname);
    }
    void load();
  }, [load]);

  // Sincronização em andamento: atualiza sozinho a cada 4 s (mesma leitura do painel), até terminar.
  const syncing = !!data?.steps.ml.syncRequestedAt && (data?.steps.ml.syncStatus === "syncing" || data?.steps.ml.syncStatus === "queued");
  useEffect(() => {
    if (!syncing) return;
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 4000);
    return () => window.clearInterval(timer);
  }, [syncing, load]);

  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true); setNotice(null);
    try { await fn(); await load(); after?.(); } catch (e) { setNotice({ ok: false, text: e instanceof Error ? e.message : "Erro inesperado" }); } finally { setBusy(false); }
  };

  const connectMl = () => act(async () => {
    const { url } = await call(`${t}/etapas/mercado-livre`, { method: "POST" });
    try { localStorage.setItem(ONB_TOKEN_KEY, token); } catch { /* sem storage: o retorno pede o link de novo */ }
    window.location.href = url;
  });
  const goNext = (fromKey: string) => {
    const keys = (data?.flow || []).map((f) => (f.kind === "extra" ? `extra:${f.id}` : f.kind));
    const next = keys[keys.indexOf(fromKey) + 1];
    setOpen(next || null);
    window.scrollTo(0, 0);
  };
  const [syncClicked, setSyncClicked] = useState(false);
  const startSync = () => { setSyncClicked(true); return act(() => call(`${t}/etapas/sincronizar`, { method: "POST" }), () => {
    goNext("ml");
    setNotice({ ok: true, text: "Sincronização iniciada! Ela roda em segundo plano, pode seguir para a próxima etapa." });
  }).finally(() => setSyncClicked(false)); };
  const extraDone = (id: string) => act(() => call(`${t}/etapas/extra/${encodeURIComponent(id)}`, { method: "POST" }), () => setOpen(null));
  const invited = () => act(() => call(`${t}/etapas/colaborador`, { method: "POST" }), () => setOpen(null));
  const sendCost = (body: FormData) => act(() => call(`${t}/etapas/custo`, { method: "POST", body }), () => { setOpen(null); setSheetUrl(""); });
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) { setNotice({ ok: false, text: "O arquivo pode ter no máximo 4 MB. Se for maior, envie o link do Google Planilhas." }); return; }
    const fd = new FormData(); fd.append("file", file); void sendCost(fd);
  };
  const sendUrl = () => { const fd = new FormData(); fd.append("url", sheetUrl.trim()); void sendCost(fd); };
  const later = () => { const fd = new FormData(); fd.append("later", "true"); void sendCost(fd); };
  const downloadTemplate = () => {
    const blob = new Blob([COST_TEMPLATE], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "planilha-de-custo-mercado-mind.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  if (!data) {
    return (
      <Page>
        {error ? <div className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-6 text-center"><p className="text-lg font-extrabold">Link indisponível</p><p className="mt-2 text-[#4A5873]">{error}</p></div>
          : <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-[#0840A5]" aria-label="Carregando" /></div>}
      </Page>
    );
  }

  const s = data.steps;
  const ICONS: Record<OnboardingStepView["kind"], JSX.Element> = {
    ml: <ShoppingBag className="h-5 w-5" />, colaborador: <UserPlus className="h-5 w-5" />, custo: <FileSpreadsheet className="h-5 w-5" />, extra: <Check className="h-5 w-5" />,
  };
  const status = (f: StepsData["flow"][number]): { state: "done" | "wait" | "todo"; stateText: string } => {
    if (f.kind === "ml" && s.ml.done && s.ml.syncStatus === "syncing") return { state: "wait", stateText: `Sincronizando seus anúncios · ${Math.min(99, Math.max(1, s.ml.syncProgress || 1))}%` };
    if (f.kind === "ml" && s.ml.done && s.ml.syncStatus === "error") return { state: "wait", stateText: "Conectado · a sincronização não terminou" };
    if (f.kind === "ml") return s.ml.done ? { state: "done", stateText: `Conectado e sincronizado${s.ml.nickname ? ` · ${s.ml.nickname}` : ""}` }
      : (s.ml.connected ?? s.ml.done) ? { state: "wait", stateText: "Conectado · falta sincronizar" } : { state: "todo", stateText: "Pendente" };
    if (f.kind === "colaborador") return s.colaborador.confirmedAt ? { state: "done", stateText: "Acesso confirmado" } : s.colaborador.invitedAt ? { state: "wait", stateText: "Convite enviado · o time vai confirmar" } : { state: "todo", stateText: "Pendente" };
    if (f.kind === "custo") return s.custo.sentAt ? { state: "done", stateText: `Enviada${s.custo.fileName ? ` · ${s.custo.fileName}` : ""}` } : s.custo.laterAt ? { state: "wait", stateText: "Você vai enviar depois" } : { state: "todo", stateText: "Pendente" };
    return f.doneAt ? { state: "done", stateText: `Feito em ${dateBr(f.doneAt)}` } : { state: "todo", stateText: "Pendente" };
  };
  const items = (data.flow || []).map((f, i) => ({
    key: f.kind === "extra" ? `extra:${f.id}` : f.kind, n: i + 2, title: f.title, desc: f.description || "Siga o passo a passo.", icon: ICONS[f.kind], step: f, ...status(f),
  }));
  const pct = Math.round((data.progress.done / data.progress.total) * 100);
  const Notice = notice ? <div role="status" className={`mb-4 rounded-xl px-4 py-3 text-[15px] ${notice.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>{notice.text}</div> : null;

  const openItem = open ? items.find((i) => i.key === open) : undefined;
  if (open && openItem) {
    const item = openItem;
    const extra = item.step.kind === "extra" ? item.step : undefined;
    const cfg = item.step.settings || DEFAULT_STEP_SETTINGS[item.step.kind];
    return (
      <Page>
        <button type="button" onClick={() => { setOpen(null); setNotice(null); }} className="mb-4 flex min-h-[44px] items-center gap-1.5 text-[15px] font-semibold text-[#0840A5]"><ArrowLeft className="h-4 w-4" /> Voltar para as etapas</button>
        {Notice}
        <div className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-5 sm:p-7">
          <p className="text-sm font-bold text-[#0840A5]">Etapa {item.n} de {data.progress.total}</p>
          <h1 className="mt-1 text-2xl font-extrabold">{item.title}</h1>
          {item.step.description && <p className="mt-2 text-[15px] leading-relaxed text-[#4A5873]">{item.step.description}</p>}
          <OnboardingGuideView step={item.step} />

          <div className="mt-6 space-y-4 border-t border-[#DCE4F3] pt-5">
            {/* Botão de apoio da etapa (aba Etapas): arquivo ou link. O "modelo padrão" fica na planilha de custo, abaixo. */}
            {cfg.resource.mode !== "nenhum" && cfg.resource.mode !== "padrao" && item.step.resourceHref && (
              <a href={item.step.resourceHref} target="_blank" rel="noopener noreferrer" className="flex min-h-[44px] items-center gap-2 rounded-lg border-[1.5px] border-[#DCE4F3] bg-white px-4 text-[15px] font-semibold">
                {cfg.resource.mode === "link" ? <ExternalLink className="h-4 w-4" /> : <Download className="h-4 w-4" />} {cfg.resource.label}
              </a>
            )}
            {extra && (extra.doneAt
              ? <Done text={item.stateText} />
              : <Primary busy={busy} onClick={() => extraDone(extra.id)}>{cfg.buttonLabel}</Primary>)}

            {open === "ml" && (!(s.ml.connected ?? s.ml.done)
              ? <Primary busy={busy} onClick={connectMl}>{cfg.buttonLabel}</Primary>
              : !s.ml.syncRequestedAt && !syncClicked
                ? (
                  <div className="space-y-3">
                    <Done text={`Conectado${s.ml.nickname ? ` · ${s.ml.nickname}` : ""}`} />
                    <Primary busy={busy} onClick={startSync}>Sincronizar meus anúncios</Primary>
                    <p className="text-center text-xs text-[#4A5873]">Roda em segundo plano: você já segue para a próxima etapa.</p>
                  </div>
                )
                : (
                  <div className="space-y-2">
                    <Done text={`Conectado${s.ml.nickname ? ` · ${s.ml.nickname}` : ""}`} />
                    <SyncProgress queued={!s.ml.syncRequestedAt} status={s.ml.syncStatus} progress={s.ml.syncProgress} />
                  </div>
                ))}

            {open === "colaborador" && (s.colaborador.invitedAt
              ? <Done text={item.stateText} wait={!s.colaborador.confirmedAt} />
              : <Primary busy={busy} onClick={invited}>{cfg.buttonLabel}</Primary>)}

            {open === "custo" && (
              <div className="space-y-4">
                {s.custo.sentAt && <Done text={item.stateText} />}
                {cfg.resource.mode === "padrao" && (
                  <button type="button" onClick={downloadTemplate} className="flex min-h-[44px] items-center gap-2 rounded-lg border-[1.5px] border-[#DCE4F3] bg-white px-4 text-[15px] font-semibold"><Download className="h-4 w-4" /> {cfg.resource.label}</button>
                )}
                {cfg.allowUpload && (<>
                <label className={`flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0840A5] px-5 text-[16px] font-bold text-white hover:bg-[#06348A] ${busy ? "pointer-events-none opacity-60" : ""}`}>
                  {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />} {s.custo.sentAt ? "Enviar outra planilha" : cfg.buttonLabel}
                  <input type="file" accept=".xlsx,.xls,.csv,.ods,.pdf" className="sr-only" onChange={onFile} disabled={busy} />
                </label>
                <p className="text-center text-xs text-[#4A5873]">Excel, CSV, ODS ou PDF, até 4 MB.</p>
                </>)}
                {cfg.allowLink && (
                <div>
                  <label htmlFor="sheet-url" className="text-sm font-bold">{cfg.allowUpload ? "Ou cole o link do Google Planilhas" : "Cole o link do Google Planilhas"}</label>
                  <div className="mt-1.5 flex gap-2">
                    <input id="sheet-url" value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/…" className="h-11 min-w-0 flex-1 rounded-lg border-[1.5px] border-[#DCE4F3] px-3 text-[15px] outline-none focus:border-[#0840A5]" />
                    <button type="button" onClick={sendUrl} disabled={busy || !sheetUrl.trim()} className="flex h-11 items-center gap-1.5 rounded-lg border-[1.5px] border-[#0840A5] px-4 text-[15px] font-bold text-[#0840A5] disabled:opacity-50"><Link2 className="h-4 w-4" /> Enviar</button>
                  </div>
                  <p className="mt-1 text-xs text-[#4A5873]">Deixe o link aberto para quem tiver o link.</p>
                </div>
                )}
                {cfg.allowLater && !s.custo.sentAt && !s.custo.laterAt && (
                  <button type="button" onClick={later} disabled={busy} className="w-full text-center text-[15px] font-semibold text-[#4A5873] underline">Vou enviar depois</button>
                )}
              </div>
            )}
          </div>
        </div>
      </Page>
    );
  }

  return (
    <Page>
      {Notice}
      <div className="rounded-2xl bg-[#081226] p-5 text-white sm:p-7">
        <p className="text-sm font-semibold text-[#A9C1FF]">{justSubmitted ? "Cadastro recebido!" : `Olá${data.responsibleName ? `, ${data.responsibleName.split(" ")[0]}` : ""}!`}</p>
        <h1 className="mt-1 text-2xl font-extrabold">Faltam poucos passos para começarmos{data.storeName ? ` na ${data.storeName}` : ""}</h1>
        <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={data.progress.done} aria-valuemin={0} aria-valuemax={data.progress.total}>
          <div className="h-full rounded-full bg-[#A9C1FF] transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-sm text-[#DCE6FF]">{data.progress.done} de {data.progress.total} etapas concluídas</p>
      </div>

      <ol className="mt-5 space-y-3">
        <li className="flex items-center gap-4 rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-4">
          <StateDot state="done" n={1} />
          <div className="min-w-0 flex-1"><p className="font-extrabold">Seus dados</p><p className="text-sm text-emerald-700">Formulário enviado</p></div>
        </li>
        {items.map((i) => (
          <li key={i.key}>
            <button type="button" onClick={() => { setOpen(i.key); setNotice(null); window.scrollTo(0, 0); }} className="flex w-full items-center gap-4 rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-4 text-left hover:border-[#0840A5]">
              <StateDot state={i.state} n={i.n} />
              <div className="min-w-0 flex-1">
                <p className="font-extrabold">{i.title}</p>
                <p className={`text-sm ${i.state === "done" ? "text-emerald-700" : i.state === "wait" ? "text-amber-700" : "text-[#4A5873]"}`}>{i.state === "todo" ? i.desc : i.stateText}</p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-[#4A5873]" />
            </button>
          </li>
        ))}
      </ol>

      {data.progress.complete && (
        <div className="mt-5 rounded-2xl bg-emerald-50 p-5 text-emerald-900">
          <p className="font-extrabold">Tudo certo por aqui!</p>
          <p className="mt-1 text-[15px]">Recebemos tudo o que precisamos. Nosso time segue com a configuração e fala com você no WhatsApp.</p>
        </div>
      )}

      {data.panelEmail && (
        <div className="mt-5 rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-5 text-[15px]">
          <p className="font-extrabold">Seu acesso ao painel</p>
          <p className="mt-1 text-[#4A5873]">Login: <strong className="text-[#081226]">{data.panelEmail}</strong>. A senha chega pelo nosso time no WhatsApp.</p>
        </div>
      )}
      <p className="mt-6 text-center text-xs text-[#4A5873]">Pode fechar e voltar a este link quando quiser: o que você já fez fica salvo. Dúvidas? Fale com o nosso time no WhatsApp.</p>
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen" style={{ background: BRAND.ice, color: BRAND.navy }}>
      <header className="border-b border-[#DCE4F3] bg-white">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-2.5 px-4"><MindMark size={26} /><span className="text-[15px] font-extrabold">Mercado Mind</span></div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-6">{children}</main>
    </div>
  );
}

function StateDot({ state, n }: { state: "done" | "wait" | "todo"; n: number }) {
  if (state === "done") return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Check className="h-5 w-5" /></span>;
  return <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${state === "wait" ? "bg-amber-100 text-amber-800" : "bg-[#E6EEFF] text-[#0840A5]"}`}>{n}</span>;
}

/** Andamento da sincronização, como no painel: barra de progresso enquanto roda. */
function SyncProgress({ queued, status, progress }: { queued: boolean; status?: string | null; progress?: number | null }) {
  if (queued || status === "syncing" || status === "queued") {
    const pct = queued ? 0 : Math.min(99, Math.max(1, Number(progress || 1)));
    return (
      <div className="rounded-xl bg-[#E6EEFF] px-4 py-3 text-[#0B2A66]">
        <div className="flex items-center justify-between text-[15px] font-semibold">
          <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {queued ? "Colocando na fila…" : "Sincronizando seus anúncios…"}</span>
          {!queued && <span>{pct}%</span>}
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-[#0840A5] transition-all duration-700" style={{ width: `${Math.max(4, pct)}%` }} />
        </div>
        <p className="mt-2 text-xs">Pode seguir para as próximas etapas: a sincronização continua sozinha.</p>
      </div>
    );
  }
  if (status === "error") return <Done wait text="A sincronização não terminou. Nosso time já foi avisado e vai verificar." />;
  return <Done text="Anúncios sincronizados" />;
}

const NO_RESOURCE: StepSettingsView["resource"] = { mode: "nenhum", label: "", url: null, filePath: null, fileName: null };
/** Igual ao padrão do servidor, para quando a resposta vier sem os botões (versão anterior da API). */
const DEFAULT_STEP_SETTINGS: Record<OnboardingStepView["kind"], StepSettingsView> = {
  ml: { buttonLabel: "Conectar minha conta do Mercado Livre", resource: NO_RESOURCE, allowUpload: true, allowLink: true, allowLater: true },
  colaborador: { buttonLabel: "Já enviei o convite", resource: NO_RESOURCE, allowUpload: true, allowLink: true, allowLater: true },
  custo: { buttonLabel: "Enviar a planilha", resource: { ...NO_RESOURCE, mode: "padrao", label: "Baixar o modelo da planilha" }, allowUpload: true, allowLink: true, allowLater: true },
  extra: { buttonLabel: "Já fiz esta etapa", resource: NO_RESOURCE, allowUpload: true, allowLink: true, allowLater: true },
};

function Primary({ busy, onClick, children }: { busy: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#0840A5] px-5 text-[16px] font-bold text-white hover:bg-[#06348A] disabled:opacity-60">
      {busy && <Loader2 className="h-5 w-5 animate-spin" />} {children}
    </button>
  );
}

function Done({ text, wait = false }: { text: string; wait?: boolean }) {
  return <div className={`flex items-center gap-2.5 rounded-xl px-4 py-3 text-[15px] font-semibold ${wait ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}`}><Check className="h-5 w-5" /> {text}</div>;
}
