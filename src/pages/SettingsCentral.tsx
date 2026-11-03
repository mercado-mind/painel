import { NavLink, Navigate, useParams } from "react-router-dom";
import { SettingsView } from "@/components/finance/SettingsView";
import { GoalsSettingsView } from "@/components/goals/GoalsSettingsView";
import { cn } from "@/lib/utils";

const VIEWS: Record<string, string> = { financeiro: "Financeiro", meta: "Meta" };

/** Configurações da Central (somente admin): Financeiro (imposto) e Meta (metas do mês), separados. */
export default function SettingsCentral() {
  const { view = "financeiro" } = useParams();
  if (!VIEWS[view]) return <Navigate to="/configuracoes/financeiro" replace />;
  return (
    <div className="space-y-5 p-4 md:p-6">
      <h1 className="text-lg font-bold text-slate-900">Configurações · {VIEWS[view]}</h1>
      <nav className="flex gap-1 border-b border-slate-200" aria-label="Configurações">
        {Object.entries(VIEWS).map(([key, label]) => (
          <NavLink key={key} to={`/configuracoes/${key}`} className={({ isActive }) => cn("-mb-px border-b-2 px-3 py-2 text-sm font-medium", isActive ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800")}>{label}</NavLink>
        ))}
      </nav>
      {view === "financeiro" && <SettingsView />}
      {view === "meta" && <GoalsSettingsView />}
    </div>
  );
}
