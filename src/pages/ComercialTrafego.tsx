import { useState } from "react";
import { NavLink, Navigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { MetaAdsView } from "./Marketing";
import MarketingLeads from "@/components/marketing/MarketingLeads";
import { OriginView, type ComercialBase } from "./Comercial";
import { TrafegoMes, VendasOrigem, useSdrData } from "./ComercialSdr";
import { PeriodPicker, RefreshButton, UpdatedAgo, rangeParams, today, type RangeState } from "@/components/marketing/MarketingToolbar";

const TABS: [string, string][] = [["campanhas", "Campanhas"], ["origem", "Origem dos leads"], ["vendas", "Vendas por origem"]];

/** Comercial › Tráfego pago (24/11): a verba da Meta e de onde vêm os leads e as vendas. Junta Marketing › Meta Ads, Marketing › Leads, Comercial › Origem e o tráfego que estava em Operação SDR › Custos. */
export default function ComercialTrafego() {
  const { view = "campanhas" } = useParams();
  if (!TABS.some(([k]) => k === view)) return <Navigate to="/comercial/trafego/campanhas" replace />;
  return <div className="space-y-5 p-4 md:p-6">
    <div><h1 className="text-lg font-bold text-slate-900">Comercial · Tráfego pago</h1><p className="text-sm text-slate-500">A verba da Meta e de onde vêm os leads e as vendas.</p></div>
    <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Tráfego pago">
      {TABS.map(([k, t]) => <NavLink key={k} to={`/comercial/trafego/${k}`} className={({ isActive }) => cn("whitespace-nowrap border-b-2 px-3.5 py-2 text-sm font-bold", isActive ? "border-blue-700 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>{t}</NavLink>)}
    </nav>
    {view === "campanhas" && <MetaAdsView />}
    {view === "origem" && <OrigemLeads />}
    {view === "vendas" && <VendasTrafego />}
  </div>;
}

function OrigemLeads() {
  const [range, setRange] = useState<RangeState>(() => ({ preset: "30", since: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), until: today() }));
  const [meta, setMeta] = useState<ComercialBase | null>(null);
  return <div className="space-y-6">
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-base font-bold text-slate-900">Leads e fechamentos por campanha × faixa de faturamento</h2>
        <div className="flex flex-wrap items-center gap-2"><PeriodPicker value={range} onChange={setRange} /><UpdatedAgo at={meta?.updatedAt} />
          <RefreshButton tab="comercial" endpoint="/api/comercial/refresh" queryKey="comercial" availableIn={meta?.refreshAvailableIn} /></div></div>
      <OriginView params={rangeParams(range)} onMeta={setMeta} />
    </section>
    <section className="-mx-4 md:-mx-6"><MarketingLeads /></section>
  </div>;
}

function VendasTrafego() {
  const q = useSdrData();
  if (q.isLoading) return <div className="flex min-h-[220px] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-blue-600" /></div>;
  if (!q.data) return <Card className="border-amber-200 bg-amber-50"><CardContent className="p-4 text-sm text-amber-800">{(q.error as Error)?.message || "Erro ao carregar."}</CardContent></Card>;
  return <div className="space-y-4"><TrafegoMes d={q.data} /><VendasOrigem d={q.data} /></div>;
}
