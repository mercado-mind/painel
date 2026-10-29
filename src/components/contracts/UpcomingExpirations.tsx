import { Clock3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export interface UpcomingExpirationItem { key: string; name: string; endDate: Date; daysRemaining: number }

/** "Próximos vencimentos": cartões com cliente, data de fim e dias restantes (painel do funcionário e Central · Contratos). */
export function UpcomingExpirations({ items, onSelect }: { items: UpcomingExpirationItem[]; onSelect?: (key: string) => void }) {
  if (!items.length) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Clock3 className="h-4 w-4" />
          Próximos vencimentos
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {items.map(({ key, name, endDate, daysRemaining }) => (
          <button key={key} type="button" onClick={() => onSelect?.(key)} className="rounded-lg border p-3 text-left transition-colors hover:bg-muted/50">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="mt-1 text-xs text-muted-foreground">{endDate.toLocaleDateString("pt-BR")}</p>
            <Badge variant={daysRemaining <= 7 ? "destructive" : "outline"} className="mt-2">
              {daysRemaining === 0 ? "vence hoje" : `${daysRemaining} dias`}
            </Badge>
          </button>
        ))}
      </CardContent>
    </Card>
  );
}
