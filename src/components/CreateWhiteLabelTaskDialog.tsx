import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useWhiteLabelTasks } from "@/hooks/useWhiteLabelTasks";
import { useWhiteLabelForms, WhiteLabelForm } from "@/hooks/useWhiteLabelForms";
import { Loader2, Send, ClipboardList, CheckCircle2 } from "lucide-react";

interface CreateWhiteLabelTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateWhiteLabelTaskDialog({ open, onOpenChange }: CreateWhiteLabelTaskDialogProps) {
  const { createTask, isCreating } = useWhiteLabelTasks();
  const { forms, isLoading: isLoadingForms } = useWhiteLabelForms();
  
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [dynamicValues, setDynamicValues] = useState<Record<string, any>>({});
  
  const [formData, setFormData] = useState<{
    title: string;
    description: string;
    priority: 'media' | 'baixa' | 'alta';
  }>({
    title: "",
    description: "",
    priority: "media"
  });

  const selectedForm = forms?.find(f => f.id === selectedFormId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const taskPayload = {
      ...formData,
      title: selectedForm ? `${selectedForm.title}: ${formData.title}` : formData.title,
      custom_fields: {
        ...dynamicValues,
        form_id: selectedFormId,
        form_title: selectedForm?.title
      }
    };

    createTask(taskPayload, {
      onSuccess: () => {
        onOpenChange(false);
        setFormData({ title: "", description: "", priority: "media" });
        setSelectedFormId(null);
        setDynamicValues({});
      }
    });
  };

  const resetSelection = () => {
    setSelectedFormId(null);
    setDynamicValues({});
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[450px]">
        <DialogHeader className="pb-4 border-b">
          <DialogTitle className="text-xl font-black text-slate-800">
            {selectedForm ? selectedForm.title : "Nova Solicitação"}
          </DialogTitle>
          <DialogDescription>
            {selectedForm 
              ? selectedForm.description || "Preencha os dados abaixo para enviar sua demanda."
              : "Selecione o tipo de demanda para prosseguir."}
          </DialogDescription>
        </DialogHeader>

        {!selectedFormId ? (
          <div className="py-6 space-y-4">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Escolha o tipo de demanda</h3>
            <div className="grid grid-cols-1 gap-2">
              {isLoadingForms ? (
                <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-primary/20" /></div>
              ) : forms && forms.length > 0 ? (
                <>
                  {forms.map(form => (
                    <button
                      key={form.id}
                      onClick={() => setSelectedFormId(form.id)}
                      className="flex items-center justify-between p-4 bg-slate-50 hover:bg-primary/5 hover:border-primary/20 border border-transparent rounded-2xl transition-all text-left group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-white rounded-xl shadow-sm group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                          <ClipboardList className="h-4 w-4" />
                        </div>
                        <span className="font-bold text-slate-700">{form.title}</span>
                      </div>
                      <Send className="h-4 w-4 text-slate-300 group-hover:text-primary group-hover:translate-x-1 transition-all" />
                    </button>
                  ))}
                  <button
                    onClick={() => setSelectedFormId("standard")}
                    className="flex items-center justify-between p-4 bg-slate-50 hover:bg-slate-100 border border-transparent rounded-2xl transition-all text-left"
                  >
                    <div className="flex items-center gap-3 text-slate-400">
                      <div className="p-2 bg-white rounded-xl shadow-sm"><Send className="h-4 w-4" /></div>
                      <span className="font-bold">Demanda Geral / Outros</span>
                    </div>
                  </button>
                </>
              ) : (
                <div className="text-center p-8 text-slate-400 space-y-4">
                  <p className="text-sm">Nenhuma demanda personalizada disponível.</p>
                  <Button onClick={() => setSelectedFormId("standard")} className="w-full">Prosseguir com Demanda Geral</Button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6 pt-6">
            <div className="space-y-4 max-h-[60vh] overflow-y-auto px-1">
              <div className="space-y-2">
                <Label htmlFor="title" className="text-xs font-black text-slate-400 uppercase">Resumo da Demanda (Título)</Label>
                <Input
                  id="title"
                  placeholder="Ex: Novo anúncio para Tenis XYZ"
                  value={formData.title}
                  onChange={(e) => setFormData(p => ({ ...p, title: e.target.value }))}
                  required
                  className="bg-slate-50 border-none rounded-xl h-11"
                />
              </div>

              {selectedForm && selectedForm.fields.map((field, idx) => (
                <div key={idx} className="space-y-2">
                  <Label className="text-xs font-black text-slate-400 uppercase">
                    {field.name} {field.required && "*"}
                  </Label>
                  
                  {field.type === 'text' && (
                    <Input
                      placeholder={`Informe ${field.name.toLowerCase()}`}
                      value={dynamicValues[field.name] || ""}
                      onChange={(e) => setDynamicValues(p => ({ ...p, [field.name]: e.target.value }))}
                      required={field.required}
                      className="bg-slate-50 border-none rounded-xl h-11"
                    />
                  )}

                  {field.type === 'enum' && (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant={dynamicValues[field.name] === 'Sim' ? 'default' : 'outline'}
                        className="flex-1 rounded-xl font-bold"
                        onClick={() => setDynamicValues(p => ({ ...p, [field.name]: 'Sim' }))}
                      >
                        Sim
                      </Button>
                      <Button
                        type="button"
                        variant={dynamicValues[field.name] === 'Não' ? 'default' : 'outline'}
                        className="flex-1 rounded-xl font-bold"
                        onClick={() => setDynamicValues(p => ({ ...p, [field.name]: 'Não' }))}
                      >
                        Não
                      </Button>
                    </div>
                  )}

                  {field.type === 'attachment' && (
                    <div className="p-4 bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl text-center">
                      <p className="text-[10px] text-slate-400 font-bold uppercase mb-2">Conectado ao Storage</p>
                      <Input
                        type="text"
                        placeholder="Insira o link do arquivo (Drive, WeTransfer, etc)"
                        value={dynamicValues[field.name] || ""}
                        onChange={(e) => setDynamicValues(p => ({ ...p, [field.name]: e.target.value }))}
                        required={field.required}
                        className="bg-white border-none rounded-xl h-10 text-xs"
                      />
                    </div>
                  )}
                </div>
              ))}

              <div className="space-y-2">
                <Label htmlFor="priority" className="text-xs font-black text-slate-400 uppercase">Prioridade</Label>
                <Select
                  value={formData.priority}
                  onValueChange={(val) => setFormData(p => ({ ...p, priority: val as any }))}
                >
                  <SelectTrigger className="bg-slate-50 border-none rounded-xl h-11">
                    <SelectValue placeholder="Selecione a prioridade" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="baixa">Baixa</SelectItem>
                    <SelectItem value="media">Média</SelectItem>
                    <SelectItem value="alta">Alta</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="description" className="text-xs font-black text-slate-400 uppercase">Informações Adicionais</Label>
                <Textarea
                  id="description"
                  placeholder="Diga algo mais caso seja necessário..."
                  className="min-h-[100px] bg-slate-50 border-none rounded-xl pt-2 pb-2"
                  value={formData.description}
                  onChange={(e) => setFormData(p => ({ ...p, description: e.target.value }))}
                />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-4 border-t">
              <Button
                type="button"
                variant="ghost"
                onClick={resetSelection}
                disabled={isCreating}
                className="text-slate-400 font-bold"
              >
                Voltar
              </Button>
              <Button type="submit" disabled={isCreating} className="flex-1 bg-primary text-primary-foreground font-black rounded-2xl h-12 shadow-lg shadow-primary/20">
                {isCreating ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ENVIANDO SOLICITAÇÃO...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="mr-2 h-5 w-5" />
                    ENVIAR AGORA
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
