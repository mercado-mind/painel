import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { 
  Megaphone, 
  Send, 
  Trash2, 
  Users, 
  Clock, 
  AlertCircle,
  CheckCircle,
  Eye,
  Plus,
  Loader2
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function AdminAnnouncements() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  
  // New Announcement State
  const [newAnnouncement, setNewAnnouncement] = useState({
    title: "",
    content: "",
    target_role: "all",
    priority: "info"
  });

  useEffect(() => {
    loadAnnouncements();
  }, []);

  const loadAnnouncements = async () => {
    const { data, error } = await (supabase
      .from('system_announcements' as any) as any)
      .select('*')
      .order('created_at', { ascending: false });
    
    if (!error) setAnnouncements(data || []);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await (supabase
        .from('system_announcements' as any) as any)
        .insert([newAnnouncement]);

      if (error) throw error;

      toast({ title: "Sucesso", description: "Comunicado enviado com sucesso!" });
      setNewAnnouncement({ title: "", content: "", target_role: "all", priority: "info" });
      loadAnnouncements();
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await (supabase
        .from('system_announcements' as any) as any)
        .delete()
        .eq('id', id);
      
      if (error) throw error;
      loadAnnouncements();
      toast({ title: "Excluído", description: "Comunicado removido." });
    } catch (err: any) {
        toast({ title: "Erro", description: "Erro ao excluir." });
    }
  };
  return (
    <div className="min-h-screen bg-slate-50/50 p-6 font-sans">
      <div className="max-w-6xl mx-auto">
        <div className="mb-10">
          <h1 className="text-2xl font-bold text-[#124675] tracking-tight flex items-center gap-3">
            <Megaphone className="text-primary h-6 w-6" />
            Comunicados do Sistema
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Interface de Comunicação Global
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Form Side */}
          <div className="lg:col-span-1">
            <Card className="bg-white border-slate-200/60 shadow-sm sticky top-8">
              <CardHeader className="border-b border-slate-100">
                <CardTitle className="text-sm font-bold uppercase tracking-widest flex items-center gap-2">
                    <Plus className="h-4 w-4 text-primary" /> Criar Mensagem
                </CardTitle>
              </CardHeader>
              <CardContent className="p-6">
                <form onSubmit={handleCreate} className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-bold uppercase text-slate-500">Título Curto</Label>
                    <Input 
                      value={newAnnouncement.title}
                      onChange={e => setNewAnnouncement({...newAnnouncement, title: e.target.value})}
                      placeholder="Alerta de Manutenção..."
                      required
                      className="bg-slate-50 border-slate-200"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-bold uppercase text-slate-500">Corpo da Mensagem</Label>
                    <Textarea 
                      value={newAnnouncement.content}
                      onChange={e => setNewAnnouncement({...newAnnouncement, content: e.target.value})}
                      placeholder="Digite sua mensagem aqui..."
                      required
                      className="bg-slate-50 border-slate-200 min-h-[120px]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="text-[10px] font-bold uppercase text-slate-500">Público Alvo</Label>
                      <Select 
                        value={newAnnouncement.target_role} 
                        onValueChange={v => setNewAnnouncement({...newAnnouncement, target_role: v})}
                      >
                        <SelectTrigger className="bg-slate-50 border-slate-200 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos</SelectItem>
                          <SelectItem value="cliente">Apenas Clientes</SelectItem>
                          <SelectItem value="cliente_saas">Apenas SaaS</SelectItem>
                          <SelectItem value="funcionario">Apenas Equipe</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] font-bold uppercase text-slate-500">Nível</Label>
                      <Select 
                        value={newAnnouncement.priority} 
                        onValueChange={v => setNewAnnouncement({...newAnnouncement, priority: v})}
                      >
                        <SelectTrigger className="bg-slate-50 border-slate-200 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="info">Info (Azul)</SelectItem>
                          <SelectItem value="warning">Aviso (Amarelo)</SelectItem>
                          <SelectItem value="urgent">Urgente (Vermelho)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <Button 
                    type="submit" 
                    disabled={loading}
                    className="w-full bg-[#124675] text-white hover:bg-[#0d3458] font-bold h-11 uppercase text-xs tracking-widest"
                  >
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                    ENVIAR AGORA
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          {/* List Side */}
          <div className="lg:col-span-2 space-y-4">
            <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
              <Clock className="h-3 w-3" /> Transmissões Recentes
            </h2>
            
            {announcements.length === 0 ? (
                <div className="h-48 border border-dashed border-slate-200 rounded-xl flex items-center justify-center text-slate-400 text-xs uppercase">
                    Nenhum comunicado ativo encontrado nos logs.
                </div>
            ) : announcements.map((ann) => (
              <Card key={ann.id} className="bg-white border-slate-200/60 hover:border-primary/20 transition-all shadow-sm">
                <CardContent className="p-5">
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex items-center gap-3">
                        {ann.priority === 'urgent' ? (
                            <AlertCircle className="h-5 w-5 text-red-500 animate-pulse" />
                        ) : ann.priority === 'warning' ? (
                            <AlertCircle className="h-5 w-5 text-amber-500" />
                        ) : (
                            <CheckCircle className="h-5 w-5 text-blue-500" />
                        )}
                        <div>
                            <h3 className="font-bold text-slate-800">{ann.title}</h3>
                            <div className="flex gap-2 mt-1">
                                <Badge variant="outline" className="text-[8px] font-bold uppercase border-slate-200 text-slate-500">
                                    Público: {ann.target_role === 'all' ? 'Todos' : ann.target_role}
                                </Badge>
                                <Badge className={`text-[8px] font-bold uppercase ${
                                    ann.priority === 'urgent' ? 'bg-red-50 text-red-600 border-red-100' : 
                                    ann.priority === 'warning' ? 'bg-amber-50 text-amber-600 border-amber-100' : 
                                    'bg-blue-50 text-blue-600 border-blue-100'
                                }`}>
                                    {ann.priority === 'urgent' ? 'Urgente' : ann.priority === 'warning' ? 'Aviso' : 'Info'}
                                </Badge>
                            </div>
                        </div>
                    </div>
                    <Button 
                        variant="ghost" 
                        size="icon" 
                        onClick={() => handleDelete(ann.id)}
                        className="text-slate-400 hover:text-red-500"
                    >
                        <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed pl-8">
                    {ann.content}
                  </p>
                  <div className="mt-4 pt-4 border-t border-slate-50 flex justify-between items-center pl-8">
                    <span className="text-[10px] text-slate-400">
                        {new Date(ann.created_at).toLocaleString('pt-BR')}
                    </span>
                    <div className="flex items-center gap-1 text-[10px] text-emerald-600 font-bold uppercase">
                        <Eye className="h-3 w-3" /> Visualizado por Usuários
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

