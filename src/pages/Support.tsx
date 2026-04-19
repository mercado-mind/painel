import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Loader2, PlusCircle, HelpCircle, Paperclip, X } from "lucide-react";
import { apiGet, apiPostMultipart } from "@/lib/api";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

interface Ticket {
    id: string;
    task_id: string;
    title: string;
    description: string;
    status: string;
    clickup_url: string;
    created_at: string;
}

export default function Support() {
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [loading, setLoading] = useState(true);
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [files, setFiles] = useState<File[]>([]);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        fetchTickets();
    }, []);

    const fetchTickets = async () => {
        try {
            setLoading(true);
            const response = await apiGet("/api/support/tickets");
            setTickets(response.tickets || []);
        } catch (error) {
            console.error("Erro ao buscar tickets:", error);
            toast.error("Erro ao carregar seus chamados.");
        } finally {
            setLoading(false);
        }
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const selectedFiles = Array.from(e.target.files);
            const MAX_SIZE = 4.5 * 1024 * 1024; // 4.5MB
            
            const validFiles = selectedFiles.filter(file => {
                if (file.size > MAX_SIZE) {
                    toast.error(`O arquivo "${file.name}" é muito grande (máximo 4.5MB).`);
                    return false;
                }
                return true;
            });

            if (validFiles.length > 0) {
                setFiles(prev => [...prev, ...validFiles]);
            }
            
            // Limpa o input para permitir selecionar o mesmo arquivo novamente se necessário
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }
        }
    };

    const removeFile = (index: number) => {
        setFiles(prev => prev.filter((_, i) => i !== index));
    };

    const handleCreateTicket = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) {
            toast.error("Por favor, informe um título para o problema.");
            return;
        }

        try {
            setSubmitting(true);

            const formData = new FormData();
            formData.append("title", title);
            formData.append("description", description);
            files.forEach(file => {
                formData.append("files", file);
            });

            await apiPostMultipart("/api/support/tickets", formData);

            toast.success("Ticket aberto com sucesso!");
            setTitle("");
            setDescription("");
            setFiles([]);
            setIsDialogOpen(false);
            fetchTickets();
        } catch (error) {
            console.error("Erro ao abrir ticket:", error);
            toast.error("Erro ao abrir o ticket. Tente novamente.");
        } finally {
            setSubmitting(false);
        }
    };

    const getStatusBadge = (status: string) => {
        const s = status.toLowerCase();
        // Status de Conclusão
        if (s === "closed" || s === "concluído" || s === "concluido" || s === "complete" || s === "solicitações") {
            return <Badge className="bg-green-500/10 text-green-500 border-green-500/20 hover:bg-green-500/20 transition-all">Concluído</Badge>;
        }
        // Status em Andamento
        if (s === "in progress" || s === "em processo" || s === "iniciado" || s === "revisão" || s === "revisao") {
            return <Badge className="bg-blue-400/10 text-blue-400 border-blue-400/20 hover:bg-blue-400/20 transition-all font-black text-[10px] uppercase">Em Andamento</Badge>;
        }
        // Status Inicial / Standby
        return <Badge className="bg-yellow-500/10 text-yellow-500 border-yellow-500/20 hover:bg-yellow-500/20 transition-all font-black text-[10px] uppercase">Aberto</Badge>;
    };

    return (
        <div className="flex-1 flex flex-col">
            {/* Header */}
            <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
                <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between">
                    <div>
                        <h1 className="text-xl md:text-2xl font-bold text-slate-900">Suporte</h1>
                    </div>
                    <div>
                        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                            <DialogTrigger asChild>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="gap-2 h-8 md:h-9 px-3 md:px-4 bg-white border-slate-200 text-slate-700 font-bold hover:bg-slate-50 shadow-sm"
                                >
                                    <PlusCircle className="h-4 w-4" />
                                    <span className="hidden sm:inline">Abrir Novo Ticket</span>
                                    <span className="sm:hidden">Novo Ticket</span>
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="w-[95vw] sm:max-w-[500px] bg-white border-none rounded-2xl p-4 md:p-6 overflow-y-auto max-h-[90vh]">
                                <DialogHeader>
                                    <DialogTitle className="text-lg md:text-xl font-bold text-slate-900">Como podemos ajudar?</DialogTitle>
                                    <DialogDescription className="text-sm text-slate-500">
                                        Descreva o problema ou dúvida que você está enfrentando.
                                    </DialogDescription>
                                </DialogHeader>
                                <form onSubmit={handleCreateTicket} className="space-y-4 md:space-y-6 pt-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="title" className="text-xs font-bold text-slate-700 uppercase tracking-wider">Resumo do Problema (Título)</Label>
                                        <Input
                                            id="title"
                                            placeholder="Ex: Não consigo sincronizar anúncios"
                                            value={title}
                                            onChange={(e) => setTitle(e.target.value)}
                                            className="h-11 border-slate-200 focus:border-blue-500 transition-all rounded-xl text-sm"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="description" className="text-xs font-bold text-slate-700 uppercase tracking-wider">Descrição Detalhada</Label>
                                        <Textarea
                                            id="description"
                                            placeholder="Explique com detalhes o que está acontecendo..."
                                            value={description}
                                            onChange={(e) => setDescription(e.target.value)}
                                            className="border-slate-200 min-h-[100px] focus:border-blue-500 transition-all rounded-xl text-sm"
                                        />
                                    </div>

                                    <div className="space-y-3">
                                        <Label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Anexar Arquivos (Opcional)</Label>
                                        <div
                                            onClick={() => fileInputRef.current?.click()}
                                            className="border-2 border-dashed border-slate-200 rounded-xl p-4 flex flex-col items-center justify-center gap-2 cursor-pointer hover:bg-slate-50 hover:border-blue-300 transition-all"
                                        >
                                            <Paperclip className="h-5 w-5 text-slate-400" />
                                            <span className="text-xs font-bold text-slate-500 text-center">Clique para anexar imagens ou documentos</span>
                                            <input
                                                type="file"
                                                multiple
                                                className="hidden"
                                                ref={fileInputRef}
                                                onChange={handleFileChange}
                                            />
                                        </div>

                                         {(files?.length || 0) > 0 && (
                                            <div className="flex flex-wrap gap-2 mt-2">
                                                {files.map((file, index) => (
                                                    <div key={index} className="flex items-center gap-2 bg-blue-50 px-3 py-1.5 rounded-lg border border-blue-100 group">
                                                        <span className="text-[10px] font-bold text-blue-700 max-w-[100px] truncate">{file.name}</span>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => { e.stopPropagation(); removeFile(index); }}
                                                            className="text-slate-400 hover:text-red-500 transition-colors"
                                                        >
                                                            <X className="h-3 w-3" />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <DialogFooter className="pt-2">
                                        <Button
                                            type="submit"
                                            disabled={submitting}
                                            className="w-full bg-[#124675] hover:bg-[#124675]/90 text-white font-bold py-5 md:py-6 rounded-xl"
                                        >
                                            {submitting ? (
                                                <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Enviando...</>
                                            ) : (
                                                "Enviar Ticket"
                                            )}
                                        </Button>
                                    </DialogFooter>
                                </form>
                            </DialogContent>
                        </Dialog>
                    </div>
                </div>
            </div>

            {/* Content */}
            <div className="flex-1 p-4 md:p-8 space-y-6 md:space-y-8 bg-slate-50/50 pb-32 md:pb-8">

                <Card className="bg-white border-none shadow-md rounded-2xl overflow-hidden">
                    <CardHeader className="border-b border-slate-50 pb-4">
                        <CardTitle className="text-lg font-bold text-slate-900">Seus Chamados</CardTitle>
                        <CardDescription className="text-sm text-slate-500">Acompanhe o status de todos os seus tickets em tempo real.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                        {loading ? (
                            <div className="flex flex-col items-center justify-center py-24 gap-4">
                                <Loader2 className="h-10 w-10 text-blue-600 animate-spin" />
                                <p className="text-slate-400 font-bold text-sm uppercase tracking-widest">Carregando...</p>
                            </div>
                        ) : (tickets?.length || 0) === 0 ? (
                            <div className="flex flex-col items-center justify-center py-20 gap-4 text-center px-6">
                                <div className="bg-slate-100 h-16 w-16 rounded-full flex items-center justify-center">
                                    <HelpCircle className="h-8 w-8 text-slate-300" />
                                </div>
                                <div>
                                    <p className="text-slate-900 text-lg font-bold">Você ainda não abriu nenhum ticket.</p>
                                    <p className="text-slate-400 text-sm">Seus futuros chamados aparecerão nesta lista.</p>
                                </div>
                            </div>
                        ) : (
                            <>
                                {/* Mobile Cards View */}
                                <div className="block md:hidden divide-y divide-slate-50">
                                    {tickets?.map((ticket) => (
                                        <div key={ticket.id} className="p-4 space-y-3">
                                            <div className="flex justify-between items-start">
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                                    {format(new Date(ticket.created_at), "dd MMM, HH:mm", { locale: ptBR })}
                                                </span>
                                                {getStatusBadge(ticket.status)}
                                            </div>
                                            <div>
                                                <h3 className="font-bold text-slate-900 text-sm leading-tight">{ticket.title}</h3>
                                                {ticket.description && (
                                                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{ticket.description}</p>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {/* Desktop Table View */}
                                <div className="hidden md:block overflow-x-auto">
                                    <Table>
                                        <TableHeader className="bg-slate-50/50">
                                            <TableRow className="border-none hover:bg-transparent">
                                                <TableHead className="text-slate-500 font-bold py-4 pl-6 uppercase tracking-wider text-[11px]">Data de Abertura</TableHead>
                                                <TableHead className="text-slate-500 font-bold py-4 uppercase tracking-wider text-[11px]">Ticket / Assunto</TableHead>
                                                <TableHead className="text-slate-500 font-bold py-4 uppercase tracking-wider text-[11px] text-right pr-6">Status</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {tickets?.map((ticket) => (
                                                <TableRow key={ticket.id} className="border-b border-slate-100 hover:bg-slate-50/50 transition-colors group last:border-none">
                                                    <TableCell className="text-slate-500 font-medium py-4 pl-6 text-sm">
                                                        {format(new Date(ticket.created_at), "dd MMM, HH:mm", { locale: ptBR })}
                                                    </TableCell>
                                                    <TableCell className="py-4">
                                                        <div className="font-bold text-slate-900 text-sm">
                                                            {ticket.title}
                                                        </div>
                                                        {ticket.description && (
                                                            <div className="text-xs text-slate-400 mt-1 line-clamp-1 max-w-md font-medium">
                                                                {ticket.description}
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="py-4 text-right pr-6">
                                                        {getStatusBadge(ticket.status)}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            </>
                        )}
                    </CardContent>
                </Card>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-5 md:p-6 bg-white rounded-2xl shadow-sm border border-slate-100 hover:shadow-md transition-all">
                        <h3 className="font-bold text-slate-900 mb-2 text-sm md:text-base">Prazos de Atendimento</h3>
                        <p className="text-xs md:text-sm text-slate-500 leading-relaxed">Respondemos todos os chamados em até 24 horas úteis, priorizando casos críticos.</p>
                    </div>
                    <div className="p-5 md:p-6 bg-white rounded-2xl shadow-sm border border-slate-100 hover:shadow-md transition-all">
                        <h3 className="font-bold text-slate-900 mb-2 text-sm md:text-base">Horário de Suporte</h3>
                        <p className="text-xs md:text-sm text-slate-500 leading-relaxed">Nossa equipe está disponível de segunda a sexta-feira, das 08h às 18h.</p>
                    </div>
                    <div className="p-5 md:p-6 bg-white rounded-2xl shadow-sm border border-slate-100 hover:shadow-md transition-all">
                        <h3 className="font-bold text-slate-900 mb-2 text-sm md:text-base">Central de Ajuda</h3>
                        <p className="text-xs md:text-sm text-slate-500 leading-relaxed">Acesse tutoriais e guias rápidos em nossa base de conhecimento exclusiva.</p>
                    </div>
                </div>
            </div>
        </div>
    );
}
