import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useWhiteLabelTasks } from "@/hooks/useWhiteLabelTasks";
import { useWhiteLabelForms, WhiteLabelForm } from "@/hooks/useWhiteLabelForms";
import { Loader2, Send, ClipboardList, CheckCircle2, Upload, X, FileIcon } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { apiPostMultipart } from "@/lib/api";

interface CreateWhiteLabelTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskToEdit?: any;
}

export function CreateWhiteLabelTaskDialog({ open, onOpenChange, taskToEdit }: CreateWhiteLabelTaskDialogProps) {
  const { createTask, isCreating, updateTask } = useWhiteLabelTasks();
  const { forms, isLoading: isLoadingForms } = useWhiteLabelForms();
  
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [dynamicValues, setDynamicValues] = useState<Record<string, any>>({});
  const [pendingFiles, setPendingFiles] = useState<Record<string, File[]>>({});
  const [isUploading, setIsUploading] = useState(false);
  
  const [formData, setFormData] = useState<{
    title: string;
    description: string;
    priority: 'media' | 'baixa' | 'alta';
  }>({
    title: "",
    description: "",
    priority: "media"
  });

  useEffect(() => {
    if (taskToEdit && open) {
      setSelectedFormId(taskToEdit.custom_fields?.form_id || null);
      setFormData({
        title: taskToEdit.title,
        description: taskToEdit.description,
        priority: taskToEdit.priority
      });
      setDynamicValues(taskToEdit.custom_fields || {});
    } else if (!open) {
      // Limpar URLs de objeto ao fechar
      Object.values(dynamicValues).forEach(val => {
        if (Array.isArray(val)) {
          val.forEach(item => {
            if (typeof item === 'string' && item.startsWith('blob:')) {
              URL.revokeObjectURL(item);
            }
          });
        }
      });

      setSelectedFormId(null);
      setFormData({ title: "", description: "", priority: "media" });
      setDynamicValues({});
      setPendingFiles({});
    }
  }, [taskToEdit, open]);

  const selectedForm = forms?.find(f => f.id === selectedFormId);

  const handleFileSelect = (fieldName: string, file: File) => {
    const MAX_FILE_SIZE = 4.5 * 1024 * 1024; // 4.5MB
    if (file.size > MAX_FILE_SIZE) {
      toast.error("O arquivo é muito grande. O limite é de 4.5MB.");
      return;
    }

    const currentPending = pendingFiles[fieldName] || [];
    const currentValues = dynamicValues[fieldName] || [];
    const currentArray = Array.isArray(currentValues) ? currentValues : (currentValues ? [currentValues] : []);

    if (currentArray.length >= 5) {
      toast.error("Máximo de 5 arquivos atingido para este campo.");
      return;
    }

    // Criar preview local
    const previewUrl = URL.createObjectURL(file);
    
    setPendingFiles(prev => ({
      ...prev,
      [fieldName]: [...(prev[fieldName] || []), file]
    }));

    setDynamicValues(prev => ({
      ...prev,
      [fieldName]: [...currentArray, previewUrl]
    }));
  };

  const removeFile = (fieldName: string, index: number) => {
    setDynamicValues(prev => {
      const currentValues = prev[fieldName];
      if (!Array.isArray(currentValues)) return prev;
      
      const urlToRemove = currentValues[index];
      if (urlToRemove?.startsWith('blob:')) {
        URL.revokeObjectURL(urlToRemove);
      }

      const newValues = currentValues.filter((_, i) => i !== index);
      
      // Também remover do pendingFiles se for um blob
      if (urlToRemove?.startsWith('blob:')) {
        setPendingFiles(p => {
          const fieldPending = p[fieldName] || [];
          // Encontrar o índice relativo nos blobs
          const blobIndex = currentValues.slice(0, index).filter(u => u.startsWith('blob:')).length;
          const newPending = fieldPending.filter((_, i) => i !== blobIndex);
          return { ...p, [fieldName]: newPending };
        });
      }

      return { ...prev, [fieldName]: newValues };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    try {
      setIsUploading(true);
      
      // Processar uploads pendentes
      const finalValues = { ...dynamicValues };
      
      for (const fieldName of Object.keys(pendingFiles)) {
        const files = pendingFiles[fieldName];
        if (!files || files.length === 0) continue;

        const uploadedUrls: string[] = [];
        for (const file of files) {
          const uploadData = new FormData();
          uploadData.append("file", file);
          const response = await apiPostMultipart("/api/white-label-tasks/upload", uploadData);
          uploadedUrls.push((response as any).url);
        }

        // Substituir blobs pelos links reais
        const currentVals = finalValues[fieldName] || [];
        let blobIdx = 0;
        const newVals = currentVals.map((val: string) => {
          if (typeof val === 'string' && val.startsWith('blob:')) {
            const url = uploadedUrls[blobIdx];
            blobIdx++;
            return url;
          }
          return val;
        });
        finalValues[fieldName] = newVals;
      }

      const taskPayload = {
        ...formData,
        id: taskToEdit?.id,
        title: selectedForm?.title || "Nova Solicitação",
        custom_fields: {
          ...finalValues,
          form_id: selectedFormId,
          form_title: selectedForm?.title
        }
      };

      if (taskToEdit) {
        updateTask(taskPayload, {
          onSuccess: () => onOpenChange(false)
        });
      } else {
        createTask(taskPayload, {
          onSuccess: () => {
            toast.success("Solicitação criada com sucesso!");
            onOpenChange(false);
          }
        });
      }
    } catch (error) {
      console.error("Erro ao processar tarefa:", error);
      toast.error("Erro ao enviar arquivos. Verifique sua conexão.");
    } finally {
      setIsUploading(false);
    }
  };

  const resetSelection = () => {
    setSelectedFormId(null);
    setDynamicValues({});
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] p-0 overflow-hidden border-none rounded-2xl shadow-2xl">
        <div className="bg-[#124675] px-5 py-3.5 text-white">
          <DialogTitle className="text-lg font-black leading-tight">{taskToEdit ? "Editar Solicitação" : selectedForm ? selectedForm.title : "Nova Solicitação"}</DialogTitle>
          <DialogDescription className="text-blue-100/70 text-[10px] font-medium">Preencha as informações necessárias abaixo.</DialogDescription>
        </div>

        <div className="px-6 py-3 max-h-[70vh] overflow-y-auto custom-scrollbar">
        {!selectedFormId ? (
          <div className="py-2 space-y-3">
            <h3 className="text-[9px] font-black text-slate-400 uppercase tracking-widest pl-1">Escolha o tipo de demanda</h3>
            <div className="grid grid-cols-1 gap-2">
              {isLoadingForms ? (
                <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-primary/20" /></div>
              ) : forms && forms.length > 0 ? (
                <>
                  {forms.map(form => (
                    <button
                      key={form.id}
                      onClick={() => setSelectedFormId(form.id)}
                      className="flex items-center justify-between p-3.5 bg-slate-50 hover:bg-primary/5 hover:border-primary/20 border border-transparent rounded-2xl transition-all text-left group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-white rounded-xl shadow-sm group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                          <ClipboardList className="h-4 w-4" />
                        </div>
                        <span className="font-bold text-sm text-slate-700">{form.title}</span>
                      </div>
                      <Send className="h-3.5 w-3.5 text-slate-300 group-hover:text-primary group-hover:translate-x-1 transition-all" />
                    </button>
                  ))}
                </>
              ) : (
                <div className="text-center p-8 text-slate-400 space-y-4">
                  <p className="text-sm">Nenhuma demanda personalizada disponível.</p>
                  <p className="text-xs">Para criar solicitações envie as informações para seu gestor.</p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3 pt-1">
            <div className="space-y-3">
              {selectedForm && selectedForm.fields.map((field, idx) => (
                <div key={idx} className="space-y-1.5">
                  <Label className="text-[9px] font-black text-slate-400 uppercase tracking-wider">
                    {field.name} {field.required && "*"}
                  </Label>
                  
                  {field.type === 'text' && (
                    <Input
                      placeholder={`Informe ${field.name.toLowerCase()}`}
                      value={dynamicValues[field.name] || ""}
                      onChange={(e) => setDynamicValues(p => ({ ...p, [field.name]: e.target.value }))}
                      required={field.required}
                      className="bg-slate-50 border-none rounded-xl h-10 text-xs"
                    />
                  )}

                  {field.type === 'enum' && field.options && (
                    <Select
                      value={dynamicValues[field.name]}
                      onValueChange={(val) => setDynamicValues(p => ({ ...p, [field.name]: val }))}
                    >
                      <SelectTrigger className="bg-slate-50 border-none rounded-xl h-10 text-xs">
                        <SelectValue placeholder="Selecione uma opção" />
                      </SelectTrigger>
                      <SelectContent>
                        {field.options.map(opt => (
                          <SelectItem key={opt} value={opt} className="text-xs">{opt}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  {field.type === 'checkbox' && field.options && (
                    <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 rounded-xl">
                      {field.options.map(opt => (
                        <div key={opt} className="flex items-center space-x-2">
                          <Checkbox 
                            id={`${field.name}-${opt}`}
                            className="h-3.5 w-3.5"
                            onCheckedChange={(checked) => {
                              const current = dynamicValues[field.name] || [];
                              const next = checked 
                                ? [...current, opt]
                                : current.filter((o: string) => o !== opt);
                              setDynamicValues(p => ({ ...p, [field.name]: next }));
                            }}
                          />
                          <label htmlFor={`${field.name}-${opt}`} className="text-[11px] font-medium text-slate-600 cursor-pointer">
                            {opt}
                          </label>
                        </div>
                      ))}
                    </div>
                  )}

                  {field.type === 'attachment' && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                        {Array.isArray(dynamicValues[field.name]) && dynamicValues[field.name].map((url: string, idx: number) => (
                          <div key={idx} className="relative group aspect-square rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                            {(url.match(/\.(jpg|jpeg|png|gif|webp)$/i) || url.startsWith('blob:')) ? (
                              <img src={url} alt="Envio" className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center">
                                <FileIcon className="h-4 w-4 text-slate-400 mb-0.5" />
                                <span className="text-[7px] font-black text-slate-400 uppercase line-clamp-1">ARQUIVO</span>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => removeFile(field.name, idx)}
                              className="absolute top-0.5 right-0.5 p-0.5 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        ))}
                        
                        {(!dynamicValues[field.name] || (Array.isArray(dynamicValues[field.name]) && dynamicValues[field.name].length < 5)) && !isUploading && (
                          <label className="flex flex-col items-center justify-center aspect-square rounded-xl border-2 border-dashed border-slate-200 hover:border-primary/40 hover:bg-primary/5 cursor-pointer transition-all gap-0.5">
                            <Upload className="h-4 w-4 text-slate-300" />
                            <span className="text-[8px] font-black text-slate-400">{Array.isArray(dynamicValues[field.name]) ? `${dynamicValues[field.name].length}/5` : '0/5'}</span>
                            <input
                              type="file"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleFileSelect(field.name, file);
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
 
               <div className="space-y-1.5">
                 <Label htmlFor="priority" className="text-[9px] font-black text-slate-400 uppercase tracking-wider">Prioridade</Label>
                 <Select
                   value={formData.priority}
                   onValueChange={(val) => setFormData(p => ({ ...p, priority: val as any }))}
                 >
                   <SelectTrigger className="bg-slate-50 border-none rounded-xl h-10 text-xs">
                     <SelectValue placeholder="Selecione a prioridade" />
                   </SelectTrigger>
                   <SelectContent>
                     <SelectItem value="baixa" className="text-xs">Baixa</SelectItem>
                     <SelectItem value="media" className="text-xs">Média</SelectItem>
                     <SelectItem value="alta" className="text-xs">Alta</SelectItem>
                   </SelectContent>
                 </Select>
               </div>
 
               <div className="space-y-1.5">
                 <Label htmlFor="description" className="text-[9px] font-black text-slate-400 uppercase tracking-wider">Informações Adicionais</Label>
                 <Textarea
                   id="description"
                   placeholder="Diga algo mais caso seja necessário..."
                   className="min-h-[80px] bg-slate-50 border-none rounded-xl pt-2 pb-2 text-xs"
                   value={formData.description}
                   onChange={(e) => setFormData(p => ({ ...p, description: e.target.value }))}
                 />
               </div>
             </div>
 
             <div className="flex gap-2 pt-1 pb-2">
               <Button type="button" variant="outline" className="flex-1 h-10 rounded-xl font-bold text-[10px] uppercase text-slate-400 border-slate-200" onClick={() => setSelectedFormId(null)}>
                 Voltar
               </Button>
               <Button type="submit" className="flex-1 h-10 rounded-xl font-bold bg-[#124675] hover:bg-[#124675]/90 text-white text-[10px] uppercase tracking-widest" disabled={isUploading || isCreating}>
                 {isUploading ? (
                   <>
                     <Loader2 className="h-4 w-4 animate-spin mr-2" />
                     SUBINDO...
                   </>
                 ) : isCreating ? (
                   <Loader2 className="h-4 w-4 animate-spin" />
                 ) : (
                   <>
                     <CheckCircle2 className="h-3.5 w-3.5 mr-2" />
                     {taskToEdit ? "ATUALIZAR" : "ENVIAR"}
                   </>
                 )}
               </Button>
             </div>
          </form>
        )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
