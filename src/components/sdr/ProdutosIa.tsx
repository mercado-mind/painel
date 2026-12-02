import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Ajuda } from "./Ajuda";

export type Produto = { id: string; nome: string; ativo: boolean; preco: string; link: string; paraQuem: string; quandoOferecer: string; comoApresentar: string; entrega: "link" | "time" | "reuniao" };
const inp = "w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm disabled:bg-slate-50";
const ENTREGA: Record<Produto["entrega"], string> = { link: "Manda o link de compra", time: "Você fecha (a IA te avisa no WhatsApp)", reuniao: "Leva para a reunião (preço nunca é dito)" };
const NOVO: Produto = { id: "", nome: "", ativo: true, preco: "", link: "", paraQuem: "", quandoOferecer: "", comoApresentar: "", entrega: "link" };

function Campo({ rotulo, ajuda, children }: { rotulo: string; ajuda: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600"><span className="flex items-center gap-1">{rotulo}<Ajuda titulo={rotulo}>{ajuda}</Ajuda></span>{children}</label>;
}

/** Catálogo de produtos da IA (02/12): cada produto separado, com tudo o que a IA precisa para oferecer na hora certa. */
export function ProdutosIa({ produtos, onChange, ro, padroes }: { produtos: Produto[]; onChange: (p: Produto[]) => void; ro: boolean; padroes?: Produto[] }) {
  const [aberto, setAberto] = useState<string | null>(produtos[0]?.id ?? null);
  const muda = (i: number, p: Partial<Produto>) => onChange(produtos.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const novo = () => { const id = `novo-${Date.now()}`; onChange([...produtos, { ...NOVO, id }]); setAberto(id); };
  return <div className="space-y-2">
    <p className="text-xs text-slate-500">A IA só oferece o que está aqui, e só diz os preços e manda os links que estão aqui. Produto desligado some da conversa na hora.</p>
    {produtos.map((p, i) => {
      const abre = aberto === p.id;
      const pad = padroes?.find((x) => x.id === p.id);
      return <div key={p.id} className={cn("rounded-lg border", p.ativo ? "border-slate-200 bg-white" : "border-dashed border-slate-200 bg-slate-50")}>
        <div className="flex items-center gap-3 px-3 py-2.5">
          <button type="button" onClick={() => setAberto(abre ? null : p.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
            {abre ? <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" /> : <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />}
            <span className={cn("truncate text-sm font-bold", p.ativo ? "text-slate-900" : "text-slate-400")}>{p.nome || "Produto sem nome"}</span>
            <span className="hidden truncate text-xs text-slate-500 sm:inline">{p.entrega === "reuniao" ? "preço não divulgado" : p.preco || "sem preço"}</span>
          </button>
          <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-semibold", p.entrega === "link" ? "bg-blue-50 text-blue-700" : p.entrega === "time" ? "bg-amber-50 text-amber-800" : "bg-violet-50 text-violet-700")}>{p.entrega === "link" ? "link" : p.entrega === "time" ? "você fecha" : "reunião"}</span>
          <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" disabled={ro} checked={p.ativo} onChange={(e) => muda(i, { ativo: e.target.checked })} />Ativo</label>
          {!ro && <button type="button" onClick={() => { if (window.confirm(`Excluir "${p.nome || "produto"}"? A IA deixa de oferecer na hora (depois de salvar).`)) onChange(produtos.filter((_, j) => j !== i)); }} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Excluir"><Trash2 className="h-4 w-4" /></button>}
        </div>
        {abre && <div className="grid gap-3 border-t border-slate-100 p-3 lg:grid-cols-2">
          <Campo rotulo="Nome" ajuda="Como a IA chama o produto na conversa. Ex.: Pesquisa de mercado."><input className={inp} disabled={ro} value={p.nome} onChange={(e) => muda(i, { nome: e.target.value })} /></Campo>
          <Campo rotulo="Como a IA entrega" ajuda="Link: manda o link de compra quando o lead quiser. Você fecha: a IA diz que você fecha com ele e te avisa no WhatsApp na hora. Reunião: leva para a análise por Google Meet e nunca fala preço (usado na gestão).">
            <select className={inp} disabled={ro} value={p.entrega} onChange={(e) => muda(i, { entrega: e.target.value as Produto["entrega"] })}>{(Object.keys(ENTREGA) as Produto["entrega"][]).map((k) => <option key={k} value={k}>{ENTREGA[k]}</option>)}</select></Campo>
          {p.entrega !== "reuniao" && <Campo rotulo="Preço (exatamente como a IA deve dizer)" ajuda="A IA repete este texto. Só os valores em R$ escritos aqui passam pelo filtro de segurança; qualquer outro valor é barrado. Ex.: R$ 47,90 (pagamento único). Vários pacotes: separe com ·">
            <input className={inp} disabled={ro} value={p.preco} onChange={(e) => muda(i, { preco: e.target.value })} placeholder="R$ 97,90 (em até 12x)" /></Campo>}
          {p.entrega === "link" && <Campo rotulo="Link de compra" ajuda="Link de checkout (ex.: Hubla, pay.hub.la/...). É o único link deste produto que a IA pode mandar. Sem link, ela diz que o time manda.">
            <input className={inp} disabled={ro} value={p.link} onChange={(e) => muda(i, { link: e.target.value.trim() })} placeholder="https://pay.hub.la/..." /></Campo>}
          <Campo rotulo="Para quem é" ajuda="Perfil de quem compra. A IA usa para não oferecer para o lead errado. Ex.: quem já vende, mas fatura menos de R$ 30 mil.">
            <textarea rows={2} className={inp} disabled={ro} value={p.paraQuem} onChange={(e) => muda(i, { paraQuem: e.target.value })} /></Campo>
          <Campo rotulo="Quando oferecer (o gatilho)" ajuda="O que o lead precisa dizer ou mostrar para a IA trazer este produto. Ex.: “a dificuldade dele é encontrar produto para vender”. Quanto mais concreto, melhor ela acerta a hora.">
            <textarea rows={2} className={inp} disabled={ro} value={p.quandoOferecer} onChange={(e) => muda(i, { quandoOferecer: e.target.value })} /></Campo>
          <Campo rotulo="Como apresentar" ajuda="O que o produto entrega, em 1 a 3 frases. A IA resume isso na conversa. Pode usar {responsavel}.">
            <textarea rows={3} className={cn(inp, "lg:col-span-2")} disabled={ro} value={p.comoApresentar} onChange={(e) => muda(i, { comoApresentar: e.target.value })} /></Campo>
          {pad && JSON.stringify({ ...pad, ativo: p.ativo }) !== JSON.stringify(p) && !ro && <div className="lg:col-span-2"><button type="button" onClick={() => muda(i, { ...pad, ativo: p.ativo })} className="text-xs font-bold text-blue-700 hover:underline">Voltar este produto ao padrão</button></div>}
        </div>}
      </div>;
    })}
    {!ro && <Button size="sm" variant="outline" onClick={novo}><Plus className="mr-1 h-3.5 w-3.5" />Adicionar produto</Button>}
  </div>;
}
