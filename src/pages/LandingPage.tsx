import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  BarChart3,
  Search,
  Zap,
  CheckCircle2,
  ArrowRight,
  TrendingUp,
  Layout,
  Lock,
  AlertTriangle,
  Calculator,
  Eye,
  ShieldCheck,
  Loader2
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useEffect, useState } from "react";

const LandingPage = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);

  // Robot Simulation State
  const [scanStep, setScanStep] = useState(0);
  const [scanProgress, setScanProgress] = useState(0);

  const scanItems = [
    { title: "Auditando Qualidade", icon: <Eye className="h-4 w-4" /> },
    { title: "Verificando FULL", icon: <Layout className="h-4 w-4" /> },
    { title: "Checando Moderações", icon: <AlertTriangle className="h-4 w-4" /> },
    { title: "Analisando Categorias", icon: <Search className="h-4 w-4" /> },
    { title: "Monitorando Preços", icon: <TrendingUp className="h-4 w-4" /> },
    { title: "Reputação da Conta", icon: <ShieldCheck className="h-4 w-4" /> }
  ];

  useEffect(() => {
    if (user && !authLoading) {
      navigate("/anuncios", { replace: true });
    }

    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);

    // Robot Simulation Loop
    const timer = setInterval(() => {
      setScanProgress(prev => {
        if (prev >= 100) {
          setScanStep(curr => (curr + 1) % scanItems.length);
          return 0;
        }
        return prev + 2;
      });
    }, 50);

    return () => {
      window.removeEventListener("scroll", handleScroll);
      clearInterval(timer);
    };
  }, [user, authLoading, navigate]);

  const features = [
    {
      icon: <BarChart3 className="h-6 w-6" />,
      title: "Métricas de Publicidade",
      description: "Acompanhe faturamento, visitas e conversão dos seus anúncios com dashboards detalhados e intuitivos."
    },
    {
      icon: <Calculator className="h-6 w-6" />,
      title: "Cálculo de Lucro Real",
      description: "Saiba exatamente quanto sobra de lucro em cada venda, descontando taxas do ML, impostos e custos de envio."
    },
    {
      icon: <Zap className="h-6 w-6" />,
      title: "Robô de Auditoria 24h",
      description: "Nosso assistente monitora sua conta sem parar, alertando sobre moderacoes, itens pausados ou queda de qualidade."
    },
    {
      icon: <Eye className="h-6 w-6" />,
      title: "Saúde dos Anúncios",
      description: "Identifique anúncios com ficha técnica incompleta, fotos ruins ou preços fora da competitividade automaticamente."
    },
    {
      icon: <Search className="h-6 w-6" />,
      title: "Categorização Inteligente",
      description: "O robô sugere a categoria correta para seus anúncios, evitando que você perca exposição por erro de cadastro."
    },
    {
      icon: <AlertTriangle className="h-6 w-6" />,
      title: "Alertas de Reputação",
      description: "Seja avisado instantaneamente sobre qualquer problema que possa afetar sua medalha no Mercado Livre."
    }
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] font-sans selection:bg-blue-600 selection:text-white overflow-x-hidden">

      {/* Dynamic Header */}
      <nav className={`fixed top-0 w-full z-50 transition-all duration-300 ${scrolled ? "bg-white/80 backdrop-blur-xl shadow-sm border-b py-2" : "bg-transparent py-4"
        }`}>
        <div className="container mx-auto px-4 md:px-6 flex items-center justify-between">
          <div className="flex items-center gap-1.5 md:gap-2.5 cursor-pointer shrink-0" onClick={() => navigate("/")}>
            <div className="h-8 w-8 md:h-10 md:w-10 flex items-center justify-center transition-transform hover:scale-105 bg-transparent">
              <img src="/favicon.png" alt="M" className="h-6 w-6 md:h-8 md:w-8 object-contain" />
            </div>
            <span className="text-base md:text-xl font-black tracking-tighter text-slate-900 leading-none">
              MERCADO<span className="text-blue-600">MIND</span>
            </span>
          </div>

          <div className="flex items-center gap-2 md:gap-4 ml-auto">
            {user ? (
              <Button onClick={() => navigate("/anuncios")} className="rounded-xl md:rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 md:px-7 text-xs md:text-sm h-9 md:h-11">
                Painel
              </Button>
            ) : (
              <>
                <Link to="/login" className="hidden sm:block text-xs md:text-sm font-bold text-slate-700 hover:text-blue-600 transition-colors">Entrar</Link>
                <Button onClick={() => navigate("/login")} className="rounded-xl md:rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 md:px-7 text-xs md:text-sm h-9 md:h-11 shadow-lg shadow-blue-500/20 active:scale-95 transition-all">
                  Começar Agora
                </Button>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative pt-20 pb-12 md:pt-32 md:pb-20 overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-full -z-10 bg-[radial-gradient(circle_at_50%_0%,rgba(59,130,246,0.08)_0%,transparent_50%)]" />
        <div className="absolute top-40 -left-24 w-96 h-96 bg-blue-400/10 rounded-full blur-[120px] -z-10 animate-pulse" />

        <div className="container mx-auto px-6">
          <div className="flex flex-col lg:flex-row items-center gap-10 xl:gap-16">
            <div className="flex-1 text-center lg:text-left space-y-6 md:space-y-8 max-w-3xl lg:max-w-none">
              <div className="inline-flex items-center gap-2 px-3 py-1 md:px-4 md:py-1.5 rounded-full bg-blue-50 border border-blue-100 text-blue-600 text-[9px] md:text-[11px] font-black uppercase tracking-widest animate-in fade-in slide-in-from-bottom-4">
                🚀 Gestão Inteligente
              </div>

              <h1 className="text-4xl sm:text-5xl xl:text-7xl font-black tracking-tighter text-slate-900 leading-[0.95] animate-in fade-in slide-in-from-bottom-8 duration-700">
                Domine sua conta <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-blue-400">Mercado Livre.</span>
              </h1>

              <p className="text-sm md:text-lg text-slate-500 font-medium max-w-xl mx-auto lg:mx-0 leading-relaxed animate-in fade-in slide-in-from-bottom-10 duration-1000">
                Acompanhe suas métricas, precifique com lucro real e deixe nosso robô monitorar a saúde da sua conta 24 horas por dia.
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4 pt-2 animate-in fade-in slide-in-from-bottom-12 duration-1000">
                <Button size="lg" className="rounded-xl md:rounded-2xl px-8 md:px-10 h-14 md:h-16 text-sm md:text-base font-black shadow-xl shadow-blue-500/25 transition-all hover:scale-105 active:scale-95 bg-blue-600 hover:bg-blue-700 text-white w-full sm:w-auto" onClick={() => navigate("/login")}>
                  Teste agora gratuitamente
                  <ArrowRight className="ml-2 h-4 w-4 md:h-5 md:w-5" />
                </Button>
                <div className="flex items-center gap-2 px-3 py-1 rounded-lg border border-slate-200 bg-white shadow-sm shrink-0">
                  <Lock className="h-3 w-3 text-slate-400" />
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest italic">Conta única por cadastro</span>
                </div>
              </div>
            </div>

            <div className="flex-1 w-full max-w-full lg:max-w-none relative animate-in fade-in zoom-in duration-1000 flex items-center justify-center">
              {/* Desktop Image */}
              <div className="hidden lg:block relative group w-full">
                <img
                  src="/tela-visao-geral.png"
                  alt="Dashboard Mercado Mind Desktop"
                  className="w-full h-auto object-contain group-hover:scale-[1.01] transition-transform duration-700 pointer-events-none drop-shadow-[0_32px_64px_rgba(37,99,235,0.25)]"
                />
              </div>

              {/* Mobile Image - Normalized and Increased Size */}
              <div className="lg:hidden relative group w-full max-w-[460px]">
                <img
                  src="/tela-visao-geral-mobile.png"
                  alt="Dashboard Mercado Mind Mobile"
                  className="w-full h-auto object-contain pointer-events-none drop-shadow-[0_24px_48px_rgba(37,99,235,0.25)]"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Features Grid */}
      <section className="py-12 md:py-20 bg-white relative">
        <div className="container mx-auto px-6">
          <div className="max-w-3xl mx-auto text-center space-y-3 mb-12">
            <h2 className="text-blue-600 text-xs font-black uppercase tracking-[0.3em] mb-2 text-center">Incluso no seu Painel</h2>
            <h3 className="text-3xl md:text-5xl font-black tracking-tighter text-slate-900 leading-none">
              O controle total da sua conta <br />
              <span className="text-slate-400 italic font-medium">na palma da mão.</span>
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6 text-left">
            {features.map((f, i) => (
              <div key={i} className="group p-6 md:p-8 rounded-[1.5rem] md:rounded-[2rem] bg-[#F8FAFC] border border-transparent hover:border-blue-100 hover:bg-white hover:shadow-xl hover:shadow-blue-500/5 transition-all duration-300 overflow-hidden relative">
                <div className="h-10 w-10 md:h-12 md:w-12 rounded-xl bg-white shadow-sm flex items-center justify-center mb-6 group-hover:scale-110 group-hover:bg-blue-600 transition-all duration-300 text-blue-600 group-hover:text-white">
                  {f.icon}
                </div>
                <h4 className="text-lg font-black text-slate-900 mb-2 tracking-tight">{f.title}</h4>
                <p className="text-slate-500 font-medium leading-relaxed text-sm">{f.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Product Demo Video Section */}
      <section className="py-16 md:py-24 bg-slate-50 relative overflow-hidden">
        <div className="container mx-auto px-6">
          <div className="max-w-4xl mx-auto text-center space-y-4 mb-12">
            <h2 className="text-blue-600 text-xs font-black uppercase tracking-[0.3em] mb-2">Demonstração ao Vivo</h2>
            <h3 className="text-3xl md:text-5xl font-black tracking-tighter text-slate-900 leading-none">
              Veja como o Mercado Mind <br />
              <span className="text-blue-600 italic font-medium">calcula sua lucratividade.</span>
            </h3>
            <p className="text-slate-500 font-medium text-sm md:text-lg max-w-2xl mx-auto">
              Nossa ferramenta cruza dados oficiais do Mercado Livre com seus custos reais para entregar a margem líquida de cada anúncio em tempo real.
            </p>
          </div>

          <div className="max-w-5xl mx-auto relative group">
            <div className="absolute -inset-4 bg-blue-600/5 rounded-[2.5rem] blur-2xl -z-10 group-hover:bg-blue-600/10 transition-all duration-700" />
            <div className="relative aspect-video rounded-2xl md:rounded-[2rem] overflow-hidden bg-slate-900 shadow-2xl shadow-blue-500/10 border-[6px] md:border-[12px] border-white ring-1 ring-slate-200 pointer-events-none">
              <video
                className="w-full h-full object-cover"
                autoPlay
                muted
                loop
                playsInline
              >
                <source src="https://mercadomind.com.br/anuncio-lp/anuncio-video.mp4" type="video/mp4" />
                Seu navegador não suporta vídeos em HTML5.
              </video>
            </div>
          </div>
        </div>
      </section>

      {/* Robot Auditor Section with Dynamic Loop Scan Simulation */}
      <section className="py-16 md:py-24 bg-[#0F172A] text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-blue-600/10 rounded-full blur-[100px] -mr-200 -mt-200" />
        <div className="container mx-auto px-6">
          <div className="flex flex-col lg:flex-row items-center gap-10 xl:gap-24">
            <div className="flex-1 space-y-8 order-2 lg:order-1">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[9px] font-black uppercase tracking-widest">
                Assistente de Auditoria
              </div>
              <h2 className="text-3xl md:text-5xl font-black tracking-tighter leading-none">
                Um robô cuidando da sua conta <br />
                <span className="text-blue-400 italic">enquanto você dorme.</span>
              </h2>
              <p className="text-base text-slate-400 font-medium leading-relaxed">
                Nosso robô realiza varreduras contínuas procurando por problemas que fazem você perder vendas ou exposição.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { title: "Categorização", desc: "Verifica se seu produto está na categoria certa." },
                  { title: "Saúde Integral", desc: "Analisa ficha técnica, GTIN e fotos." },
                  { title: "Monitoramento", desc: "Alerta imediato sobre moderações do ML." },
                  { title: "Reputação", desc: "Avisa sobre problemas na experiência de compra." }
                ].map((item, i) => (
                  <div key={i} className="flex gap-3">
                    <div className="h-5 w-5 rounded-full bg-blue-600/20 flex items-center justify-center shrink-0 mt-1">
                      <CheckCircle2 className="h-3 w-3 text-blue-400" />
                    </div>
                    <div>
                      <h5 className="font-bold text-white text-xs tracking-tight">{item.title}</h5>
                      <p className="text-slate-500 text-[10px] mt-0.5">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2">
                <Button className="h-12 px-8 rounded-xl bg-white text-slate-900 hover:bg-slate-100 font-black text-xs uppercase tracking-widest" onClick={() => navigate("/login")}>
                  Ativar Robô Agora
                </Button>
              </div>
            </div>

            <div className="flex-1 w-full order-1 lg:order-2">
              <div className="relative p-6 md:p-8 rounded-[2rem] md:rounded-[2.5rem] bg-white/5 border border-white/10 backdrop-blur-md overflow-hidden group min-h-[420px] flex flex-col justify-center">

                {/* Digital Grid Background */}
                <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '30px 30px' }} />

                {/* Live Scan Line */}
                <div className="absolute inset-x-0 z-30 pointer-events-none transition-all duration-75" style={{ top: `${scanProgress}%` }}>
                  <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-blue-400 to-transparent shadow-[0_0_15px_rgba(59,130,246,0.8)]" />
                </div>

                <div className="space-y-8 relative z-40">
                  <div className="flex items-center justify-between border-b border-white/10 pb-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-blue-600 rounded-2xl flex items-center justify-center shadow-[0_0_30px_rgba(37,99,235,0.5)]">
                        <Zap className="h-6 w-6 text-white animate-pulse" />
                      </div>
                      <div>
                        <p className="text-sm font-black text-white">Robô de Auditoria</p>
                        <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-0.5 flex items-center gap-2">
                          <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-ping" />
                          Escaneando sua conta...
                        </p>
                      </div>
                    </div>
                    <Badge className="bg-blue-600/20 text-blue-400 border border-blue-600/30 font-black px-3 py-1 text-[10px]">ATIVO</Badge>
                  </div>

                  <div className="space-y-4">
                    <div className="p-5 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-xl relative overflow-hidden group">
                      <div className="flex justify-between items-center mb-4">
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded-lg bg-blue-600/20 text-blue-400">
                            {scanItems[scanStep].icon}
                          </div>
                          <p className="text-sm font-bold text-white tracking-tight">{scanItems[scanStep].title}</p>
                        </div>
                        <p className="text-[11px] font-black text-blue-400 uppercase tracking-widest">{scanProgress}%</p>
                      </div>

                      {/* Main Progress Bar */}
                      <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-600 transition-all duration-75 ease-linear shadow-[0_0_10px_rgba(37,99,235,0.6)]" style={{ width: `${scanProgress}%` }} />
                      </div>

                      <div className="mt-4 flex flex-col gap-2 opacity-50">
                        <div className="flex justify-between text-[9px] font-bold uppercase tracking-widest text-slate-500">
                          <span>Análise de dados</span>
                          <span>Processando</span>
                        </div>
                        <div className="flex gap-1">
                          {[...Array(20)].map((_, i) => (
                            <div key={i} className={`h-1 flex-1 rounded-full ${i / 20 * 100 < scanProgress ? 'bg-blue-600/50' : 'bg-white/5'}`} />
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Recent History / Log Items */}
                    <div className="space-y-2 opacity-60">
                      {scanItems.map((item, i) => (
                        <div key={i} className={`flex items-center justify-between text-[10px] font-bold transition-all duration-500 px-2 ${i === scanStep ? 'text-blue-400 translate-x-1' : i < scanStep ? 'text-slate-400' : 'text-slate-700'}`}>
                          <div className="flex items-center gap-2">
                            {i < scanStep ? <CheckCircle2 className="h-3 w-3 text-green-500" /> : <div className="h-1 w-1 rounded-full bg-current" />}
                            <span>{item.title}</span>
                          </div>
                          <span>{i < scanStep ? 'OK' : i === scanStep ? 'AGUARDE' : 'PENDENTE'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final Premium CTA */}
      <section className="py-16 md:py-24 bg-white">
        <div className="container mx-auto px-6">
          <div className="relative rounded-[2rem] md:rounded-[2.5rem] bg-[#0F172A] p-10 md:p-20 overflow-hidden text-center flex flex-col items-center">
            <div className="absolute top-0 left-0 w-full h-full -z-1 bg-[radial-gradient(circle_at_50%_50%,rgba(59,130,246,0.15)_0%,transparent_70%)]" />
            <div className="absolute -top-20 -right-20 w-80 h-80 bg-blue-600/20 rounded-full blur-[100px]" />
            <div className="absolute -bottom-20 -left-20 w-80 h-80 bg-indigo-600/10 rounded-full blur-[100px]" />

            <div className="max-w-4xl space-y-6 md:space-y-8 relative z-10">
              <Badge className="bg-blue-600 text-white border-none px-4 py-1.5 rounded-full font-black uppercase text-[8px] md:text-[9px] tracking-widest shadow-xl shadow-blue-500/20">Acesso Gratuito</Badge>
              <h2 className="text-4xl md:text-6xl xl:text-7xl font-black text-white tracking-tighter leading-[0.9]">
                Domine sua operação <br />
                <span className="text-blue-400 italic font-medium">com inteligência.</span>
              </h2>
              <p className="text-base md:text-lg text-slate-400 font-medium max-w-xl mx-auto leading-relaxed">
                Pare de perder dinheiro por falta de controle. Conecte sua conta e tenha o robô auditando seu negócio agora mesmo.
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-5 pt-4">
                <Button size="lg" className="h-14 md:h-16 px-10 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-black text-base md:text-xl shadow-2xl shadow-blue-500/40 hover:scale-105 active:scale-95 transition-all w-full sm:w-auto" onClick={() => navigate("/login")}>
                  Quero testar de graça
                </Button>
                <div className="text-slate-500 font-bold text-[10px] md:text-xs uppercase tracking-widest">
                  © 2026 Mercado Mind
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default LandingPage;
