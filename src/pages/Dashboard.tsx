import { useEffect, useState } from "react";
import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";
import { invokeFunction } from "@/lib/supabaseClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { TrendingUp, FileText } from "lucide-react";

interface Task {
  id: string;
  name: string;
  status: {
    status: string;
    color: string;
    type: string;
  };
  due_date: string | null;
  date_created: string;
  date_done: string | null;
  assignees: Array<{
    username: string;
    email: string;
  }>;
  custom_fields: Array<{
    name: string;
    value: any;
  }>;
  list?: {
    id: string;
    name: string;
  };
  tags?: Array<{
    name: string;
    tag_fg: string;
    tag_bg: string;
  }>;
}

interface List {
  id: string;
  name: string;
}

interface Folder {
  id: string;
  name: string;
  lists: List[];
}

export default function Dashboard() {
  useAuth();
  
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);
  const [clientData, setClientData] = useState<{
    anuncios: number;
    pesquisa_mercado: number;
  }>({ anuncios: 0, pesquisa_mercado: 0 });
  const [metrics, setMetrics] = useState<{
    anunciosCriados: number;
    pesquisaFeita: number;
  }>({ anunciosCriados: 0, pesquisaFeita: 0 });

  useEffect(() => {
    loadFolders();
  }, []);

  const loadFolders = async () => {
    try {
      const { data, error } = await invokeFunction("clickup-get-folders");
      
      if (error) {
        console.error("Error loading folders:", error);
        toast.error("Erro ao carregar pastas do ClickUp");
        return;
      }

      setFolders(data.folders || []);
    } catch (error) {
      console.error("Error loading folders:", error);
      toast.error("Erro ao carregar pastas do ClickUp");
    }
  };

  const loadClientData = async (folderId: string) => {
    try {
      const { data, error } = await invokeFunction("get-client-data", {
        body: { folderId },
      });
      
      if (error) {
        console.error("Error loading client data:", error);
        return;
      }

      setClientData({
        anuncios: data.anuncios || 0,
        pesquisa_mercado: data.pesquisa_mercado || 0,
      });
    } catch (error) {
      console.error("Error loading client data:", error);
    }
  };

  const loadTasks = async (folderId: string) => {
    setLoading(true);
    try {
      const folder = folders.find(f => f.id === folderId);
      if (!folder) return;

      const listIds = folder.lists.map(list => list.id);

      const { data, error } = await invokeFunction("clickup-get-tasks", {
        body: { listIds },
      });
      
      if (error) {
        console.error("Error loading tasks:", error);
        toast.error("Erro ao carregar tarefas");
        return;
      }

      const allTasks = data.tasks || [];
      setTasks(allTasks);

      // Calculate metrics
      const demandaAnuncioList = folder.lists.find(l => l.name === "Demanda Anúncio");
      const anuncioTasks = demandaAnuncioList 
        ? allTasks.filter((t: Task) => t.list?.id === demandaAnuncioList.id)
        : [];
      const anunciosCriados = anuncioTasks.length * 3;

      const pesquisaTasks = allTasks.filter((t: Task) => 
        t.tags?.some((tag: any) => tag.name.toLowerCase().includes("pesquisa de mercado"))
      );
      
      const pesquisaFeita = pesquisaTasks.reduce((sum: number, task: Task) => {
        const qntdField = task.custom_fields?.find(
          (f: any) => f.name === "Qntd de produto"
        );
        const value = qntdField?.value ? parseInt(qntdField.value) : 0;
        return sum + value;
      }, 0);

      setMetrics({ anunciosCriados, pesquisaFeita });
    } catch (error) {
      console.error("Error loading tasks:", error);
      toast.error("Erro ao carregar tarefas");
    } finally {
      setLoading(false);
    }
  };

  const handleFolderChange = (folderId: string) => {
    setSelectedFolderId(folderId);
    loadClientData(folderId);
    loadTasks(folderId);
  };

  const formatDate = (timestamp: string | null) => {
    if (!timestamp) return "-";
    return new Date(parseInt(timestamp)).toLocaleDateString("pt-BR");
  };


  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <AppSidebar />
        
        <main className="flex-1 p-6">
          <div className="mb-6 flex items-center gap-4">
            <SidebarTrigger />
            <h1 className="text-3xl font-bold">Dashboard ClickUp</h1>
          </div>

          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Selecionar Cliente</CardTitle>
            </CardHeader>
            <CardContent>
              <Select value={selectedFolderId} onValueChange={handleFolderChange}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecione um cliente" />
                </SelectTrigger>
                <SelectContent>
                  {folders.map((folder) => (
                    <SelectItem key={folder.id} value={folder.id}>
                      {folder.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          {selectedFolderId && (
            <div className="grid gap-4 md:grid-cols-2 mb-6">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Anúncios</CardTitle>
                  <FileText className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{metrics.anunciosCriados} / {clientData.anuncios}</div>
                  <Progress 
                    value={(metrics.anunciosCriados / clientData.anuncios) * 100} 
                    className="mt-2"
                  />
                  <p className="text-xs text-muted-foreground mt-2">
                    {clientData.anuncios - metrics.anunciosCriados} anúncios restantes
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Pesquisa de Mercado</CardTitle>
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{metrics.pesquisaFeita} / {clientData.pesquisa_mercado}</div>
                  <Progress 
                    value={(metrics.pesquisaFeita / clientData.pesquisa_mercado) * 100} 
                    className="mt-2"
                  />
                  <p className="text-xs text-muted-foreground mt-2">
                    {clientData.pesquisa_mercado - metrics.pesquisaFeita} pesquisas restantes
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <Card key={i}>
                  <CardContent className="p-6">
                    <Skeleton className="h-6 w-3/4 mb-2" />
                    <Skeleton className="h-4 w-1/2" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : tasks.length > 0 ? (
            <div className="grid gap-3">
              {tasks.map((task) => (
                <Card key={task.id} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <h3 className="font-medium text-sm leading-tight flex-1">{task.name}</h3>
                      <Badge 
                        className="shrink-0"
                        style={{ 
                          backgroundColor: task.status.color,
                          color: '#fff'
                        }}
                      >
                        {task.status.status}
                      </Badge>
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
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : selectedFolderId ? (
            <Card>
              <CardContent className="p-6 text-center text-muted-foreground">
                Nenhuma tarefa encontrada para este cliente.
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-6 text-center text-muted-foreground">
                Selecione um cliente para visualizar as tarefas e métricas.
              </CardContent>
            </Card>
          )}
        </main>
      </div>
    </SidebarProvider>
  );
}
