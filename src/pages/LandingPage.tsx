import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  Users, 
  Copy, 
  BarChart3, 
  Settings, 
  Search, 
  Zap, 
  CheckCircle2, 
  ArrowRight,
  Monitor,
  ShieldCheck,
  Globe,
  Database
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

const LandingPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const features = [
    {
      icon: <Users className="h-6 w-6 text-primary" />,
      title: "Gestão Multi-contas",
      description: "Gerencie múltiplas contas do Mercado Livre em uma única interface, alternando entre elas instantaneamente."
    },
    {
      icon: <Copy className="h-6 w-6 text-primary" />,
      title: "Duplicação Inteligente",
      description: "Duplique anúncios em massa com otimização de títulos e mapeamento automático de atributos obrigatórios."
    },
    {
      icon: <BarChart3 className="h-6 w-6 text-primary" />,
      title: "Métricas Avançadas",
      description: "Visualize faturamento, visitas, conversão e tendências com dashboards intuitivos e detalhados."
    },
    {
       icon: <ShieldCheck className="h-6 w-6 text-primary" />,
       title: "White Label Premium",
       description: "Personalize o painel com sua marca e ofereça uma experiência exclusiva para seus clientes de agência."
    },
    {
      icon: <Search className="h-6 w-6 text-primary" />,
      title: "Pesquisa de Mercado",
      description: "Analise a concorrência e identifique oportunidades lucrativas com nossa ferramenta de market research."
    },
    {
      icon: <Zap className="h-6 w-6 text-primary" />,
      title: "Automação ClickUp",
      description: "Integrado com ClickUp para transformar métricas de anúncios em tarefas acionáveis para sua equipe."
    }
  ];

  const stats = [
    { label: "Usuários Ativos", value: "2.5k+" },
    { label: "Anúncios Sincronizados", value: "1.2M+" },
    { label: "Faturamento Gerenciado", value: "R$ 45M+" },
    { label: "Taxa de Conversão", value: "+18%" }
  ];

  return (
    <div className="min-h-screen bg-background font-sans selection:bg-primary/20 selection:text-primary">
      {/* Navbar overlay */}
      <nav className="fixed top-0 w-full z-50 bg-background/80 backdrop-blur-md border-b">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 bg-primary rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-xl">M</span>
            </div>
            <span className="text-xl font-bold tracking-tight bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">
              Mercado Mind
            </span>
          </div>
          <div className="hidden md:flex items-center gap-8">
            <a href="#features" className="text-sm font-medium hover:text-primary transition-colors">Funcionalidades</a>
            <a href="#about" className="text-sm font-medium hover:text-primary transition-colors">Sobre</a>
            <a href="#pricing" className="text-sm font-medium hover:text-primary transition-colors">Planos</a>
          </div>
          <div className="flex items-center gap-4">
            {user ? (
              <Button onClick={() => navigate("/")} className="rounded-full px-6">
                Entrar no Painel
              </Button>
            ) : (
              <>
                <Link to="/login" className="text-sm font-medium hover:text-primary transition-colors px-4">Login</Link>
                <Button onClick={() => navigate("/login")} className="rounded-full px-6 shadow-soft hover:shadow-medium transition-all">
                  Começar Agora
                </Button>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative pt-32 pb-20 md:pt-48 md:pb-32 overflow-hidden">
        {/* Background blobs */}
        <div className="absolute top-0 -left-20 w-72 h-72 bg-primary/10 rounded-full blur-3xl -z-10 animate-pulse" />
        <div className="absolute bottom-40 -right-20 w-96 h-96 bg-primary/5 rounded-full blur-3xl -z-10" />

        <div className="container mx-auto px-4">
          <div className="flex flex-col lg:flex-row items-center gap-12">
            <div className="flex-1 text-center lg:text-left space-y-8 max-w-2xl lg:max-w-none">
              <Badge variant="outline" className="py-1 px-4 border-primary/20 text-primary bg-primary/5 rounded-full animate-in fade-in slide-in-from-bottom-2">
                🚀 A plataforma definitiva para vendedores profissionais
              </Badge>
              <h1 className="text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight leading-tight md:leading-[1.1] animate-in fade-in slide-in-from-bottom-4 duration-500">
                Domine o Mercado Livre com <span className="text-primary italic">Inteligência</span>.
              </h1>
              <p className="text-lg md:text-xl text-muted-foreground max-w-xl mx-auto lg:mx-0 animate-in fade-in slide-in-from-bottom-6 duration-700">
                Gestão simplificada de múltiplos perfis, anúncios em massa e métricas precisas. Tudo o que você precisa para escalar sua operação em um só lugar.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4 animate-in fade-in slide-in-from-bottom-8 duration-1000">
                <Button size="lg" className="rounded-full px-8 h-14 text-lg font-semibold shadow-large hover:scale-105 transition-transform" onClick={() => navigate("/login")}>
                  Teste agora gratuitamente
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
                <Button variant="outline" size="lg" className="rounded-full px-8 h-14 text-lg border-2 hover:bg-muted" onClick={() => window.location.href="#features"}>
                  Ver funcionalidades
                </Button>
              </div>
              <div className="flex items-center justify-center lg:justify-start gap-6 pt-4 grayscale opacity-60">
                <div className="flex items-center gap-1.5"><Database className="h-5 w-5" /> <span className="font-semibold">Cloud Sync</span></div>
                <div className="flex items-center gap-1.5"><Globe className="h-5 w-5" /> <span className="font-semibold">Global Access</span></div>
                <div className="flex items-center gap-1.5"><Monitor className="h-5 w-5" /> <span className="font-semibold">Desktop Ready</span></div>
              </div>
            </div>
            <div className="flex-1 w-full max-w-[600px] lg:max-w-none animate-in fade-in zoom-in duration-1000">
              <div className="relative group">
                <div className="absolute -inset-1 bg-gradient-to-r from-primary to-blue-600 rounded-2xl blur opacity-20 group-hover:opacity-30 transition duration-1000"></div>
                <div className="relative bg-card border rounded-2xl overflow-hidden shadow-2xl">
                   {/* Mockup header */}
                   <div className="bg-muted/50 border-b px-4 py-3 flex items-center justify-between">
                     <div className="flex gap-2">
                       <div className="w-3 h-3 rounded-full bg-red-400" />
                       <div className="w-3 h-3 rounded-full bg-yellow-400" />
                       <div className="w-3 h-3 rounded-full bg-green-400" />
                     </div>
                     <div className="h-5 flex-1 mx-4 bg-muted rounded flex items-center px-4">
                       <div className="w-1/2 h-1 bg-muted-foreground/20 rounded" />
                     </div>
                     <div className="w-8 h-5 rounded bg-muted-foreground/10" />
                   </div>
                   <div className="aspect-[16/10] bg-slate-100 dark:bg-slate-900 overflow-hidden">
                      <img 
                        src="/painel_hero_mockup.png" 
                        alt="Mercado Mind Dashboard Mockup" 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-10000"
                      />
                   </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section className="bg-primary/5 py-12">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {stats.map((stat, i) => (
              <div key={i} className="text-center space-y-2">
                <h3 className="text-3xl md:text-4xl font-extrabold text-primary">{stat.value}</h3>
                <p className="text-sm font-medium text-muted-foreground uppercase tracking-widest">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="py-24 md:py-32">
        <div className="container mx-auto px-4">
          <div className="text-center max-w-3xl mx-auto mb-20 space-y-4">
            <h2 className="text-lg font-bold text-primary uppercase tracking-widest">Funcionalidades</h2>
            <h3 className="text-4xl md:text-5xl font-bold tracking-tight">Tudo o que você precisa em uma única plataforma.</h3>
            <p className="text-lg text-muted-foreground">Projetado especificamente para as dores do vendedor profissional no Mercado Livre.</p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {features.map((feature, i) => (
              <Card key={i} className="border-none bg-card shadow-soft hover:shadow-medium transition-all group overflow-hidden">
                <div className="h-1 bg-transparent group-hover:bg-primary transition-all w-full" />
                <CardContent className="p-8 space-y-4">
                  <div className="h-12 w-12 rounded-2xl bg-primary/10 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                    {feature.icon}
                  </div>
                  <h4 className="text-xl font-bold leading-none">{feature.title}</h4>
                  <p className="text-muted-foreground leading-relaxed leading-relaxed">
                    {feature.description}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Detailed Feature Section */}
      <section className="py-24 bg-card border-y relative overflow-hidden">
        <div className="absolute top-1/2 -left-20 w-80 h-80 bg-primary/5 rounded-full blur-3xl" />
        <div className="container mx-auto px-4">
          <div className="flex flex-col lg:flex-row items-center gap-16">
            <div className="flex-1 space-y-8">
              <h3 className="text-3xl md:text-4xl font-bold tracking-tight">Duplicação de Anúncios Profissional</h3>
              <p className="text-lg text-muted-foreground leading-relaxed">
                Pare de perder horas preenchendo fichas técnicas. Com nossa ferramenta de duplicação, você replica seus anúncios de sucesso em novas contas ou na mesma conta com variações estratégicas.
              </p>
              <ul className="space-y-4">
                {[
                  "Mapeamento inteligente de atributos obrigatórios",
                  "Otimização de títulos para SEO no Mercado Livre",
                  "Upload em massa de preços e estoques",
                  "Vínculo automático com tabelas de medidas"
                ].map((item, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <CheckCircle2 className="h-5 w-5 text-green-500" />
                    <span className="font-medium">{item}</span>
                  </li>
                ))}
              </ul>
              <Button size="lg" variant="ghost" className="text-primary font-bold hover:bg-primary/5">
                Saiba como funciona <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
            </div>
            <div className="flex-1 w-full bg-slate-100 dark:bg-slate-800 rounded-3xl p-4 md:p-8 shadow-inner border border-primary/10">
               <div className="bg-card rounded-2xl p-6 shadow-medium space-y-6">
                  <div className="flex items-center justify-between border-b pb-4">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 bg-muted rounded-full overflow-hidden flex items-center justify-center italic text-muted-foreground">Product</div>
                      <div>
                        <p className="font-bold">Smartphone Premium X1</p>
                        <p className="text-xs text-muted-foreground">ID: MLB349502847</p>
                      </div>
                    </div>
                    <Badge className="bg-green-100 text-green-700 hover:bg-green-100 border-none">Ativo</Badge>
                  </div>
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-3 bg-muted rounded-lg border border-dashed text-center">
                         <p className="text-xs text-muted-foreground mb-1 uppercase tracking-tighter">Vendas</p>
                         <p className="text-xl font-bold">1.284</p>
                      </div>
                      <div className="p-3 bg-muted rounded-lg border border-dashed text-center">
                         <p className="text-xs text-muted-foreground mb-1 uppercase tracking-tighter">Visitas</p>
                         <p className="text-xl font-bold">42.9k</p>
                      </div>
                    </div>
                    <Button className="w-full bg-primary hover:bg-primary/90 flex items-center justify-center gap-2">
                       <Copy className="h-4 w-4" /> Duplicar Anúncio
                    </Button>
                  </div>
               </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-24 md:py-32">
        <div className="container mx-auto px-4">
          <div className="bg-primary rounded-[2rem] p-12 md:p-24 text-center space-y-8 relative overflow-hidden shadow-large">
            {/* CTA Background Decoration */}
            <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-20 -mt-20 blur-3xl" />
            <div className="absolute bottom-0 left-0 w-64 h-64 bg-black/10 rounded-full -ml-20 -mb-20 blur-3xl" />
            
            <h3 className="text-4xl md:text-6xl font-extrabold text-white tracking-tight">Pronto para elevar seu nível?</h3>
            <p className="text-xl text-primary-foreground/80 max-w-2xl mx-auto">
              Junte-se a milhares de vendedores que já estão escalando suas operações com o Mercado Mind.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Button size="lg" variant="secondary" className="rounded-full px-12 h-16 text-lg font-bold shadow-soft hover:shadow-medium transition-all" onClick={() => navigate("/login")}>
                Começar agora gratuitamente
              </Button>
            </div>
            <p className="text-sm text-primary-foreground/50">
              Não é necessário cartão de crédito para testar.
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-background border-t py-20">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-12">
            <div className="col-span-1 md:col-span-2 space-y-6">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 bg-primary rounded-lg flex items-center justify-center">
                  <span className="text-white font-bold text-xl">M</span>
                </div>
                <span className="text-xl font-bold tracking-tight">Mercado Mind</span>
              </div>
              <p className="text-muted-foreground max-w-sm">
                A ferramenta líder em gestão inteligente para Mercado Livre. Automatize, escale e domine seu nicho com dados reais.
              </p>
            </div>
            <div className="space-y-6">
              <h5 className="font-bold uppercase tracking-widest text-sm">Plataforma</h5>
              <ul className="space-y-3 text-muted-foreground text-sm">
                <li><a href="#" className="hover:text-primary transition-colors">Funcionalidades</a></li>
                <li><a href="#" className="hover:text-primary transition-colors">Planos</a></li>
                <li><a href="#" className="hover:text-primary transition-colors">API para Desenvolvedores</a></li>
                <li><a href="#" className="hover:text-primary transition-colors">Roadmap</a></li>
              </ul>
            </div>
            <div className="space-y-6">
              <h5 className="font-bold uppercase tracking-widest text-sm">Legal</h5>
              <ul className="space-y-3 text-muted-foreground text-sm">
                <li><a href="#" className="hover:text-primary transition-colors">Termos de Uso</a></li>
                <li><a href="#" className="hover:text-primary transition-colors">Privacidade</a></li>
                <li><a href="#" className="hover:text-primary transition-colors">Cookies</a></li>
              </ul>
            </div>
          </div>
          <div className="mt-20 pt-8 border-t flex flex-col md:row items-center justify-between gap-4 text-xs text-muted-foreground">
            <p>© 2026 Mercado Mind. Todos os direitos reservados.</p>
            <div className="flex gap-6">
              <a href="#" className="hover:text-primary">Twitter</a>
              <a href="#" className="hover:text-primary">LinkedIn</a>
              <a href="#" className="hover:text-primary">Instagram</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
