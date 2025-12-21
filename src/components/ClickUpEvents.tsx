import { useClickUpEvents } from '@/hooks/useClickUpEvents';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Trash2, Activity, CheckCircle2, Clock } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';

export const ClickUpEvents = () => {
  const { events, isConnected, clearEvents } = useClickUpEvents();

  const getEventIcon = (eventType: string) => {
    if (eventType.includes('taskStatusUpdated')) return <CheckCircle2 className="w-4 h-4" />;
    if (eventType.includes('taskCreated')) return <Activity className="w-4 h-4" />;
    return <Clock className="w-4 h-4" />;
  };

  const getEventColor = (eventType: string) => {
    if (eventType.includes('taskStatusUpdated')) return 'default';
    if (eventType.includes('taskCreated')) return 'secondary';
    return 'outline';
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Activity className="w-5 h-5" />
              Eventos do ClickUp
            </CardTitle>
            <CardDescription>
              Atualizações em tempo real das tarefas
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={isConnected ? 'default' : 'destructive'}>
              {isConnected ? 'Conectado' : 'Desconectado'}
            </Badge>
            {events.length > 0 && (
              <Button 
                variant="outline" 
                size="sm" 
                onClick={clearEvents}
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Limpar
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Activity className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>Aguardando eventos do ClickUp...</p>
            <p className="text-sm mt-2">
              Configure o webhook no ClickUp apontando para sua Edge Function
            </p>
          </div>
        ) : (
          <ScrollArea className="h-[500px] pr-4">
            <div className="space-y-3">
              {events.map((event, index) => (
                <div 
                  key={`${event.webhook_id}-${index}`}
                  className="p-4 border rounded-lg bg-card hover:bg-accent/50 transition-colors"
                >
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2">
                      {getEventIcon(event.event)}
                      <Badge variant={getEventColor(event.event)}>
                        {event.event}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(event.timestamp), {
                        addSuffix: true,
                        locale: ptBR
                      })}
                    </span>
                  </div>
                  
                  {event.task_data?.name && (
                    <p className="font-medium mb-1">{event.task_data.name}</p>
                  )}
                  
                  {event.history_items?.length > 0 && (
                    <div className="text-sm text-muted-foreground space-y-1">
                      {event.history_items.map((item: any, idx: number) => (
                        <div key={idx} className="flex items-center gap-2">
                          {item.field && (
                            <span className="capitalize">
                              {item.field}: 
                              {item.before && (
                                <span className="line-through mx-1">{item.before}</span>
                              )}
                              {item.after && (
                                <span className="font-medium mx-1">{item.after}</span>
                              )}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  
                  <div className="mt-2 text-xs text-muted-foreground">
                    Task ID: {event.task_id}
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  );
};
