import { useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { TrafegoView, type ComercialBase } from "./Comercial";
import { PeriodPicker, RefreshButton, UpdatedAgo, rangeParams, today, type RangeState } from "@/components/marketing/MarketingToolbar";

/** Comercial › Tráfego pago (24/11): uma página só. Gasto e leads da Meta ao lado de leads, reuniões e vendas do CRM, por campanha. */
export default function ComercialTrafego() {
  const { view } = useParams();
  const [range, setRange] = useState<RangeState>(() => ({ preset: "30", since: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), until: today() }));
  const [meta, setMeta] = useState<ComercialBase | null>(null);
  if (view) return <Navigate to="/comercial/trafego" replace />;
  return <div className="space-y-5 p-4 md:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-lg font-bold text-slate-900">Comercial · Tráfego pago</h1><p className="text-sm text-slate-500">Quanto foi investido e o que voltou em leads, reuniões e vendas.</p></div>
      <div className="flex flex-wrap items-center gap-2"><PeriodPicker value={range} onChange={setRange} /><UpdatedAgo at={meta?.updatedAt} />
        <RefreshButton tab="comercial" endpoint="/api/comercial/refresh" queryKey="comercial" availableIn={meta?.refreshAvailableIn} /></div></div>
    <TrafegoView params={rangeParams(range)} onMeta={setMeta} />
  </div>;
}
