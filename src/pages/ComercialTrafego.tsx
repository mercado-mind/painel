import { useState } from "react";
import { NavLink, Navigate, useParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { MetaAdsView } from "./Marketing";
import { TrafegoView, type ComercialBase } from "./Comercial";
import { PeriodPicker, RefreshButton, UpdatedAgo, rangeParams, today, type RangeState } from "@/components/marketing/MarketingToolbar";

const TABS: [string, string][] = [["resultado", "Resultado por campanha"], ["campanhas", "Entrega na Meta"]];

/** Comercial › Tráfego pago (24/11): gasto, leads, reuniões e vendas num lugar só; a aba da Meta fica para entrega (alcance, CTR, saldo). */
export default function ComercialTrafego() {
  const { view = "resultado" } = useParams();
  if (view === "origem" || view === "vendas") return <Navigate to="/comercial/trafego/resultado" replace />;
  if (!TABS.some(([k]) => k === view)) return <Navigate to="/comercial/trafego/resultado" replace />;
  return <div className="space-y-5 p-4 md:p-6">
    <div><h1 className="text-lg font-bold text-slate-900">Comercial · Tráfego pago</h1><p className="text-sm text-slate-500">Quanto foi investido e o que voltou em leads, reuniões e vendas.</p></div>
    <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Tráfego pago">
      {TABS.map(([k, t]) => <NavLink key={k} to={`/comercial/trafego/${k}`} className={({ isActive }) => cn("whitespace-nowrap border-b-2 px-3.5 py-2 text-sm font-bold", isActive ? "border-blue-700 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800")}>{t}</NavLink>)}
    </nav>
    {view === "resultado" && <Resultado />}
    {view === "campanhas" && <MetaAdsView />}
  </div>;
}

function Resultado() {
  const [range, setRange] = useState<RangeState>(() => ({ preset: "30", since: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), until: today() }));
  const [meta, setMeta] = useState<ComercialBase | null>(null);
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-end gap-2"><PeriodPicker value={range} onChange={setRange} /><UpdatedAgo at={meta?.updatedAt} />
      <RefreshButton tab="comercial" endpoint="/api/comercial/refresh" queryKey="comercial" availableIn={meta?.refreshAvailableIn} /></div>
    <TrafegoView params={rangeParams(range)} onMeta={setMeta} />
  </div>;
}
