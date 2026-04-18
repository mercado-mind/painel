import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Upload, X } from "lucide-react";

interface CreateGeneralTaskDialogProps {
    listId: string;
    owner_id?: string;
    onTaskCreated?: () => void;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export default function CreateGeneralTaskDialog({ listId, owner_id, onTaskCreated, open, onOpenChange }: CreateGeneralTaskDialogProps) {
    const [loading, setLoading] = useState(false);
    const [files, setFiles] = useState<File[]>([]);
    const { toast } = useToast();

    const [formData, setFormData] = useState({
        name: "",
        description: "",
    });

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            setFiles(prev => [...prev, ...Array.from(e.target.files!)]);
        }
    };

    const removeFile = (index: number) => {
        setFiles(files.filter((_, i) => i !== index));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!formData.name.trim()) {
            toast({
                title: "Erro",
                description: "Nome da tarefa é obrigatório",
                variant: "destructive",
            });
            return;
        }

        setLoading(true);

        try {
            const formDataToSend = new FormData();
            formDataToSend.append('listId', listId);
            formDataToSend.append('name', formData.name);
            formDataToSend.append('description', formData.description);
            if (owner_id) {
                formDataToSend.append('owner_id', owner_id);
            }

            files.forEach((file) => {
                formDataToSend.append('files', file);
            });

            const { apiPostMultipart } = await import("@/lib/api");
            await apiPostMultipart("/api/clickup/create-general-task", formDataToSend);

            toast({
                title: "Sucesso",
                description: "Demanda geral criada com sucesso!",
            });

            // Reset form
            setFormData({ name: "", description: "" });
            setFiles([]);
            onOpenChange(false);
            onTaskCreated?.();
        } catch (error) {
            console.error('Error creating general task:', error);
            toast({
                title: "Erro",
                description: "Erro ao criar tarefa geral",
                variant: "destructive",
            });
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl w-[95vw] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Criar Demanda Geral</DialogTitle>
                    <DialogDescription>
                        Use este formulário para solicitações e demandas gerais do dia a dia.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-6 pt-4">
                    <div className="space-y-2">
                        <Label htmlFor="name">Nome da Tarefa *</Label>
                        <Input
                            id="name"
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            placeholder="Ex: Ajuste de estoque, Troca de fotos..."
                            required
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="description">Descrição</Label>
                        <Textarea
                            id="description"
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                            placeholder="Detalhes sobre a demanda..."
                            className="min-h-[120px] resize-none"
                        />
                    </div>

                    <div className="space-y-3">
                        <Label>Anexos</Label>
                        <div
                            className="border-2 border-dashed border-muted-foreground/25 rounded-lg p-6 hover:border-blue-500/50 hover:bg-blue-50/50 transition-all cursor-pointer group"
                            onClick={() => document.getElementById('general-files')?.click()}
                        >
                            <input
                                id="general-files"
                                type="file"
                                className="hidden"
                                onChange={handleFileChange}
                                multiple
                            />
                            <div className="flex flex-col items-center justify-center gap-2">
                                <Upload className="h-8 w-8 text-muted-foreground group-hover:text-blue-600 transition-colors" />
                                <p className="text-sm font-medium">Clique ou arraste arquivos para anexar</p>
                                <p className="text-xs text-muted-foreground text-center">Imagens, documentos ou capturas de tela</p>
                            </div>
                        </div>

                        {files.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-4">
                                {files.map((file, index) => (
                                    <div key={index} className="flex items-center justify-between p-2 pl-3 bg-muted/50 border rounded-md text-sm group">
                                        <span className="truncate flex-1 font-medium">{file.name}</span>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-7 w-7 text-muted-foreground hover:text-red-600 hover:bg-red-50"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                removeFile(index);
                                            }}
                                        >
                                            <X className="h-4 w-4" />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="flex justify-end gap-3 pt-4 border-t">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={loading}
                            className="px-6"
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="submit"
                            disabled={loading}
                            className="bg-primary hover:bg-primary-dark text-white px-8"
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Criando...
                                </>
                            ) : (
                                'Criar Tarefa'
                            )}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
