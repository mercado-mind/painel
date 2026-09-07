import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface HierarchyTask {
  id: string;
  name: string;
  parent?: string | null;
  status?: { status?: string; color?: string; type?: string };
  due_date?: string | null;
  date_created: string;
  date_done?: string | null;
  assignees?: Array<{ username: string; email?: string }>;
  list?: { id: string; name: string };
}

const formatTimestamp = (value?: string | null) =>
  value ? new Date(Number(value)).toLocaleDateString("pt-BR") : "-";

const statusStyle = (color?: string) => {
  if (!color || color.startsWith("var(")) return undefined;
  return { backgroundColor: color, color: "#fff" };
};

function TaskDetails({ task, child = false }: { task: HierarchyTask; child?: boolean }) {
  return (
    <Card className={cn("transition-shadow", child ? "border-l-4 border-l-slate-200 shadow-none" : "hover:shadow-md")}>
      <CardContent className={cn("p-4", child && "bg-slate-50/50")}>
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-medium text-sm leading-tight mb-2">{task.name}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-xs">{task.list?.name || "Lista desconhecida"}</Badge>
              <Badge variant="secondary" className="text-xs">ID: {task.id}</Badge>
              {child && <Badge variant="outline" className="text-xs">Subtarefa</Badge>}
            </div>
          </div>
          <Badge className="shrink-0 bg-slate-700 text-white" style={statusStyle(task.status?.color)}>
            {task.status?.status?.trim() || "Status não informado"}
          </Badge>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div><p className="text-muted-foreground mb-1">Criação</p><p className="font-medium">{formatTimestamp(task.date_created)}</p></div>
          <div><p className="text-muted-foreground mb-1">Entrega</p><p className="font-medium">{formatTimestamp(task.due_date)}</p></div>
          <div><p className="text-muted-foreground mb-1">Conclusão</p><p className="font-medium">{formatTimestamp(task.date_done)}</p></div>
          <div><p className="text-muted-foreground mb-1">Responsável</p><p className="font-medium">{task.assignees?.[0]?.username || "-"}</p></div>
        </div>
      </CardContent>
    </Card>
  );
}

export function TaskHierarchyList({ tasks }: { tasks: HierarchyTask[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const { roots, childrenByParent } = useMemo(() => {
    const knownIds = new Set(tasks.map((task) => task.id));
    const children = new Map<string, HierarchyTask[]>();
    const rootTasks: HierarchyTask[] = [];
    tasks.forEach((task) => {
      if (task.parent && knownIds.has(task.parent)) {
        const group = children.get(task.parent) || [];
        group.push(task);
        children.set(task.parent, group);
      } else {
        rootTasks.push(task);
      }
    });
    return { roots: rootTasks, childrenByParent: children };
  }, [tasks]);

  const toggle = (taskId: string) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(taskId)) next.delete(taskId);
    else next.add(taskId);
    return next;
  });

  return (
    <div className="grid gap-3">
      {roots.map((task) => {
        const children = childrenByParent.get(task.id) || [];
        const isExpanded = expanded.has(task.id);
        return (
          <div key={task.id} className="space-y-2">
            <div className="relative">
              {children.length > 0 && (
                <Button type="button" variant="outline" size="sm" className="absolute z-10 right-3 bottom-3 h-8" onClick={() => toggle(task.id)} aria-expanded={isExpanded}>
                  {isExpanded ? <ChevronDown className="h-4 w-4 mr-1" /> : <ChevronRight className="h-4 w-4 mr-1" />}
                  {children.length} subtarefa{children.length === 1 ? "" : "s"}
                </Button>
              )}
              <TaskDetails task={task} />
            </div>
            {isExpanded && children.length > 0 && (
              <div className="ml-4 md:ml-8 grid gap-2">
                {children.map((child) => <TaskDetails key={child.id} task={child} child />)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
