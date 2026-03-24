import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  Plus, 
  Trash2, 
  Settings2, 
  FormInput, 
  Type, 
  ListChecks, 
  Paperclip,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Pencil
} from "lucide-react";
import { useWhiteLabelForms, WhiteLabelFormField, WhiteLabelForm } from "@/hooks/useWhiteLabelForms";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { 
  AlertDialog, 
  AlertDialogAction, 
  AlertDialogCancel, 
  AlertDialogContent, 
  AlertDialogDescription, 
  AlertDialogFooter, 
  AlertDialogHeader, 
  AlertDialogTitle 
} from "@/components/ui/alert-dialog";

export function WhiteLabelFormBuilder() {
  const { forms, isLoading, createForm, deleteForm, isCreating, updateForm } = useWhiteLabelForms();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [editingFormId, setEditingFormId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  
  const [newForm, setNewForm] = useState({
    title: "",
    description: "",
    fields: [] as WhiteLabelFormField[]
  });

  const openEdit = (form: WhiteLabelForm) => {
    setEditingFormId(form.id);
    setNewForm({
      title: form.title,
      description: form.description,
      fields: [...form.fields]
    });
    setShowCreateDialog(true);
  };

  const resetForm = () => {
    setEditingFormId(null);
    setNewForm({ title: "", description: "", fields: [] });
    setShowCreateDialog(false);
  };

  const addField = () => {
    setNewForm(p => ({
      ...p,
      fields: [...p.fields, { name: "", type: "text", required: true }]
    }));
  };

  const removeField = (index: number) => {
    setNewForm(p => ({
      ...p,
      fields: p.fields.filter((_, i) => i !== index)
    }));
  };

  const updateField = (index: number, updates: Partial<WhiteLabelFormField>) => {
    setNewForm(p => {
      const updatedFields = [...p.fields];
      updatedFields[index] = { ...updatedFields[index], ...updates };
      return { ...p, fields: updatedFields };
    });
  };

  const handleSave = () => {
    if (!newForm.title) return;
    
    // Limpeza de campos enum/checkbox (trim e remover vazios)
    const cleanedFields = newForm.fields.map(field => {
      if ((field.type === 'enum' || field.type === 'checkbox') && field.options) {
        return {
          ...field,
          options: field.options.map(o => o.trim()).filter(Boolean)
        };
      }
      return field;
    });

    const payload = { ...newForm, fields: cleanedFields };
    
    if (editingFormId) {
      updateForm({ id: editingFormId, ...payload }, {
        onSuccess: resetForm
      });
    } else {
      createForm(payload, {
        onSuccess: resetForm
      });
    }
  };

  if (isLoading) return <div className="p-8 text-center text-slate-400">Carregando formulários...</div>;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-black text-slate-900">Formulários de Solicitação</h2>
          <p className="text-sm text-slate-500 font-medium">Crie formulários específicos para seus clientes solicitarem demandas.</p>
        </div>
        <Button 
          onClick={() => setShowCreateDialog(true)}
          className="bg-[#124675] hover:bg-[#124675]/90 text-white font-bold rounded-xl"
        >
          <Plus className="mr-2 h-4 w-4" /> NOVAR OPÇÃO DE FORMULÁRIO
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {forms && forms.length > 0 ? (
          forms.map(form => (
            <Card key={form.id} className="border-none shadow-md bg-white hover:shadow-lg transition-all group relative">
              <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity flex gap-2">
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                  onClick={() => openEdit(form)}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="text-red-400 hover:text-red-600 hover:bg-red-50"
                  onClick={() => setDeletingId(form.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <CardHeader className="pb-3">
                <div className="p-2 bg-blue-50 w-fit rounded-lg mb-2">
                  <FormInput className="h-5 w-5 text-blue-600" />
                </div>
                <CardTitle className="text-lg font-bold">{form.title}</CardTitle>
                <CardDescription className="line-clamp-2 text-xs">{form.description || "Sem descrição."}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {form.fields.map((field, idx) => (
                    <Badge key={idx} variant="outline" className="text-[10px] bg-slate-50 border-slate-200">
                      {field.name} ({field.type})
                    </Badge>
                  ))}
                </div>
                <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest pt-2 border-t">
                  <span className="flex items-center gap-1"><ListChecks className="h-3 w-3" /> {form.fields.length} campos</span>
                  <span className="flex items-center gap-1"><Plus className="h-3 w-3" /> Dinâmico</span>
                </div>
              </CardContent>
            </Card>
          ))
        ) : (
          <div className="col-span-full py-20 bg-white rounded-3xl border-2 border-dashed border-slate-100 flex flex-col items-center justify-center text-center">
            <Settings2 className="h-12 w-12 text-slate-200 mb-4" />
            <p className="text-slate-500 font-bold">Nenhum formulário personalizado.</p>
            <p className="text-xs text-slate-400">Seus clientes verão apenas o formulário padrão se você não criar novos.</p>
          </div>
        )}
      </div>

      <Dialog open={showCreateDialog} onOpenChange={(open) => !open && resetForm()}>
        <DialogContent className="sm:max-w-[600px] p-0 overflow-hidden border-none rounded-3xl shadow-2xl">
          <div className="bg-[#124675] p-3 text-white">
            <DialogTitle className="text-base font-black">
              {editingFormId ? "Editar Opção de Formulário" : "Criar Opção de Formulário"}
            </DialogTitle>
            <DialogDescription className="text-blue-100/70 text-[10px] font-medium">Os campos abaixo serão solicitados ao seu cliente.</DialogDescription>
          </div>
          
          <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-400">Título da Demanda (Ex: Anúncio de Produto)</Label>
                <Input 
                  placeholder="Ex: Demanda Anúncio" 
                  value={newForm.title}
                  onChange={e => setNewForm(p => ({ ...p, title: e.target.value }))}
                  className="bg-slate-50 border-none rounded-xl h-9"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-black uppercase text-slate-400">Descrição/Instruções</Label>
                <Textarea 
                  placeholder="Explique ao cliente o que ele deve informar..." 
                  value={newForm.description}
                  onChange={e => setNewForm(p => ({ ...p, description: e.target.value }))}
                  className="bg-slate-50 border-none rounded-xl resize-none h-20 text-xs"
                />
              </div>
            </div>

            <div className="space-y-3 pt-3 border-t">
              <div className="flex items-center justify-between">
                <h3 className="text-[10px] font-black text-slate-900 uppercase tracking-wider">Campos do Formulário</h3>
                <Button 
                  onClick={addField} 
                  variant="outline" 
                  size="sm" 
                  className="h-7 text-[10px] border-dashed border-slate-300 text-slate-500 hover:text-blue-600 hover:border-blue-400"
                >
                  <Plus className="mr-1 h-3 w-3" /> ADICIONAR CAMPO
                </Button>
              </div>

              {newForm.fields.length === 0 ? (
                <div className="p-6 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center text-slate-300">
                  <FormInput className="h-6 w-6 mb-1 opacity-50" />
                  <p className="text-[9px] font-bold uppercase tracking-widest">Nenhum campo adicionado</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {newForm.fields.map((field, idx) => (
                    <div key={idx} className="flex flex-col gap-2 p-3 bg-slate-50 rounded-2xl group border border-transparent hover:border-slate-200 transition-all">
                      <div className="flex items-center gap-2">
                        <Input 
                          placeholder="Nome do Campo" 
                          value={field.name}
                          onChange={e => updateField(idx, { name: e.target.value })}
                          className="h-8 bg-white border-slate-200 flex-1 text-xs"
                        />
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="text-slate-300 hover:text-red-500 h-8 w-8 shrink-0"
                          onClick={() => removeField(idx)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="flex gap-2">
                        <Select 
                          value={field.type} 
                          onValueChange={val => updateField(idx, { type: val as any, options: (val === 'enum' || val === 'checkbox') ? [] : undefined })}
                        >
                          <SelectTrigger className="h-7 text-[10px] bg-white w-[120px]">
                            <SelectValue placeholder="Tipo" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="text">Texto</SelectItem>
                            <SelectItem value="enum">Enum (Opções)</SelectItem>
                            <SelectItem value="checkbox">Checkbox</SelectItem>
                            <SelectItem value="attachment">Anexo</SelectItem>
                          </SelectContent>
                        </Select>

                        <Button 
                          variant="ghost" 
                          size="sm" 
                          onClick={() => updateField(idx, { required: !field.required })}
                          className={field.required ? "text-blue-600 bg-blue-50 h-7 text-[9px] font-bold" : "text-slate-400 h-7 text-[9px] font-bold"}
                        >
                          {field.required ? "Obrigatório" : "Opcional"}
                        </Button>
                      </div>

                      {(field.type === 'enum' || field.type === 'checkbox') && (
                        <div className="space-y-1 pt-1">
                          <Label className="text-[9px] font-bold text-slate-400 uppercase">Opções (Separadas por vírgula)</Label>
                            <Input 
                              placeholder="Opção 1,Opção 2"
                              value={field.options?.join(",") || ""}
                              onChange={e => updateField(idx, { options: e.target.value.split(",") })}
                              className="h-7 text-[10px] bg-white border-slate-200"
                            />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="p-4 bg-slate-50 flex gap-2">
            <Button 
              variant="outline" 
              className="flex-1 h-10 rounded-xl font-bold text-slate-500 text-xs"
              onClick={resetForm}
            >
              CANCELAR
            </Button>
            <Button 
              className="flex-1 h-10 rounded-xl font-bold bg-[#124675] hover:bg-[#124675]/90 text-white text-xs"
              onClick={handleSave}
              disabled={isCreating || !newForm.title}
            >
              {isCreating ? "SALVANDO..." : (editingFormId ? "ATUALIZAR" : "SALVAR FORMULÁRIO")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deletingId} onOpenChange={(open) => !open && setDeletingId(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Isso excluirá permanentemente o formulário e ele não estará mais disponível para seus clientes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl font-bold">CANCELAR</AlertDialogCancel>
            <AlertDialogAction 
              onClick={() => {
                if (deletingId) deleteForm(deletingId);
                setDeletingId(null);
              }}
              className="bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold"
            >
              SIM, EXCLUIR
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
