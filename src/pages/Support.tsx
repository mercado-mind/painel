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
import api from "@/services/api";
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
            const response = await api.get("/support/tickets");
            setTickets(response.data.tickets);
        } catch (error) {
            console.error("Erro ao buscar tickets:", error);
            toast.error("Erro ao carregar seus chamados.");
        } finally {
            setLoading(false);
        }
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const newFiles = Array.from(e.target.files);
            setFiles(prev => [...prev, ...newFiles]);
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

            await api.post("/support/tickets", formData, {
                headers: {
                    "Content-Type": "multipart/form-data",
                },
            });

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
        <div className="container mx-auto p-6 space-y-8 animate-in fade-in duration-500 bg-[#124675]/5 min-h-full rounded-3xl">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-black tracking-tight text-[#124675] flex items-center gap-3">
                        <HelpCircle className="h-8 w-8 text-[#124675]" />
                        Suporte ao Cliente
                    </h1>
                    <p className="text-slate-600 mt-2 font-medium">
                        Estamos aqui para ajudar com qualquer dúvida ou problema na plataforma.
                    </p>
                </div>

                <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                    <DialogTrigger asChild>
                        <Button className="bg-[#124675] hover:bg-[#124675]/90 text-white font-bold px-6 py-6 rounded-xl shadow-lg shadow-[#124675]/20 transition-all transform hover:scale-[1.02] active:scale-[0.98] gap-2">
                            <PlusCircle className="h-5 w-5" />
                            Abrir Novo Ticket
                        </Button>
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-[500px] bg-white border-none text-[#124675] rounded-2xl">
                        <DialogHeader>
                            <DialogTitle className="text-2xl font-black">Como podemos ajudar?</DialogTitle>
                            <DialogDescription className="text-slate-500 font-medium">
                                Descreva o problema ou dúvida que você está enfrentando.
                            </DialogDescription>
                        </DialogHeader>
                        <form onSubmit={handleCreateTicket} className="space-y-6 pt-4">
                            <div className="space-y-2">
                                <Label htmlFor="title" className="text-sm font-bold text-[#124675]">Resumo do Problema (Título)</Label>
                                <Input
                                    id="title"
                                    placeholder="Ex: Não consigo sincronizar anúncios"
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    className="bg-slate-50 border-slate-200 text-[#124675] focus:ring-[#124675]/20 focus:border-[#124675] transition-all rounded-xl"
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="description" className="text-sm font-bold text-[#124675]">Descrição Detalhada</Label>
                                <Textarea
                                    id="description"
                                    placeholder="Explique com detalhes o que está acontecendo..."
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    className="bg-slate-50 border-slate-200 text-[#124675] min-h-[120px] focus:ring-[#124675]/20 focus:border-[#124675] transition-all rounded-xl"
                                />
                            </div>

                            <div className="space-y-3">
                                <Label className="text-sm font-bold text-[#124675]">Anexar Arquivos (Opcional)</Label>
                                <div 
                                    onClick={() => fileInputRef.current?.click()}
                                    className="border-2 border-dashed border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer hover:bg-slate-50 hover:border-[#124675]/30 transition-all"
                                >
                                    <Paperclip className="h-6 w-6 text-slate-400" />
                                    <span className="text-sm font-bold text-slate-500">Clique para anexar imagens ou documentos</span>
                                    <input 
                                        type="file" 
                                        multiple 
                                        className="hidden" 
                                        ref={fileInputRef}
                                        onChange={handleFileChange}
                                    />
                                </div>

                                {files.length > 0 && (
                                    <div className="flex flex-wrap gap-2 mt-2">
                                        {files.map((file, index) => (
                                            <div key={index} className="flex items-center gap-2 bg-[#124675]/5 px-3 py-1.5 rounded-lg border border-[#124675]/10 group">
                                                <span className="text-xs font-bold text-[#124675] max-w-[120px] truncate">{file.name}</span>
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

                            <DialogFooter>
                                <Button
                                    type="submit"
                                    disabled={submitting}
                                    className="w-full bg-[#124675] hover:bg-[#124675]/90 text-white font-bold py-6 rounded-xl shadow-lg shadow-[#124675]/20"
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

            <Card className="bg-white border-none shadow-xl shadow-[#124675]/5 rounded-3xl overflow-hidden">
                <CardHeader className="border-b border-slate-50 pb-6">
                    <CardTitle className="text-xl font-black text-[#124675]">Seus Chamados</CardTitle>
                    <CardDescription className="text-slate-500 font-medium">Acompanhe o status de todos os seus tickets em tempo real.</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-24 gap-4">
                            <Loader2 className="h-10 w-10 text-[#124675] animate-spin" />
                            <p className="text-slate-400 font-bold">Carregando seus tickets...</p>
                        </div>
                    ) : tickets.length === 0 ? (
                        <div className="text-center py-24 px-6">
                            <div className="bg-slate-50 h-20 w-20 rounded-full flex items-center justify-center mx-auto mb-6">
                                <HelpCircle className="h-10 w-10 text-slate-300" />
                            </div>
                            <p className="text-[#124675] text-lg font-black">Você ainda não abriu nenhum ticket.</p>
                            <p className="text-slate-400 font-medium mt-1">Seus futuros chamados aparecerão aqui.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader className="bg-slate-50/50">
                                    <TableRow className="border-none hover:bg-transparent">
                                        <TableHead className="text-[#124675] font-black py-5 pl-8 uppercase tracking-widest text-[10px]">Data de Abertura</TableHead>
                                        <TableHead className="text-[#124675] font-black py-5 uppercase tracking-widest text-[10px]">Ticket / Assunto</TableHead>
                                        <TableHead className="text-[#124675] font-black py-5 uppercase tracking-widest text-[10px]">Status Atual</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {tickets.map((ticket) => (
                                        <TableRow key={ticket.id} className="border-b border-slate-50 hover:bg-slate-50/30 transition-colors group last:border-none">
                                            <TableCell className="text-slate-500 font-bold py-6 pl-8">
                                                {format(new Date(ticket.created_at), "dd MMM, HH:mm", { locale: ptBR })}
                                            </TableCell>
                                            <TableCell className="py-6">
                                                <div className="font-black text-[#124675] text-base group-hover:translate-x-1 transition-transform">
                                                    {ticket.title}
                                                </div>
                                                {ticket.description && (
                                                    <div className="text-xs text-slate-400 mt-1 line-clamp-1 max-w-md font-medium">
                                                        {ticket.description}
                                                    </div>
                                                )}
                                            </TableCell>
                                            <TableCell className="py-6">
                                                {getStatusBadge(ticket.status)}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </CardContent>
            </Card>

            <div className="grid md:grid-cols-3 gap-6">
                <div className="p-8 bg-white rounded-3xl shadow-lg shadow-[#124675]/5 border border-white group hover:border-[#124675]/10 transition-all">
                    <h3 className="font-black text-[#124675] mb-3 text-lg">Prazos de Atendimento</h3>
                    <p className="text-sm text-slate-500 font-medium leading-relaxed">Respondemos todos os chamados em até 24 horas úteis, priorizando casos críticos.</p>
                </div>
                <div className="p-8 bg-white rounded-3xl shadow-lg shadow-[#124675]/5 border border-white group hover:border-[#124675]/10 transition-all">
                    <h3 className="font-black text-[#124675] mb-3 text-lg">Horário de Suporte</h3>
                    <p className="text-sm text-slate-500 font-medium leading-relaxed">Nossa equipe está disponível de segunda a sexta-feira, das 09h às 18h.</p>
                </div>
                <div className="p-8 bg-white rounded-3xl shadow-lg shadow-[#124675]/5 border border-white group hover:border-[#124675]/10 transition-all">
                    <h3 className="font-black text-[#124675] mb-3 text-lg">Central de Ajuda</h3>
                    <p className="text-sm text-slate-500 font-medium leading-relaxed">Acesse tutoriais e guias rápidos em nossa base de conhecimento exclusiva.</p>
                </div>
            </div>
        </div>
    );
}
