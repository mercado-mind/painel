import { AlertTriangle, CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { SyncStatus, SyncStage } from "@/hooks/useSyncStatus";

const StageIcon = ({ status }: { status: SyncStage["status"] }) => {
  if (status === "running") return <Loader2 className="h-4 w-4 animate-spin text-blue-600" />;
  if (status === "completed") return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
  if (status === "failed") return <XCircle className="h-4 w-4 text-red-600" />;
  if (status === "partial") return <AlertTriangle className="h-4 w-4 text-amber-600" />;
  return <Circle className="h-4 w-4 text-slate-300" />;
};

export function SyncProgressDialog({ open, onOpenChange, sync }: { open: boolean; onOpenChange: (open: boolean) => void; sync?: SyncStatus }) {
  const finished = ["completed", "partial", "failed"].includes(sync?.status || "");
  const progress = sync?.progress || 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Sincronização do Mercado Livre</DialogTitle>
          <DialogDescription>
            {finished ? "Veja o que foi concluído e o que precisa de atenção." : "A varredura continua em segundo plano, mesmo se você fechar esta janela."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-700">Progresso geral</span>
              <span className="font-bold text-blue-600">{progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-blue-600 transition-all duration-500" style={{ width: `${Math.max(progress, 2)}%` }} />
            </div>
          </div>

          {(sync?.total_items || 0) > 0 && (
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-slate-50 p-2"><strong className="block text-base text-slate-900">{sync?.total_items}</strong>Encontrados</div>
              <div className="rounded-lg bg-emerald-50 p-2"><strong className="block text-base text-emerald-700">{sync?.processed_items}</strong>Processados</div>
              <div className="rounded-lg bg-red-50 p-2"><strong className="block text-base text-red-700">{sync?.failed_items}</strong>Com falha</div>
            </div>
          )}

          <div className="space-y-2">
            {(sync?.stages || []).map(stage => (
              <div key={stage.key} className="flex gap-3 rounded-lg border border-slate-100 p-3">
                <StageIcon status={stage.status} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{stage.label}</p>
                  {stage.detail && <p className="text-xs text-slate-500">{stage.detail}</p>}
                </div>
              </div>
            ))}
          </div>

          {(sync?.errors?.length || 0) > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="mb-2 text-sm font-bold text-amber-900">Pontos que precisam de atenção</p>
              <ul className="space-y-1 text-xs text-amber-800">
                {sync!.errors!.slice(0, 5).map((error, index) => <li key={`${error.at}-${index}`}>• {error.message}</li>)}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>{finished ? "Fechar" : "Continuar em segundo plano"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
