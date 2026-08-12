import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Loader2, FileText, Trash2, ArrowRight } from "lucide-react";
import { apiGet, apiDelete } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

interface Draft {
  id: string;
  title: string;
  payload: any;
  created_at: string;
}

interface ScrapedSizeGuide {
  headers: string[];
  rows: Array<Array<string | number | null>>;
}

interface MLDraftsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedOwnerId: string;
  onUseDraft: (payload: any, draftId: string) => void;
}

const getScrapedSizeGuide = (payload: any): ScrapedSizeGuide | null => {
  const guide = payload?.Guia_Tamanhos_Pagina;

  if (!guide || !Array.isArray(guide.headers) || !Array.isArray(guide.rows)) {
    return null;
  }

  return {
    headers: guide.headers.map((header: any) => String(header ?? "")),
    rows: guide.rows.filter((row: any) => Array.isArray(row)),
  };
};

export function MLDraftsDialog({ open, onOpenChange, selectedOwnerId, onUseDraft }: MLDraftsDialogProps) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const fetchDrafts = async () => {
    if (!selectedOwnerId) return;
    setLoading(true);
    try {
      const data = await apiGet("/api/ml/drafts", { owner_id: selectedOwnerId });
      setDrafts(data || []);
    } catch (error: any) {
      console.error("Erro ao buscar rascunhos:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      fetchDrafts();
    }
  }, [open, selectedOwnerId]);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiDelete(`/api/ml/drafts/${id}`);
      setDrafts(prev => prev.filter(d => d.id !== id));
      toast({ title: "Rascunho excluído permanentemente" });
    } catch (error: any) {
      toast({ title: "Erro ao remover rascunho", variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[760px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Rascunhos da Extensão
          </DialogTitle>
          <DialogDescription>
            Selecione um rascunho extraído para iniciar a criação do anúncio.
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground font-medium">Buscando rascunhos...</p>
            </div>
          ) : drafts.length === 0 ? (
            <div className="text-center py-12 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              <FileText className="h-10 w-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm text-slate-500 font-medium">Nenhum rascunho pendente para este vendedor.</p>
              <p className="text-[10px] text-slate-400 mt-1 uppercase tracking-widest">Use a extensão no Mercado Livre para extrair</p>
            </div>
          ) : (
            <ScrollArea className="h-[520px] pr-4">
              <div className="space-y-3">
                {drafts.map((draft) => {
                  const scrapedGuide = getScrapedSizeGuide(draft.payload);

                  return (
                    <div
                      key={draft.id}
                      onClick={() => onUseDraft(draft.payload, draft.id)}
                      className="group relative flex flex-col p-4 bg-white border border-slate-200 rounded-xl hover:border-primary hover:shadow-md transition-all cursor-pointer"
                    >
                      <div className="flex justify-between items-start mb-1">
                        <h4 className="text-sm font-bold text-slate-900 line-clamp-2 pr-8">{draft.title}</h4>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-400 hover:text-red-500 hover:bg-red-50 absolute right-2 top-2"
                          onClick={(e) => handleDelete(draft.id, e)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>

                      <div className="flex items-center justify-between mt-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary" className="text-[10px] bg-slate-100 text-slate-500 font-bold">
                            {format(new Date(draft.created_at), "dd MMM, HH:mm", { locale: ptBR })}
                          </Badge>
                          {draft.payload['Categorias'] && (
                            <Badge variant="outline" className="text-[9px] border-slate-200 text-slate-400">
                              {draft.payload['Categorias'][draft.payload['Categorias'].length - 1]}
                            </Badge>
                          )}
                          {scrapedGuide && (
                            <Badge variant="outline" className="text-[9px] border-blue-200 bg-blue-50 text-blue-600">
                              Guia de tamanhos capturada
                            </Badge>
                          )}
                        </div>
                        <ArrowRight className="h-4 w-4 text-primary opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>

                      {scrapedGuide && (
                        <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/30 overflow-hidden">
                          <div className="px-3 py-2 border-b border-blue-100">
                            <p className="text-[10px] font-black uppercase tracking-wider text-blue-700">
                              Guia capturada da página do anúncio
                            </p>
                            <p className="text-[9px] text-blue-500 mt-0.5">
                              Referência preservada no rascunho. Clique no rascunho para continuar a criação.
                            </p>
                          </div>
                          <div className="overflow-x-auto max-h-44">
                            <table className="w-full text-[10px] border-collapse bg-white">
                              <thead className="bg-slate-50 sticky top-0">
                                <tr>
                                  {scrapedGuide.headers.map((header, index) => (
                                    <th
                                      key={`${header}-${index}`}
                                      className="px-3 py-2 text-left font-black text-slate-600 border-b border-slate-100 whitespace-nowrap"
                                    >
                                      {header || `Coluna ${index + 1}`}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {scrapedGuide.rows.map((row, rowIndex) => (
                                  <tr key={rowIndex} className="border-b border-slate-50 last:border-0">
                                    {scrapedGuide.headers.map((_, colIndex) => (
                                      <td key={colIndex} className="px-3 py-2 text-slate-600 whitespace-nowrap">
                                        {row[colIndex] === null || row[colIndex] === undefined ? "—" : String(row[colIndex])}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
