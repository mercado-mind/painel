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
  Plus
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
    <div className="admin-theme min-h-screen bg-background p-8 font-sans">
      <div className="max-w-6xl mx-auto">
        <div className="mb-10">
          <h1 className="text-3xl font-black text-foreground tracking-tighter flex items-center gap-3">
            <Megaphone className="text-primary h-8 w-8" />
            SYSTEM <span className="text-primary">BROADCAST</span>
          </h1>
          <p className="text-muted-foreground text-xs font-mono uppercase tracking-widest mt-1">
            Global Communication Interface
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Form Side */}
          <div className="lg:col-span-1">
            <Card className="bg-card border-primary/20 shadow-[var(--glow-cyan)] sticky top-8">
              <CardHeader className="border-b border-primary/10">
                <CardTitle className="text-sm font-bold uppercase tracking-widest flex items-center gap-2">
                    <Plus className="h-4 w-4 text-primary" /> Create Message
                </CardTitle>
              </CardHeader>
              <CardContent className="p-6">
                <form onSubmit={handleCreate} className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Short Title</Label>
                    <Input 
                      value={newAnnouncement.title}
                      onChange={e => setNewAnnouncement({...newAnnouncement, title: e.target.value})}
                      placeholder="Maintenance Alert..."
                      required
                      className="bg-primary/5 border-primary/10"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">Message Body</Label>
                    <Textarea 
                      value={newAnnouncement.content}
                      onChange={e => setNewAnnouncement({...newAnnouncement, content: e.target.value})}
                      placeholder="Type your message here..."
                      required
                      className="bg-primary/5 border-primary/10 min-h-[120px]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="text-[10px] font-bold uppercase text-muted-foreground">Target Audience</Label>
                      <Select 
                        value={newAnnouncement.target_role} 
                        onValueChange={v => setNewAnnouncement({...newAnnouncement, target_role: v})}
                      >
                        <SelectTrigger className="bg-primary/5 border-primary/10 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="admin-theme">
                          <SelectItem value="all">Everyone</SelectItem>
                          <SelectItem value="cliente">Only Clients</SelectItem>
                          <SelectItem value="cliente_saas">Only SaaS</SelectItem>
                          <SelectItem value="funcionario">Only Staff</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-[10px] font-bold uppercase text-muted-foreground">Level</Label>
                      <Select 
                        value={newAnnouncement.priority} 
                        onValueChange={v => setNewAnnouncement({...newAnnouncement, priority: v})}
                      >
                        <SelectTrigger className="bg-primary/5 border-primary/10 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="admin-theme">
                          <SelectItem value="info">Info (Blue)</SelectItem>
                          <SelectItem value="warning">Warning (Yellow)</SelectItem>
                          <SelectItem value="urgent">Urgent (Red)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <Button 
                    type="submit" 
                    disabled={loading}
                    className="w-full bg-primary text-primary-foreground font-bold shadow-[var(--glow-cyan)] h-11 uppercase text-xs tracking-widest"
                  >
                    <Send className="mr-2 h-4 w-4" /> BROADCAST NOW
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          {/* List Side */}
          <div className="lg:col-span-2 space-y-4">
            <h2 className="text-xs font-bold font-mono text-muted-foreground uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
              <Clock className="h-3 w-3" /> Recent Transmissions
            </h2>
            
            {announcements.length === 0 ? (
                <div className="h-48 border border-dashed border-primary/20 rounded-xl flex items-center justify-center text-muted-foreground font-mono text-xs uppercase">
                    No active broadcasts found in system logs.
                </div>
            ) : announcements.map((ann) => (
              <Card key={ann.id} className="bg-card/40 border-primary/5 hover:border-primary/20 transition-all">
                <CardContent className="p-5">
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex items-center gap-3">
                        {ann.priority === 'urgent' ? (
                            <AlertCircle className="h-5 w-5 text-red-500 animate-pulse" />
                        ) : ann.priority === 'warning' ? (
                            <AlertCircle className="h-5 w-5 text-amber-500" />
                        ) : (
                            <CheckCircle className="h-5 w-5 text-primary" />
                        )}
                        <div>
                            <h3 className="font-bold text-foreground">{ann.title}</h3>
                            <div className="flex gap-2 mt-1">
                                <Badge variant="outline" className="text-[8px] font-bold uppercase border-primary/20 text-muted-foreground">
                                    Target: {ann.target_role}
                                </Badge>
                                <Badge className={`text-[8px] font-bold uppercase ${
                                    ann.priority === 'urgent' ? 'bg-red-500/10 text-red-500' : 
                                    ann.priority === 'warning' ? 'bg-amber-500/10 text-amber-500' : 
                                    'bg-primary/10 text-primary'
                                }`}>
                                    {ann.priority}
                                </Badge>
                            </div>
                        </div>
                    </div>
                    <Button 
                        variant="ghost" 
                        size="icon" 
                        onClick={() => handleDelete(ann.id)}
                        className="text-muted-foreground hover:text-red-500"
                    >
                        <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <p className="text-sm text-foreground/80 leading-relaxed pl-8">
                    {ann.content}
                  </p>
                  <div className="mt-4 pt-4 border-t border-primary/5 flex justify-between items-center pl-8">
                    <span className="text-[10px] text-muted-foreground font-mono">
                        {new Date(ann.created_at).toLocaleString()}
                    </span>
                    <div className="flex items-center gap-1 text-[10px] text-emerald-500 font-bold uppercase">
                        <Eye className="h-3 w-3" /> Visualized by Users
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
