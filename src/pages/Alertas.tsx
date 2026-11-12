import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { useRobotAlertsCache } from "@/hooks/useRobotAlertsCache";
import { UpgradeModal } from "@/components/UpgradePrompt";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Bell, Search, Filter, CheckCircle2,
  ExternalLink, Package, Loader2,
  RefreshCw, AlertTriangle, ChevronRight, ChevronDown, ChevronLeft,
  Lock as LockIcon, Zap as ZapIcon,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { SidebarTrigger } from "@/components/ui/sidebar";

export default function Alertas() {
  const { user, role, roleData, tier: userTier, loading: authLoading } = useAuth();
  // Alertas é do plano Publicidade (serviço contratado): nunca fica travado como plano gratuito.
  const isPublicidade = roleData?.plano?.trim().toLowerCase() === "publicidade";
  const tier = isPublicidade ? "full" : userTier;
  const { toast } = useToast();
  const navigate = useNavigate();

  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) navigate("/login");
    if (!authLoading && !isCliente(role) && user) {
      navigate("/anuncios");
    }
    // Só clientes de Publicidade têm a aba Alertas.
    if (!authLoading && isCliente(role) && user && !isPublicidade) navigate("/overview");
  }, [user, role, authLoading, navigate, isPublicidade]);

  const [searchMLB, setSearchMLB] = useState("");
  const [activeFilters, setActiveFilters] = useState<string[]>([]);
  const [selectedAlert, setSelectedAlert] = useState<any | null>(null);
  const [dismissingId, setDismissingId] = useState<string | null>(null);

  // De 50 em 50: busca por MLB e filtros são aplicados no servidor; "Anterior/Próximo" no rodapé da lista.
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  useEffect(() => { const t = setTimeout(() => setSearchQuery(searchMLB.trim()), 400); return () => clearTimeout(t); }, [searchMLB]);
  useEffect(() => { setPage(1); }, [searchQuery, activeFilters]);

  const {
    data: alertsPage,
    isLoading: alertsLoading,
    isFetching: alertsFetching,
    refetch: refetchAlerts,
    markAlertAsRead,
  } = useRobotAlertsCache(user?.id || null, role, !authLoading && !!user, { page, q: searchQuery, keys: activeFilters });
  const alerts = alertsPage?.items ?? [];
  const pages = alertsPage?.pages ?? 1;
  const total = alertsPage?.total ?? 0;
  useEffect(() => { if (alertsPage && page > alertsPage.pages) setPage(alertsPage.pages); }, [alertsPage, page]);

  // Opções de filtro: os motivos com tarefas em aberto na conta (contagem do servidor, todas as páginas)
  const filterOptions = useMemo(
    () => (alertsPage?.filters ?? []).map((f) => ({ id: f.key, label: f.label, count: f.count })),
    [alertsPage?.filters],
  );

  const toggleFilter = (id: string) => {
    setActiveFilters(prev =>
      prev.includes(id) ? prev.filter(f => f !== id) : [...prev, id]
    );
  };

  const filteredAlerts = alerts;

  const handleMarkAsRead = async (alertId: string) => {
    try {
      setDismissingId(alertId);
      await markAlertAsRead(alertId);
      if (selectedAlert?.id === alertId) setSelectedAlert(null);
      toast({ title: "Alerta resolvido", description: "Marcado como concluído." });
    } catch {
      toast({ title: "Erro", description: "Não foi possível concluir o alerta.", variant: "destructive" });
    } finally {
      setDismissingId(null);
    }
  };

  const parseMessage = (message: string = "") => {
    const lines = message.split("\n").map(l => l.trim()).filter(Boolean);
    return { first: lines[0] || "", rest: lines.slice(1), lines };
  };

  const getSnippet = (message: string = "", maxLen = 90) => {
    const { rest } = parseMessage(message);
    const text = rest.join(" ") || message;
    return text.length > maxLen ? text.slice(0, maxLen) + "…" : text;
  };

  if (authLoading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-screen bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-screen bg-slate-50/50">
      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
        <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">

            <div>
              <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
                Central de Alertas
              </h1>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => { await refetchAlerts(); toast({ title: "Atualizado" }); }}
            disabled={alertsLoading}
            className="h-9 rounded-xl font-bold text-slate-600 border-slate-200 bg-white hover:bg-slate-50 gap-2"
          >
            {alertsLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            <span className="hidden md:inline">Atualizar</span>
          </Button>
        </div>

        {/* ── Filter / Search row ── */}
        <div className="px-4 pb-3 md:px-6 flex gap-3 items-center">
          {/* Search by MLB */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            <Input
              placeholder="Buscar por MLB..."
              className="pl-10 h-11 md:h-12 bg-white border-slate-200 shadow-sm rounded-xl text-sm font-medium"
              value={searchMLB}
              onChange={(e) => setSearchMLB(e.target.value)}
            />
          </div>

          {/* Filter dropdown — identical style to ClientePricing */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className={cn(
                  "h-11 md:h-12 flex-none px-4 md:px-6 rounded-xl border-slate-200 bg-white shadow-sm flex items-center gap-3 font-bold transition-all",
                  activeFilters.length > 0
                    ? "text-blue-600 border-blue-100 bg-blue-50/30"
                    : "text-slate-600 hover:bg-slate-50"
                )}
              >
                <Filter className="h-4 w-4" />
                <span className="text-sm">
                  {activeFilters.length === 0
                    ? "Filtros"
                    : `${activeFilters.length} ${activeFilters.length === 1 ? "Filtro" : "Filtros"}`}
                </span>
                <ChevronDown className="h-4 w-4 opacity-50" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[85vw] md:w-72 rounded-xl shadow-xl border-slate-100 p-2">
              <div className="p-2 border-b border-slate-50 mb-1">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Filtrar por Motivo</p>
              </div>

              {filterOptions.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-400 font-medium">
                  Nenhum alerta disponível
                </div>
              ) : (
                filterOptions.map((option) => (
                  <DropdownMenuItem
                    key={option.id}
                    className={cn(
                      "flex items-center justify-between py-3 px-3 rounded-lg cursor-pointer transition-colors mb-0.5",
                      activeFilters.includes(option.id)
                        ? "bg-blue-50 text-blue-700"
                        : "text-slate-600 hover:bg-slate-50"
                    )}
                    onClick={(e) => { e.preventDefault(); toggleFilter(option.id); }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <AlertTriangle className={cn("h-4 w-4 shrink-0", activeFilters.includes(option.id) ? "text-blue-500" : "text-slate-400")} />
                      <span className="text-xs font-bold truncate">{option.label}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      <span className="text-[10px] font-black text-slate-400">{option.count}</span>
                      {activeFilters.includes(option.id) && (
                        <div className="h-1.5 w-1.5 rounded-full bg-primary" />
                      )}
                    </div>
                  </DropdownMenuItem>
                ))
              )}

              {activeFilters.length > 0 && (
                <>
                  <div className="h-px bg-slate-100 my-1" />
                  <DropdownMenuItem
                    className="text-xs font-bold text-red-600 focus:text-red-700 focus:bg-red-50 py-3 px-3 rounded-lg justify-center cursor-pointer"
                    onClick={() => setActiveFilters([])}
                  >
                    Limpar Filtros
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* ── Content (with free-tier lock overlay covering everything) ── */}
      <div className="flex-1 p-4 md:p-6 relative">
        {tier === 'free' && (
          <div
            className="absolute inset-0 z-10 flex flex-col items-center justify-center cursor-pointer rounded-2xl m-4 md:m-6"
            onClick={() => setShowUpgradeModal(true)}
            style={{
              backdropFilter: "blur(8px)",
              WebkitBackdropFilter: "blur(8px)",
              backgroundColor: "rgba(255, 255, 255, 0.3)"
            }}
          >
            <div className="bg-white/95 backdrop-blur-sm rounded-3xl px-10 py-8 shadow-2xl border border-slate-200 text-center max-w-[320px]">
              <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center mx-auto mb-4 shadow-lg shadow-orange-200">
                <LockIcon className="h-7 w-7 text-white" />
              </div>
              {total > 0 && (
                <p className="text-sm font-black text-orange-600 mb-1 uppercase tracking-tight">
                  {total} {total === 1 ? 'alerta encontrado' : 'alertas encontrados'}
                </p>
              )}
              <p className="text-base font-bold text-slate-800 mb-6 leading-tight">
                Central de Alertas completa disponível no plano Pro
              </p>
              <div className="inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-sm font-black shadow-lg hover:shadow-xl transition-all hover:scale-105 active:scale-95">
                <ZapIcon className="h-4 w-4" />
                Fazer Upgrade Agora
              </div>
            </div>
          </div>
        )}

        <div className={cn(
          "bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-h-[400px]",
          tier === 'free' && "select-none"
        )}>
          {alertsLoading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
              <p className="text-sm text-slate-500 font-medium">Carregando alertas...</p>
            </div>
          ) : filteredAlerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="h-16 w-16 rounded-full bg-emerald-50 flex items-center justify-center mb-4">
                <CheckCircle2 className="h-8 w-8 text-emerald-500" />
              </div>
              <h3 className="text-lg font-black text-slate-800 mb-1">Tudo em ordem!</h3>
              <p className="text-slate-500 text-sm max-w-xs">
                {activeFilters.length > 0 || searchMLB
                  ? "Nenhum alerta para os filtros selecionados."
                  : "Nenhum alerta pendente. O robô continua monitorando seus anúncios."}
              </p>
              {(activeFilters.length > 0 || searchMLB) && (
                <Button
                  variant="link"
                  className="mt-2 text-blue-600 font-bold"
                  onClick={() => { setActiveFilters([]); setSearchMLB(""); }}
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                  <TableHead className="font-black text-slate-500 text-[11px] uppercase tracking-widest w-36">MLB</TableHead>
                  <TableHead className="font-black text-slate-500 text-[11px] uppercase tracking-widest w-56">Motivo</TableHead>
                  <TableHead className="font-black text-slate-500 text-[11px] uppercase tracking-widest">Descrição</TableHead>
                  <TableHead className="font-black text-slate-500 text-[11px] uppercase tracking-widest w-28 text-right">Data</TableHead>
                  <TableHead className="w-20" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAlerts.map((alert: any) => {
                  const snippet = getSnippet(alert.message);
                  const isDismissing = dismissingId === alert.id;

                  return (
                    <TableRow
                      key={alert.id}
                      className="hover:bg-blue-50/30 cursor-pointer transition-colors group"
                      onClick={() => setSelectedAlert(alert)}
                    >
                      <TableCell className="py-4">
                        <Badge className="bg-primary text-white border-none text-[10px] font-black px-2 py-0.5 rounded-md">
                          {alert.mlb_id || "—"}
                        </Badge>
                      </TableCell>

                      <TableCell className="py-4">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                          <span className="text-sm font-semibold text-slate-700 leading-tight truncate max-w-[180px]">
                            {alert.title || "Diagnóstico"}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="py-4 max-w-xs">
                        <span className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                          {snippet || "Clique para ver o diagnóstico completo"}
                        </span>
                      </TableCell>

                      <TableCell className="py-4 text-right">
                        <span className="text-[11px] text-slate-400 font-medium">
                          {new Date(alert.created_at).toLocaleDateString("pt-BR")}
                        </span>
                      </TableCell>

                      <TableCell className="py-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 w-8 p-0 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                            onClick={() => setSelectedAlert(alert)}
                            title="Ver detalhes"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className={cn(
                              "h-8 w-8 p-0 rounded-lg",
                              isDismissing ? "text-slate-300" : "text-slate-400 hover:text-emerald-600 hover:bg-emerald-50"
                            )}
                            disabled={isDismissing}
                            onClick={() => handleMarkAsRead(alert.id)}
                            title="Marcar como concluído"
                          >
                            {isDismissing
                              ? <Loader2 className="h-4 w-4 animate-spin" />
                              : <CheckCircle2 className="h-4 w-4" />}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          {!alertsLoading && total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
              <p className="text-xs font-medium text-slate-500">
                {(page - 1) * (alertsPage?.pageSize ?? 50) + 1}–{Math.min(page * (alertsPage?.pageSize ?? 50), total)} de {total} alertas
              </p>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" className="gap-1 font-bold" disabled={page <= 1 || alertsFetching} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  <ChevronLeft className="h-4 w-4" /> Anterior
                </Button>
                <span className="text-xs font-bold text-slate-600 tabular-nums">Página {page} de {pages}</span>
                <Button variant="outline" size="sm" className="gap-1 font-bold" disabled={page >= pages || alertsFetching} onClick={() => setPage((p) => Math.min(pages, p + 1))}>
                  Próximo <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Detail Dialog ───────────────────────────────────────── */}
      <Dialog open={!!selectedAlert} onOpenChange={(open) => !open && setSelectedAlert(null)}>
        <DialogContent className="max-w-lg rounded-2xl p-0 overflow-hidden gap-0">
          {selectedAlert && (() => {
            const { lines } = parseMessage(selectedAlert.message);
            const thumbnail = selectedAlert.thumbnail || null;
            const isDismissing = dismissingId === selectedAlert.id;

            return (
              <>
                <div className="bg-gradient-to-r from-blue-600 to-blue-500 p-6 pb-5">
                  <DialogHeader>
                    <div className="flex items-center gap-3 mb-3">
                      <div className="h-12 w-12 rounded-xl overflow-hidden bg-white/10 border border-white/20 flex-shrink-0 flex items-center justify-center">
                        {thumbnail ? (
                          <img src={thumbnail.replace("http://", "https://")} alt="" className="h-full w-full object-contain p-1" />
                        ) : (
                          <Package className="h-5 w-5 text-white/70" />
                        )}
                      </div>
                      <div>
                        <Badge className="bg-white/20 text-white border-none text-[10px] font-black mb-1">
                          {selectedAlert.mlb_id || "ANÚNCIO"}
                        </Badge>
                        <DialogTitle className="text-white text-base font-black leading-tight">
                          {selectedAlert.title || "Diagnóstico do Robô"}
                        </DialogTitle>
                      </div>
                    </div>
                  </DialogHeader>
                  <p className="text-blue-100 text-[11px] font-medium">
                    {new Date(selectedAlert.created_at).toLocaleString("pt-BR")}
                  </p>
                </div>

                <div className="p-6 space-y-4">
                  <div className="space-y-2">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                      Diagnóstico Completo
                    </p>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 max-h-64 overflow-y-auto space-y-2">
                      {lines.map((line, i) => {
                        if (!line.trim()) return null;
                        const isFirst = i === 0;
                        const isAction =
                          line.includes("Atenção") ||
                          line.includes("Verifique") ||
                          line.includes("Considere") ||
                          line.includes("Recomendação");

                        return (
                          <p
                            key={i}
                            className={cn(
                              "text-sm leading-relaxed",
                              isFirst
                                ? "font-bold text-slate-800 border-b border-slate-200 pb-2 mb-1"
                                : isAction
                                  ? "text-amber-800 font-semibold bg-amber-50 -mx-1.5 px-2 py-1.5 rounded-lg border border-amber-200/50"
                                  : "text-slate-600"
                            )}
                          >
                            {line}
                          </p>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <Button
                      variant="outline"
                      className="flex-1 font-bold h-10 border-blue-200 text-blue-600 hover:bg-primary hover:text-white hover:border-blue-600 transition-all gap-2 rounded-xl"
                      onClick={() => { setSelectedAlert(null); navigate(`/pricing?itemId=${selectedAlert.mlb_id}`); }}
                    >
                      <ExternalLink className="h-4 w-4" />
                      Ver Anúncio
                    </Button>
                    <Button
                      className="flex-1 font-bold h-10 bg-emerald-500 hover:bg-emerald-600 text-white gap-2 rounded-xl shadow-md shadow-emerald-200"
                      disabled={isDismissing}
                      onClick={() => handleMarkAsRead(selectedAlert.id)}
                    >
                      {isDismissing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      Marcar como Concluído
                    </Button>
                  </div>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
      <UpgradeModal
        open={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        feature="Central de Alertas"
      />
    </div>
  );
}
