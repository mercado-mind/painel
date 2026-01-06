import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FileSearch, Package } from "lucide-react";
import { toast } from "sonner";

interface Task {
  id: string;
  name: string;
  date_created: string;
  custom_id?: string | null;
  due_date?: string | null;
  date_done?: string | null;
  status?: {
    status: string;
    color: string;
  };
  tags?: Array<{
    name: string;
    tag_fg: string;
    tag_bg: string;
  }>;
  list?: {
    id: string;
    name: string;
  };
  custom_fields?: Array<{
    name: string;
    value: any;
  }>;
  assignees?: Array<{
    username: string;
    email: string;
  }>;
}

interface MarketResearch {
  id: string;
  clickup_task_id: string;
  query: string;
  url: string;
  timestamp: string;
  specialist_review: string | null;
  research_data: any;
}

interface MarketResearchTabProps {
  tasks: Task[];
  dataInicio: string | null;
}

// Calculate cutoff date based on client's data_inicio (monthly reset on the same day)
const getCutoffDate = (dataInicio: string | null): { cutoffTimestamp: number; currentPeriodStart: Date; nextReset: Date } => {
  if (!dataInicio) return { cutoffTimestamp: 0, currentPeriodStart: new Date(0), nextReset: new Date(0) };

  const startDate = new Date(dataInicio);
  const currentDate = new Date();

  // Get the day of month from start date (reset day)
  const resetDay = startDate.getDate();

  // Calculate current period start (last reset date)
  const currentPeriodStart = new Date(currentDate.getFullYear(), currentDate.getMonth(), resetDay);

  // If today's day is before the reset day, the current period started last month
  if (currentDate.getDate() < resetDay) {
    currentPeriodStart.setMonth(currentPeriodStart.getMonth() - 1);
  }

  // Calculate next reset date (always one month after current period start)
  const nextReset = new Date(currentPeriodStart);
  nextReset.setMonth(nextReset.getMonth() + 1);

  // Set time to start of day for accurate comparison
  currentPeriodStart.setHours(0, 0, 0, 0);

  return {
    cutoffTimestamp: currentPeriodStart.getTime(),
    currentPeriodStart: currentPeriodStart,
    nextReset: nextReset
  };
};

export function MarketResearchTab({ tasks, dataInicio }: MarketResearchTabProps) {
  const navigate = useNavigate();
  const [researches, setResearches] = useState<Record<string, MarketResearch[]>>({});
  const [loading, setLoading] = useState(true);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [listDialogOpen, setListDialogOpen] = useState(false);
  const [showAllResearches, setShowAllResearches] = useState(false);
  const [dateFilter, setDateFilter] = useState({ start: "", end: "" });

  // Debug: Log tasks received
  console.log('[MarketResearchTab] Total tasks received:', tasks.length);
  console.log('[MarketResearchTab] dataInicio:', dataInicio);

  // Filter tasks with "pesquisa de mercado" tag
  const allMarketResearchTasks = tasks.filter(task =>
    task.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado"))
  );

  console.log('[MarketResearchTab] Tasks with "pesquisa de mercado" tag:', allMarketResearchTasks.length);
  console.log('[MarketResearchTab] Task IDs (id and custom_id):', allMarketResearchTasks.map(t => ({ id: t.id, custom_id: t.custom_id, name: t.name })));

  // Apply period filter to taskss
  const getFilteredTasks = () => {
    if (showAllResearches) {
      // Apply date filter if set
      if (!dateFilter.start && !dateFilter.end) {
        return allMarketResearchTasks;
      }

      return allMarketResearchTasks.filter((task) => {
        const taskDate = new Date(parseInt(task.date_created));
        const startDate = dateFilter.start ? new Date(dateFilter.start) : null;
        const endDate = dateFilter.end ? new Date(dateFilter.end + "T23:59:59") : null;

        if (startDate && taskDate < startDate) return false;
        if (endDate && taskDate > endDate) return false;
        return true;
      });
    }

    // Default: filter by current period
    if (!dataInicio) return allMarketResearchTasks;

    const { cutoffTimestamp } = getCutoffDate(dataInicio);
    return allMarketResearchTasks.filter((task) => {
      const taskCreatedTimestamp = parseInt(task.date_created);
      return taskCreatedTimestamp >= cutoffTimestamp;
    });
  };

  const marketResearchTasks = getFilteredTasks();

  // Helper function to get researches for a task (checking both id and custom_id)
  const getTaskResearches = (task: Task): MarketResearch[] => {
    // First try with task.id (long numeric format)
    if (researches[task.id]) {
      return researches[task.id];
    }
    // Then try with custom_id (short alphanumeric format like "86adjq3j3")
    if (task.custom_id && researches[task.custom_id]) {
      return researches[task.custom_id];
    }
    return [];
  };

  useEffect(() => {
    loadResearches();
  }, []);

  const loadResearches = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('market_research')
        .select('*')
        .order('timestamp', { ascending: false });

      console.log('[MarketResearchTab] Researches from DB:', data?.length || 0);

      if (error) {
        console.error("Error loading market researches:", error);
        toast.error("Erro ao carregar pesquisas");
        return;
      }

      // Create a map of task_id -> array of research
      const researchMap: Record<string, MarketResearch[]> = {};
      data?.forEach(research => {
        if (!researchMap[research.clickup_task_id]) {
          researchMap[research.clickup_task_id] = [];
        }
        researchMap[research.clickup_task_id].push(research);
      });

      console.log('[MarketResearchTab] Research map keys (clickup_task_ids):', Object.keys(researchMap));
      console.log('[MarketResearchTab] Sample research data:', data?.[0]);

      setResearches(researchMap);
    } catch (error) {
      console.error("Error loading researches:", error);
      toast.error("Erro ao carregar pesquisas");
    } finally {
      setLoading(false);
    }
  };

  const openResearchList = (taskId: string) => {
    setSelectedTaskId(taskId);
    setListDialogOpen(true);
  };

  const openResearchDetails = (researchId: string) => {
    navigate(`/pesquisa-mercado/${researchId}`);
  };

  const toggleShowAllResearches = () => {
    setShowAllResearches(!showAllResearches);
    if (showAllResearches) {
      // Resetting to period view, clear date filters
      setDateFilter({ start: "", end: "" });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map(i => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-6 w-3/4" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-4 w-full mb-2" />
              <Skeleton className="h-4 w-2/3" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <>
      {/* Filter Card */}
      <Card className="mb-6">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">
            {showAllResearches ? "Filtrar por Período" : "Todas as Pesquisas"}
          </CardTitle>
          <Button
            variant={showAllResearches ? "default" : "outline"}
            size="sm"
            onClick={toggleShowAllResearches}
          >
            {showAllResearches ? "Voltar" : "Ver Todas as Pesquisas"}
          </Button>
        </CardHeader>
        {showAllResearches && (
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="research-start-date">Data Inicial</Label>
                <Input
                  id="research-start-date"
                  type="date"
                  value={dateFilter.start}
                  onChange={(e) => setDateFilter(prev => ({ ...prev, start: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="research-end-date">Data Final</Label>
                <Input
                  id="research-end-date"
                  type="date"
                  value={dateFilter.end}
                  onChange={(e) => setDateFilter(prev => ({ ...prev, end: e.target.value }))}
                />
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      {marketResearchTasks.length === 0 ? (
        <Card>
          <CardContent className="pt-6 text-center text-muted-foreground">
            <FileSearch className="mx-auto h-12 w-12 mb-4 opacity-50" />
            <p>Nenhuma tarefa de pesquisa de mercado encontrada</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {marketResearchTasks.map(task => {
            const taskResearches = getTaskResearches(task);
            const hasResearch = taskResearches.length > 0;
            // Use custom_id for research lookup if available, otherwise use id
            const researchKey = (task.custom_id && researches[task.custom_id]) ? task.custom_id : task.id;

            // Get quantity of products from custom fields
            const qntdProdutoField = task.custom_fields?.find(
              (f) => f.name === "Qntd de produto"
            );
            const qntdProduto = qntdProdutoField?.value || "0";

            const formatDate = (timestamp: string | null | undefined) => {
              if (!timestamp) return "-";
              return new Date(parseInt(timestamp)).toLocaleDateString("pt-BR");
            };

            return (
              <Card key={task.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-4 mb-3">
                    <div className="flex-1">
                      <h3 className="font-medium text-sm leading-tight mb-2">{task.name}</h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="text-xs">
                          {task.list?.name || "Lista desconhecida"}
                        </Badge>
                        <Badge variant="secondary" className="text-xs">
                          ID: {task.custom_id || task.id}
                        </Badge>
                        <Badge variant="default" className="text-xs">
                          <Package className="h-3 w-3 mr-1" />
                          Qntd Produtos: {qntdProduto}
                        </Badge>
                      </div>
                    </div>
                    {task.status ? (
                      <Badge
                        className="shrink-0"
                        style={{
                          backgroundColor: task.status.color,
                          color: '#fff'
                        }}
                      >
                        {task.status.status}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="shrink-0">
                        Sem status
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <p className="text-muted-foreground mb-1">Criação</p>
                      <p className="font-medium">{formatDate(task.date_created)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground mb-1">Entrega</p>
                      <p className="font-medium">{formatDate(task.due_date)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground mb-1">Conclusão</p>
                      <p className="font-medium">{formatDate(task.date_done)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground mb-1">Responsável</p>
                      <p className="font-medium">{task.assignees?.[0]?.username || "-"}</p>
                    </div>
                  </div>

                  {/* Research Info */}
                  {hasResearch ? (
                    <div className="flex items-center justify-between pt-3 mt-3 border-t">
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <FileSearch className="h-4 w-4" />
                        <span>{taskResearches.length} pesquisa{taskResearches.length > 1 ? 's' : ''} disponível{taskResearches.length > 1 ? 'eis' : ''}</span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openResearchList(researchKey)}
                      >
                        Ver Pesquisas de Mercado
                      </Button>
                    </div>
                  ) : (
                    <div className="text-sm text-muted-foreground pt-3 mt-3 border-t">
                      Pesquisa ainda não disponível
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={listDialogOpen} onOpenChange={setListDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Pesquisas de Mercado</DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh]">
            {selectedTaskId && researches[selectedTaskId] && (
              <div className="space-y-3 pr-4">
                {researches[selectedTaskId].map(research => {
                  const result = research.research_data?.research_result?.toLowerCase();
                  let cardStyle = "cursor-pointer hover:bg-muted/50 transition-colors";

                  if (result === 'sim') {
                    cardStyle = "cursor-pointer bg-green-50 hover:bg-green-100 border-green-200 transition-colors";
                  } else if (result === 'não' || result === 'nao') {
                    cardStyle = "cursor-pointer bg-red-50 hover:bg-red-100 border-red-200 transition-colors";
                  } else if (result) {
                    cardStyle = "cursor-pointer bg-yellow-50 hover:bg-yellow-100 border-yellow-200 transition-colors";
                  }

                  return (
                    <Card
                      key={research.id}
                      className={cardStyle}
                      onClick={() => openResearchDetails(research.id)}
                    >
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base">{research.query}</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-2 text-sm">
                          {research.specialist_review && (
                            <p className="text-muted-foreground line-clamp-2">
                              {research.specialist_review}
                            </p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {new Date(research.timestamp).toLocaleString('pt-BR')}
                          </p>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  );
}
