import { useEffect, useState } from "react";
import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";
import { invokeFunction } from "@/lib/supabaseClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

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
  const [selectedListId, setSelectedListId] = useState<string>("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);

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

  const loadTasks = async (listId: string) => {
    setLoading(true);
    try {
      const { data, error } = await invokeFunction("clickup-get-tasks", {
        body: { listId },
      });
      
      if (error) {
        console.error("Error loading tasks:", error);
        toast.error("Erro ao carregar tarefas");
        return;
      }

      setTasks(data.tasks || []);
    } catch (error) {
      console.error("Error loading tasks:", error);
      toast.error("Erro ao carregar tarefas");
    } finally {
      setLoading(false);
    }
  };

  const handleListChange = (listId: string) => {
    setSelectedListId(listId);
    loadTasks(listId);
  };

  const formatDate = (timestamp: string | null) => {
    if (!timestamp) return "-";
    return new Date(parseInt(timestamp)).toLocaleDateString("pt-BR");
  };

  const getCustomFieldValue = (task: Task, fieldName: string) => {
    const field = task.custom_fields?.find(f => f.name === fieldName);
    return field?.value || "-";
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
              <CardTitle>Selecionar Lista</CardTitle>
            </CardHeader>
            <CardContent>
              <Select value={selectedListId} onValueChange={handleListChange}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecione uma lista" />
                </SelectTrigger>
                <SelectContent>
                  {folders.map((folder) =>
                    folder.lists.map((list) => (
                      <SelectItem key={list.id} value={list.id}>
                        {folder.name} - {list.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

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
            <div className="space-y-4">
              {tasks.map((task) => (
                <Card key={task.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-4">
                      <CardTitle className="text-lg">{task.name}</CardTitle>
                      <Badge 
                        style={{ 
                          backgroundColor: task.status.color,
                          color: '#fff'
                        }}
                      >
                        {task.status.status}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                      <div>
                        <p className="text-muted-foreground">Data de Criação</p>
                        <p className="font-medium">{formatDate(task.date_created)}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Data de Entrega</p>
                        <p className="font-medium">{formatDate(task.due_date)}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Data de Conclusão</p>
                        <p className="font-medium">{formatDate(task.date_done)}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Responsável</p>
                        <p className="font-medium">
                          {task.assignees?.[0]?.username || "-"}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Preço de Custo</p>
                        <p className="font-medium">
                          R$ {getCustomFieldValue(task, "Preço de Custo")}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Qtd em Estoque</p>
                        <p className="font-medium">
                          {getCustomFieldValue(task, "Qntd em estoque")}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Tempo de Garantia</p>
                        <p className="font-medium">
                          {getCustomFieldValue(task, " Tempo de Garantia")} dias
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Flex Ativo</p>
                        <p className="font-medium">
                          {getCustomFieldValue(task, "Flex Ativo?")}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : selectedListId ? (
            <Card>
              <CardContent className="p-6 text-center text-muted-foreground">
                Nenhuma tarefa encontrada nesta lista.
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-6 text-center text-muted-foreground">
                Selecione uma lista para visualizar as tarefas.
              </CardContent>
            </Card>
          )}
        </main>
      </div>
    </SidebarProvider>
  );
}
