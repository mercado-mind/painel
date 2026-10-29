import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { brasiliaDateTime } from "@/lib/marketingLeadDisplay";

export type MarketingLead = {
  id: string; name: string; createdAt: string; source: string | null; tags: string[];
  utms: { utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_term: string | null; utm_content: string | null };
  origin: { campaign: string | null; adset: string | null; ad: string | null };
  commercial: Array<{ label: string; value: string }>;
  profile: { revenue: string; marketplace: string };
};

export default function MarketingLeadsTable({ leads }: { leads: MarketingLead[] }) {
  const [selected, setSelected] = useState<MarketingLead | null>(null);
  return <>
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full min-w-[68rem] text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr>
          {["Nome", "Campanha", "Anúncio de origem", "Faturamento", "Vende em marketplace?", "Chegada · Brasília"].map((label) => <th scope="col" key={label} className="px-4 py-3 font-medium">{label}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-slate-100">{leads.map((lead) => <tr key={lead.id} className="cursor-pointer hover:bg-blue-50/50 focus-within:bg-blue-50/50" onClick={() => setSelected(lead)}>
          <th scope="row" className="max-w-64 px-4 py-3 font-medium text-blue-700"><button type="button" className="min-h-11 text-left hover:underline focus-visible:outline-blue-600" aria-label={`Ver detalhes de ${lead.name}`} onClick={(event) => { event.stopPropagation(); setSelected(lead); }}>{lead.name}</button></th>
          <td className="max-w-60 break-words px-4 py-3 text-slate-700">{lead.origin.campaign || lead.utms.utm_campaign || "Não informada"}</td>
          <td className="max-w-60 break-words px-4 py-3 text-slate-700">{lead.origin.ad || lead.utms.utm_content || "Não informado"}</td>
          <td className="px-4 py-3 text-slate-700">{lead.profile.revenue}</td>
          <td className="px-4 py-3"><span className={`inline-flex rounded-md px-2 py-1 text-xs font-medium ${lead.profile.marketplace === "Sim" ? "bg-emerald-50 text-emerald-800" : lead.profile.marketplace === "Não" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-500"}`}>{lead.profile.marketplace}</span></td>
          <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">{brasiliaDateTime(lead.createdAt)}</td>
        </tr>)}</tbody>
      </table>
      {!leads.length && <p className="py-10 text-center text-sm text-slate-500">Nenhum lead com UTM encontrado para estes filtros.</p>}
    </div>
    {selected && <Dialog open onOpenChange={(open) => { if (!open) setSelected(null); }}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
      <DialogHeader><DialogTitle className="break-words">{selected.name}</DialogTitle><DialogDescription>Chegou em {brasiliaDateTime(selected.createdAt)} · horário de Brasília.</DialogDescription></DialogHeader>
      <dl className="grid gap-4 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">
        {[["Origem", selected.utms.utm_source || selected.source], ["Meio", selected.utms.utm_medium], ["Campanha", selected.origin.campaign || selected.utms.utm_campaign], ["Conjunto", selected.origin.adset || selected.utms.utm_term], ["Anúncio", selected.origin.ad || selected.utms.utm_content]].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 break-words text-sm text-slate-900">{value || "Não informado"}</dd></div>)}
      </dl>
      {!!selected.tags.length && <ul aria-label="Tags comerciais" className="flex flex-wrap gap-2">{selected.tags.map((tag, index) => <li key={`${tag}-${index}`} className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-800">{tag}</li>)}</ul>}
      <h3 className="mt-2 text-sm font-semibold text-slate-900">Respostas do formulário</h3>
      {selected.commercial.length ? <dl className="grid gap-4 sm:grid-cols-2">{selected.commercial.map((field, index) => <div key={`${field.label}-${index}`} className="min-w-0"><dt className="break-words text-sm text-slate-500">{field.label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm font-medium text-slate-900">{field.value}</dd></div>)}</dl> : <p className="text-sm text-slate-500">Nenhuma resposta disponível.</p>}
      <details className="mt-2 border-t pt-3 text-sm text-slate-500"><summary className="cursor-pointer">UTMs registradas</summary><dl className="mt-3 space-y-2">{Object.entries(selected.utms).map(([label, value]) => <div key={label}><dt className="text-xs">{label}</dt><dd className="break-all text-slate-700">{value || "Não informada"}</dd></div>)}</dl></details>
    </DialogContent></Dialog>}
  </>;
}
