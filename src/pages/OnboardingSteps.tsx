import { ChangeEvent, useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, ChevronRight, Download, FileSpreadsheet, Link2, Loader2, ShoppingBag, Upload, UserPlus } from "lucide-react";
import { BRAND, KbContentView, MediaView, MindMark, RichText } from "./kb/kbShared";

const API_BASE_URL = import.meta.env.VITE_API_URL_HOMOLOGACAO_2 || import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "" : "http://localhost:3000");
export const ONB_TOKEN_KEY = "mm_onb_token";

type StepKey = "ml" | "colaborador" | "custo";
interface StepsData {
  storeName: string | null;
  responsibleName: string | null;
  panelEmail: string | null;
  steps: {
    ml: { done: boolean; nickname: string | null };
    colaborador: { invitedAt: string | null; confirmedAt: string | null };
    custo: { sentAt: string | null; fileName: string | null; url: string | null; laterAt: string | null };
  };
  extras?: Array<{ id: string; title: string; summary: string; guide: KbContentView | null; doneAt: string | null }>;
  progress: { done: number; total: number; complete: boolean };
  guides: Partial<Record<StepKey, KbContentView>>;
}

const ML_RETURN: Record<string, { ok: boolean; text: string }> = {
  success: { ok: true, text: "Mercado Livre conectado! Pode seguir para a próxima etapa." },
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
      if (ml !== "success") setOpen("ml");
      window.history.replaceState(null, "", window.location.pathname);
    }
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true); setNotice(null);
    try { await fn(); await load(); after?.(); } catch (e) { setNotice({ ok: false, text: e instanceof Error ? e.message : "Erro inesperado" }); } finally { setBusy(false); }
  };

  const connectMl = () => act(async () => {
    const { url } = await call(`${t}/etapas/mercado-livre`, { method: "POST" });
    try { localStorage.setItem(ONB_TOKEN_KEY, token); } catch { /* sem storage: o retorno pede o link de novo */ }
    window.location.href = url;
  });
  const extraDone = (id: string) => act(() => call(`${t}/etapas/extra/${encodeURIComponent(id)}`, { method: "POST" }), () => setOpen(null));
  const invited = () => act(() => call(`${t}/etapas/colaborador`, { method: "POST" }), () => setOpen(null));
  const sendCost = (body: FormData) => act(() => call(`${t}/etapas/custo`, { method: "POST", body }), () => { setOpen(null); setSheetUrl(""); });
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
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
  const items: Array<{ key: string; n: number; title: string; desc: string; state: "done" | "wait" | "todo"; stateText: string; icon: JSX.Element }> = [
    { key: "ml", n: 2, title: "Conectar o Mercado Livre", desc: "Liga a sua conta ao painel para acompanharmos vendas, anúncios e estoque.", icon: <ShoppingBag className="h-5 w-5" />,
      state: s.ml.done ? "done" : "todo", stateText: s.ml.done ? `Conectado${s.ml.nickname ? ` · ${s.ml.nickname}` : ""}` : "Pendente" },
    { key: "colaborador", n: 3, title: "Liberar acesso de colaborador", desc: "Convide o nosso time como colaborador na sua conta do Mercado Livre.", icon: <UserPlus className="h-5 w-5" />,
      state: s.colaborador.confirmedAt ? "done" : s.colaborador.invitedAt ? "wait" : "todo",
      stateText: s.colaborador.confirmedAt ? "Acesso confirmado" : s.colaborador.invitedAt ? "Convite enviado · o time vai confirmar" : "Pendente" },
    { key: "custo", n: 4, title: "Enviar a planilha de custo", desc: "O custo de cada produto, para calcularmos a margem real.", icon: <FileSpreadsheet className="h-5 w-5" />,
      state: s.custo.sentAt ? "done" : s.custo.laterAt ? "wait" : "todo",
      stateText: s.custo.sentAt ? `Enviada${s.custo.fileName ? ` · ${s.custo.fileName}` : ""}` : s.custo.laterAt ? "Você vai enviar depois" : "Pendente" },
  ];
  (data.extras || []).forEach((e, i) => items.push({
    key: `extra:${e.id}`, n: 5 + i, title: e.title, desc: e.summary || "Siga o passo a passo e marque quando terminar.", icon: <Check className="h-5 w-5" />,
    state: e.doneAt ? "done" : "todo", stateText: e.doneAt ? `Feito em ${dateBr(e.doneAt)}` : "Pendente",
  }));
  const pct = Math.round((data.progress.done / data.progress.total) * 100);
  const Notice = notice ? <div role="status" className={`mb-4 rounded-xl px-4 py-3 text-[15px] ${notice.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>{notice.text}</div> : null;

  const openItem = open ? items.find((i) => i.key === open) : undefined;
  if (open && openItem) {
    const item = openItem;
    const extra = open.startsWith("extra:") ? (data.extras || []).find((e) => `extra:${e.id}` === open) : undefined;
    const guide = extra ? extra.guide || undefined : data.guides[open as StepKey];
    return (
      <Page>
        <button type="button" onClick={() => { setOpen(null); setNotice(null); }} className="mb-4 flex min-h-[44px] items-center gap-1.5 text-[15px] font-semibold text-[#0840A5]"><ArrowLeft className="h-4 w-4" /> Voltar para as etapas</button>
        {Notice}
        <div className="rounded-2xl border-[1.5px] border-[#DCE4F3] bg-white p-5 sm:p-7">
          <p className="text-sm font-bold text-[#0840A5]">Etapa {item.n} de {data.progress.total}</p>
          <h1 className="mt-1 text-2xl font-extrabold">{item.title}</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[#4A5873]">{guide?.summary || item.desc}</p>
          <Guide guide={guide} fallback={extra ? "" : FALLBACK[open as StepKey]} />

          <div className="mt-6 border-t border-[#DCE4F3] pt-5">
            {extra && (extra.doneAt
              ? <Done text={item.stateText} />
              : <Primary busy={busy} onClick={() => extraDone(extra.id)}>Já fiz esta etapa</Primary>)}

            {open === "ml" && (s.ml.done
              ? <Done text={item.stateText} />
              : <Primary busy={busy} onClick={connectMl}>Conectar minha conta do Mercado Livre</Primary>)}

            {open === "colaborador" && (s.colaborador.invitedAt
              ? <Done text={item.stateText} wait={!s.colaborador.confirmedAt} />
              : <Primary busy={busy} onClick={invited}>Já enviei o convite</Primary>)}

            {open === "custo" && (
              <div className="space-y-4">
                {s.custo.sentAt && <Done text={item.stateText} />}
                <button type="button" onClick={downloadTemplate} className="flex min-h-[44px] items-center gap-2 rounded-lg border-[1.5px] border-[#DCE4F3] bg-white px-4 text-[15px] font-semibold"><Download className="h-4 w-4" /> Baixar o modelo da planilha</button>
                <label className={`flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0840A5] px-5 text-[16px] font-bold text-white hover:bg-[#06348A] ${busy ? "pointer-events-none opacity-60" : ""}`}>
                  {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />} {s.custo.sentAt ? "Enviar outra planilha" : "Enviar a planilha"}
                  <input type="file" accept=".xlsx,.xls,.csv,.ods,.pdf" className="sr-only" onChange={onFile} disabled={busy} />
                </label>
                <p className="text-center text-xs text-[#4A5873]">Excel, CSV, ODS ou PDF, até 20 MB.</p>
                <div>
                  <label htmlFor="sheet-url" className="text-sm font-bold">Ou cole o link do Google Planilhas</label>
                  <div className="mt-1.5 flex gap-2">
                    <input id="sheet-url" value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/…" className="h-11 min-w-0 flex-1 rounded-lg border-[1.5px] border-[#DCE4F3] px-3 text-[15px] outline-none focus:border-[#0840A5]" />
                    <button type="button" onClick={sendUrl} disabled={busy || !sheetUrl.trim()} className="flex h-11 items-center gap-1.5 rounded-lg border-[1.5px] border-[#0840A5] px-4 text-[15px] font-bold text-[#0840A5] disabled:opacity-50"><Link2 className="h-4 w-4" /> Enviar</button>
                  </div>
                  <p className="mt-1 text-xs text-[#4A5873]">Deixe o link aberto para quem tiver o link.</p>
                </div>
                {!s.custo.sentAt && !s.custo.laterAt && (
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

const FALLBACK: Record<StepKey, string> = {
  ml: "1. Toque no botão abaixo.\n2. Entre na conta do Mercado Livre da sua loja (a conta principal, não a de um colaborador).\n3. Autorize a Mercado Mind. Você volta para cá sozinho.",
  colaborador: "1. No Mercado Livre, abra **Minha conta › Configurações › Colaboradores**.\n2. Toque em **Convidar colaborador** e use o e-mail que o nosso time passou no WhatsApp.\n3. Marque todas as permissões e envie.\n4. Volte aqui e toque em **Já enviei o convite**.",
  custo: "1. Baixe o modelo abaixo (ou use a sua planilha).\n2. Preencha uma linha por produto, com SKU e custo.\n3. Envie o arquivo aqui ou cole o link do Google Planilhas.",
};

function Guide({ guide, fallback }: { guide?: KbContentView; fallback: string }) {
  if (!guide?.steps?.length) return fallback ? <RichText text={fallback} className="mt-5 text-[16px] leading-relaxed" /> : null;
  return (
    <div className="mt-5 space-y-5">
      {guide.warning && <div className="rounded-xl bg-amber-50 px-4 py-3 text-[15px] text-amber-900">{guide.warning}</div>}
      {guide.steps.map((st, i) => (
        <section key={st.id}>
          <p className="text-[16px] font-extrabold"><span className="mr-2 text-[#0840A5]">{i + 1}.</span>{st.title}</p>
          {st.body && <RichText text={st.body} className="mt-1.5 text-[15px] leading-relaxed text-[#24324D]" />}
          {st.media?.length > 0 && <div className="mt-3 grid gap-3">{st.media.map((m, mi) => <MediaView key={mi} m={m} />)}</div>}
          {st.tip && <p className="mt-2 rounded-xl bg-[#E6EEFF] px-4 py-2.5 text-[14px] text-[#0B2A66]"><strong>Dica:</strong> {st.tip}</p>}
        </section>
      ))}
    </div>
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
