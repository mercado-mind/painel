import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ClipboardList, Info, Zap, FileText, Download, ExternalLink, Users, Calendar, Clock } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface WhiteLabelTaskDetailsDialogProps {
  task: any;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientName?: string;
  onStatusChange?: (status: string) => void;
  isAdmin?: boolean;
}

const getProxyUrl = (url: string) => {
  if (typeof url !== 'string') return url;
  
  // Se já for uma URL de proxy, não faz nada
  if (url.toLowerCase().startsWith('/api/white-label-tasks/assets/')) return url;

  // Se for uma URL original do Supabase, converte para proxy
  if (url.includes('white-label-tasks')) {
    const parts = url.split('white-label-tasks/');
    if (parts.length > 1) {
      return `/api/white-label-tasks/assets/${parts[1]}`;
    }
  }
  return url;
};

export function WhiteLabelTaskDetailsDialog({ 
  task, 
  open, 
  onOpenChange, 
  clientName, 
  onStatusChange,
  isAdmin = false
}: WhiteLabelTaskDetailsDialogProps) {
  if (!task) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[700px] p-0 overflow-hidden border-none rounded-2xl shadow-2xl">
        <div className={cn(
          "px-5 py-3.5 text-white flex justify-between items-center group/header",
          task.priority === 'alta' ? 'bg-destructive' :
            task.priority === 'media' ? 'bg-orange-500' : 'bg-[#124675]'
        )}>
          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <Badge className="bg-white/20 hover:bg-white/30 text-white border-none text-[8px] px-1.5 py-0 h-3.5 font-bold uppercase transition-colors">
                {task.priority}
              </Badge>
              <span className="text-[8px] text-white/70 font-bold uppercase tracking-widest flex items-center gap-1">
                <Calendar className="h-2 w-2" />
                {new Date(task.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
              </span>
            </div>
            <DialogTitle className="text-lg font-black tracking-tight leading-tight">{task.title}</DialogTitle>
            {clientName && (
              <p className="text-white/70 text-[9px] font-bold uppercase tracking-wider mt-0.5 flex items-center gap-1">
                <Users className="h-2.5 w-2.5" /> {clientName}
              </p>
            )}
          </div>
          <div className="bg-white/10 p-2 rounded-xl backdrop-blur-md group-hover/header:bg-white/20 transition-all border border-white/5 shadow-inner">
            <ClipboardList className="h-5 w-5 text-white" />
          </div>
        </div>

        <div className="p-4 space-y-4 max-h-[60vh] overflow-y-auto custom-scrollbar">
          <div className="space-y-2">
            <h4 className="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-1.5">
              <Info className="h-3 w-3" /> Descrição da Demanda
            </h4>
            <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100 shadow-sm">
              <p className="text-slate-600 text-xs leading-relaxed whitespace-pre-wrap">
                {task.description || "Nenhuma descrição fornecida."}
              </p>
            </div>
          </div>

          {task.custom_fields && Object.keys(task.custom_fields).length > 2 && (
            <div className="space-y-3">
              <h4 className="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-1.5">
                <Zap className="h-3 w-3" /> Campos Personalizados
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {Object.entries(task.custom_fields).map(([key, value]: [string, any]) => {
                  if (key === 'form_id' || key === 'form_title') return null;

                  const valueArray = Array.isArray(value) ? value : (value ? [value] : []);
                  const isUrlArray = valueArray.every(v => 
                    typeof v === 'string' && (
                      v.toLowerCase().startsWith('http') || 
                      v.toLowerCase().includes('supabase.co/storage') || 
                      v.toLowerCase().startsWith('/api/white-label-tasks/assets/')
                    )
                  );

                  return (
                    <div key={key} className={cn(
                      "p-3 bg-white border border-slate-100 rounded-xl shadow-sm hover:shadow-md transition-all group/field",
                      isUrlArray && valueArray.length > 1 ? "md:col-span-2" : ""
                    )}>
                      <p className="text-[8px] font-black text-slate-400 uppercase mb-1.5 group-hover/field:text-primary transition-colors">{key}</p>
                      
                      {isUrlArray ? (
                        <div className={cn(
                          "grid gap-2",
                          valueArray.length > 1 ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-5" : "grid-cols-1"
                        )}>
                          {valueArray.map((url, i) => (
                            <div key={i} className="flex flex-col gap-1">
                              {url.match(/\.(jpg|jpeg|png|gif|webp|svg)$/i) ? (
                                <div 
                                  onClick={() => window.open(getProxyUrl(url), '_blank')}
                                  className="relative group/img aspect-square rounded-lg overflow-hidden bg-slate-100 border border-slate-100 cursor-pointer shadow-sm hover:shadow-md transition-all active:scale-95"
                                >
                                  <img src={getProxyUrl(url)} alt={key} className="w-full h-full object-cover transition-transform duration-500 group-hover/img:scale-110" />
                                  <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center gap-1.5 backdrop-blur-[2px]">
                                    <div className="p-1.5 bg-white rounded-full text-slate-900 shadow-xl scale-90 group-hover/img:scale-100 transition-transform">
                                      <ExternalLink className="h-3.5 w-3.5" />
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-col items-center justify-center aspect-square bg-slate-50 rounded-lg border border-slate-100 group-hover:bg-blue-50 group-hover:border-blue-100 transition-colors">
                                  <FileText className="h-5 w-5 text-slate-400 group-hover:text-blue-500 mb-0.5" />
                                  <span className="text-[7px] font-black text-slate-400 uppercase tracking-tighter">Arquivo</span>
                                </div>
                              )}
                              <a
                                href={url}
                                download
                                target="_blank"
                                rel="noreferrer"
                                className="text-[8px] font-black text-primary uppercase flex items-center justify-center gap-1 hover:underline opacity-70 hover:opacity-100 transition-opacity"
                              >
                                <Download className="h-2 w-2" /> Baixar
                              </a>
                            </div>
                          ))}
                        </div>
                      ) : Array.isArray(value) ? (
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {value.map((v, i) => (
                            <Badge key={i} variant="secondary" className="bg-slate-50 text-slate-600 text-[8px] font-bold border-none shadow-sm px-1.5 py-0 h-4 capitalize">
                              {v}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs font-bold text-slate-800 leading-snug">{String(value)}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 bg-slate-50/80 border-t flex gap-3 items-center backdrop-blur-sm">
          {isAdmin && onStatusChange ? (
            <>
              <div className="flex-1">
                <Select
                  defaultValue={task.status}
                  onValueChange={onStatusChange}
                >
                  <SelectTrigger className="w-full h-10 bg-white rounded-xl font-bold border-slate-200 shadow-sm focus:ring-primary/20 text-xs">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      <SelectValue placeholder="Status" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-slate-200 shadow-xl">
                    <SelectItem value="pendente" className="font-bold text-orange-600 focus:bg-orange-50 focus:text-orange-700 text-xs text-center">PENDENTE</SelectItem>
                    <SelectItem value="em_progresso" className="font-bold text-blue-600 focus:bg-blue-50 focus:text-blue-700 text-xs text-center">EM PROGRESSO</SelectItem>
                    <SelectItem value="concluida" className="font-bold text-emerald-600 focus:bg-emerald-50 focus:text-emerald-700 text-xs text-center">CONCLUÍDA</SelectItem>
                    <SelectItem value="cancelada" className="font-bold text-slate-500 focus:bg-slate-100 focus:text-slate-600 text-xs text-center">CANCELADA</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={() => onOpenChange(false)} variant="outline" className="h-10 px-6 rounded-xl font-black text-[9px] uppercase tracking-widest text-slate-400 border-slate-200 hover:bg-white hover:text-slate-600 transition-all">
                FECHAR
              </Button>
            </>
          ) : (
            <div className="w-full flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Status Atual</span>
                <Badge className={cn(
                  "font-black text-[9px] rounded-lg px-2.5 py-0.5 uppercase border-none shadow-sm",
                  task.status === 'concluida' ? 'bg-emerald-500 text-white' : 
                  task.status === 'pendente' ? 'bg-orange-500 text-white' : 'bg-blue-500 text-white'
                )}>
                  {(task.status || 'pendente').replace('_', ' ')}
                </Badge>
              </div>
              <Button onClick={() => onOpenChange(false)} className="bg-[#124675] hover:bg-[#124675]/90 text-white h-10 px-8 rounded-xl font-black text-[9px] uppercase tracking-widest shadow-lg transition-all hover:scale-[1.02]">
                FECHAR
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
