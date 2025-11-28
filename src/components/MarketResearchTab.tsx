import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileSearch } from "lucide-react";
import { toast } from "sonner";

interface Task {
  id: string;
  name: string;
  status?: {
    status: string;
    color: string;
  };
  tags?: Array<{
    name: string;
    tag_fg: string;
    tag_bg: string;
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
}

export function MarketResearchTab({ tasks }: MarketResearchTabProps) {
  const navigate = useNavigate();
  const [researches, setResearches] = useState<Record<string, MarketResearch[]>>({});
  const [loading, setLoading] = useState(true);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [listDialogOpen, setListDialogOpen] = useState(false);

  // Filtrar tarefas com tag "pesquisa de mercado"
  const marketResearchTasks = tasks.filter(task => 
    task.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado"))
  );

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

      if (error) {
        console.error("Error loading market researches:", error);
        toast.error("Erro ao carregar pesquisas");
        return;
      }

      // Criar um mapa de task_id -> array de research
      const researchMap: Record<string, MarketResearch[]> = {};
      data?.forEach(research => {
        if (!researchMap[research.clickup_task_id]) {
          researchMap[research.clickup_task_id] = [];
        }
        researchMap[research.clickup_task_id].push(research);
      });
      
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

  if (marketResearchTasks.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6 text-center text-muted-foreground">
          <FileSearch className="mx-auto h-12 w-12 mb-4 opacity-50" />
          <p>Nenhuma tarefa de pesquisa de mercado encontrada</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="space-y-4">
        {marketResearchTasks.map(task => {
          const taskResearches = researches[task.id] || [];
          const hasResearch = taskResearches.length > 0;

          return (
            <Card key={task.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <CardTitle className="text-lg">{task.name}</CardTitle>
                    <div className="flex gap-2 mt-2">
                      {task.tags?.map((tag, idx) => (
                        <Badge 
                          key={idx} 
                          variant="outline"
                          style={{ 
                            backgroundColor: tag.tag_bg + '20',
                            color: tag.tag_fg,
                            borderColor: tag.tag_bg
                          }}
                        >
                          {tag.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  {task.status && (
                    <Badge 
                      variant="outline"
                      style={{ 
                        backgroundColor: task.status.color + '20',
                        color: task.status.color,
                        borderColor: task.status.color
                      }}
                    >
                      {task.status.status}
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {hasResearch ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <FileSearch className="h-4 w-4" />
                      <span>{taskResearches.length} pesquisa{taskResearches.length > 1 ? 's' : ''} disponível{taskResearches.length > 1 ? 'eis' : ''}</span>
                    </div>
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={() => openResearchList(task.id)}
                    >
                      Ver Pesquisas de Mercado
                    </Button>
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">
                    Pesquisa ainda não disponível
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={listDialogOpen} onOpenChange={setListDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Pesquisas de Mercado</DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh]">
            {selectedTaskId && researches[selectedTaskId] && (
              <div className="space-y-3 pr-4">
                {researches[selectedTaskId].map(research => (
                  <Card 
                    key={research.id}
                    className="cursor-pointer hover:bg-muted/50 transition-colors"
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
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  );
}
