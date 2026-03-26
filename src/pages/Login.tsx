import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Eye, EyeOff, Lock, Mail, Loader2, User, Phone, ArrowLeft, TrendingUp, Calculator, ShieldCheck, Sparkles, Globe } from "lucide-react";

type AuthView = "login" | "register";

export default function Login() {
  const [view, setView] = useState<AuthView>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const checkAuth = async () => {
      const sessionStr = localStorage.getItem('mm_session');
      if (!sessionStr) return;

      try {
        const session = JSON.parse(sessionStr);
        const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
        const response = await fetch(`${apiUrl}/api/auth/me`, {
          headers: {
            'Authorization': `Bearer ${session.access_token}`
          }
        });

        if (response.ok) {
          const data = await response.json();
          const roleData = data.roleData;

          if (roleData?.role === "admin" || roleData?.role === "funcionario") {
            navigate("/anuncios");
          } else if (roleData?.role === "cliente" || roleData?.role === "cliente_saas") {
            navigate("/pricing");
          }
        }
      } catch (error) {
        console.error("Erro ao verificar sessão no backend:", error);
      }
    };
    checkAuth();
  }, [navigate]);

  const [statusText, setStatusText] = useState("Autenticando...");

  const formatPhone = (value: string) => {
    // Mantém apenas números
    const numbers = value.replace(/\D/g, "");
    
    // Aplica a máscara (11) 99999-9999
    if (numbers.length <= 11) {
      return numbers
        .replace(/^(\d{2})(\d)/, "($1) $2")
        .replace(/(\d{5})(\d)/, "$1-$2")
        .replace(/(\d{4})-(\d)(\d{4})/, "$1$2-$3"); // Ajuste para 9 dígitos
    }
    return numbers.slice(0, 11)
      .replace(/^(\d{2})(\d)/, "($1) $2")
      .replace(/(\d{5})(\d)/, "$1-$2");
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatPhone(e.target.value);
    setPhone(formatted);
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Permite apenas letras e espaços
    const value = e.target.value.replace(/[0-9]/g, "");
    setName(value);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatusText("Autenticando...");

    try {
      const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
      const response = await fetch(`${apiUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        const error: any = new Error(errorData.error || "Erro ao fazer login");
        error.status = response.status;
        throw error;
      }

      const data = await response.json();

      if (data.session) {
        setStatusText("Carregando perfil...");
        login({
          session: data.session,
          user: data.user,
          roleData: data.roleData
        });
      }

      const roleData = data.roleData;
      setStatusText("Iniciando painel...");
      await new Promise(resolve => setTimeout(resolve, 800));

      const role = roleData?.role;

      if (role === "admin") {
        navigate("/admin-dashboard", { replace: true });
      } else if (role === "funcionario") {
        navigate("/anuncios", { replace: true });
      } else if (role === "cliente" || role === "cliente_saas") {
        const ownerId = roleData?.linked_owner_id || data.user.id;
        if (!localStorage.getItem('selected_owner_id')) {
          localStorage.setItem('selected_owner_id', ownerId);
        }
        navigate("/pricing", { replace: true });
      } else {
        navigate("/anuncios", { replace: true });
      }

    } catch (error: any) {
      if (error.status === 429) {
        toast.info("Aguarde um momento. Muitas tentativas de login. Por favor, tente novamente em 1 minuto.");
      } else {
        toast.error(error.message || "Erro ao fazer login");
      }
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validação extra de e-mail (além do browser type="email")
    if (!email.includes("@") || !email.includes(".")) {
      toast.error("Por favor, insira um e-mail válido.");
      return;
    }

    setLoading(true);

    try {
      const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
      const response = await fetch(`${apiUrl}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ email, password, name, phone })
      });

      const data = await response.json();

      if (!response.ok) {
        const error: any = new Error(data.error || "Erro ao realizar cadastro");
        error.status = response.status;
        throw error;
      }

      toast.success(data.message || "Cadastro realizado com sucesso!");
      setView("login");

    } catch (error: any) {
      if (error.status === 429) {
        toast.info("Aguarde um momento. Muitas tentativas de cadastro. Por favor, tente novamente em 1 minuto.");
      } else {
        toast.error(error.message || "Erro ao realizar cadastro");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen w-full flex bg-[#F8FAFC] selection:bg-indigo-100 selection:text-indigo-900 font-sans overflow-hidden">

      {/* Container Principal */}
      <div className="flex w-full h-full overflow-hidden">

        {/* Lado Esquerdo: Marketing Visual */}
        <div className="hidden lg:flex lg:w-[40%] relative bg-[#0F172A] p-8 xl:p-10 flex-col justify-between overflow-hidden">
          <div className="absolute top-[-10%] left-[-10%] w-[80%] h-[80%] bg-blue-600/15 rounded-full blur-[100px] animate-subtle-pulse" />

          {/* Logo & Nome Circular */}
          <div className="relative z-10 flex items-center gap-3 animate-in fade-in slide-in-from-top-4 duration-700">
            <div className="w-10 h-10 bg-white shadow-xl rounded-full flex items-center justify-center border border-white/20 overflow-hidden group">
              <img src="/favicon.png" alt="Logo" className="w-full h-full object-cover rounded-full transform group-hover:scale-110 transition-transform duration-500" />
            </div>
            <span className="text-lg font-bold text-white tracking-tight">Mercado<span className="text-blue-400">Mind</span></span>
          </div>

          <div className="relative z-10 space-y-4 xl:space-y-6 animate-in fade-in slide-in-from-left-8 duration-700">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-300 text-[9px] font-black uppercase tracking-widest">
              <Sparkles className="h-2.5 w-2.5" /> Inteligência de Dados
            </div>

            <h1 className="text-3xl xl:text-5xl font-black text-white leading-[1.1] tracking-tight">
              Domine seu <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-300">Marketplace</span>.
            </h1>

            <p className="text-sm xl:text-base text-slate-400 max-w-xs leading-relaxed font-medium">
              Transforme dados em decisões lucrativas com a ferramenta definitiva para vendedores.
            </p>

            <div className="space-y-3 pt-2">
              <div className="bg-white/5 backdrop-blur-sm border border-white/5 p-4 rounded-2xl flex items-center gap-4 shadow-xl">
                <div className="h-9 w-9 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <TrendingUp className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Lucratividade Real</h4>
                  <p className="text-[10px] text-slate-500">Acompanhe margens precisas.</p>
                </div>
              </div>

              <div className="bg-white/5 backdrop-blur-sm border border-white/5 p-4 rounded-2xl flex items-center gap-4 shadow-xl">
                <div className="h-9 w-9 rounded-xl bg-blue-500/20 flex items-center justify-center text-blue-400">
                  <Calculator className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Precificação Ágil</h4>
                  <p className="text-[10px] text-slate-500">Custo e frete em um clique.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between text-slate-500 text-[9px] font-black uppercase tracking-tight">
            <p>© 2026 Mercado Mind S.A.</p>
            <div className="flex gap-3">
              <span className="flex items-center gap-1"><ShieldCheck className="h-3 w-3" /> Seguro</span>
              <span className="flex items-center gap-1"><Globe className="h-3 w-3" /> 24/7 Ativo</span>
            </div>
          </div>
        </div>

        {/* Lado Direito: Formulário */}
        <div className="flex-1 flex flex-col justify-center items-center p-6 md:p-10 xl:p-8 bg-white lg:bg-[#F8FAFC] overflow-y-auto">

          <div className="w-full max-w-[480px] bg-white p-8 md:p-10 xl:p-12 lg:rounded-[3rem] lg:shadow-[0_20px_50px_-10px_rgba(0,0,0,0.06)] border border-slate-100 animate-in zoom-in-95 duration-700 my-auto">

            <div className="mb-6 xl:mb-10 text-center lg:text-left">
              <div className="lg:hidden flex justify-center mb-6 mt-4">
                 <div className="w-14 h-14 bg-white shadow-lg rounded-full flex items-center justify-center border border-slate-100 overflow-hidden p-0.5">
                    <img src="/favicon.png" alt="Logo" className="w-full h-full object-cover rounded-full" />
                 </div>
              </div>
              <h2 className="text-2xl min-[400px]:text-3xl xl:text-4xl font-black text-slate-900 tracking-tight leading-tight whitespace-nowrap overflow-hidden text-ellipsis">
                {view === "login" ? "Bem-vindo de volta" : "Crie sua conta"}
              </h2>
              <p className="text-slate-500 font-semibold mt-2 text-base xl:text-lg">
                {view === "login" ? "Acesse seu painel agora." : "Comece a escalar hoje."}
              </p>
            </div>

            {view === "login" ? (
              <form onSubmit={handleLogin} className="space-y-4 xl:space-y-6">
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">E-mail</label>
                  <div className="relative group">
                    <Mail className="absolute left-5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 group-focus-within:text-blue-600 transition-colors" />
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seu@email.com"
                      className="pl-13 h-14 bg-slate-50/50 border-slate-200 focus:bg-white focus:ring-8 focus:ring-blue-500/5 focus:border-blue-500 rounded-2xl transition-all font-semibold text-slate-900 text-sm"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between items-center px-1">
                    <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Senha</label>
                    <button type="button" onClick={() => navigate('/forgot-password')} className="text-xs font-bold text-blue-600 hover:text-blue-700 transition-colors">Esqueci a senha</button>
                  </div>
                  <div className="relative group">
                    <Lock className="absolute left-5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 group-focus-within:text-blue-600 transition-colors" />
                    <Input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="pl-13 pr-13 h-14 bg-slate-50/50 border-slate-200 focus:bg-white focus:ring-8 focus:ring-blue-500/5 focus:border-blue-500 rounded-2xl transition-all font-semibold text-slate-900 text-sm"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-14 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-2xl shadow-slate-900/10 transition-all active:scale-[0.98] mt-2"
                >
                  {loading ? (
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{statusText}</span>
                    </div>
                  ) : "Entrar na Plataforma"}
                </Button>

                <p className="mt-8 text-center text-sm text-slate-500 font-semibold">
                  Ainda não possui acesso?{" "}
                  <button type="button" onClick={() => { setView("register"); setPassword(""); }} className="text-blue-600 font-black hover:text-blue-700 transition-colors">Criar conta gratuita</button>
                </p>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-3 xl:space-y-4">
                <Button variant="ghost" className="h-10 text-[11px] text-slate-400 font-bold gap-2 px-3 mb-2" onClick={() => setView("login")}>
                  <ArrowLeft className="h-4 w-4" /> Voltar
                </Button>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Nome Completo</label>
                    <Input
                      type="text"
                      value={name}
                      onChange={handleNameChange}
                      placeholder="Ex: Pedro Henrique"
                      className="h-13 bg-slate-50 border-slate-200 rounded-xl px-4 font-semibold text-sm focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 transition-all"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Telefone</label>
                    <Input
                      type="tel"
                      value={phone}
                      onChange={handlePhoneChange}
                      placeholder="(00) 00000-0000"
                      className="h-13 bg-slate-50 border-slate-200 rounded-xl px-4 font-semibold text-sm"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">E-mail</label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="exemplo@mercado.com"
                    className="h-13 bg-slate-50 border-slate-200 rounded-xl px-4 font-semibold text-sm"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Senha de Acesso</label>
                  <div className="relative group">
                    <Input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="pr-12 h-13 bg-slate-50 border-slate-200 rounded-xl px-4 font-semibold text-sm"
                      required
                      minLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>

                <Button type="submit" disabled={loading} className="w-full h-14 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-black text-sm uppercase tracking-widest mt-4 shadow-xl shadow-blue-500/10">
                  {loading ? <Loader2 className="h-5 w-5 animate-spin mx-auto" /> : "Finalizar Cadastro"}
                </Button>
              </form>
            )}

            {/* Social Proof - Escondido no mobile para ganhar espaço conforme solicitado */}
            <div className="hidden lg:flex mt-10 pt-8 border-t border-slate-100 items-center justify-between">
               <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.15em]">Validado por +2k vendedores</span>
               <div className="flex -space-x-2">
                  {[1,2,3,4,5].map(i => (
                    <img key={i} className="h-8 w-8 rounded-full border-2 border-white object-cover shadow-sm" src={`https://i.pravatar.cc/100?u=user${i}`} alt="Avatar" />
                  ))}
               </div>
            </div>

          </div>
        </div>

      </div>

      <style>{`
        .h-13 { height: 3.25rem; }
        .pl-13 { padding-left: 3.25rem; }
        .pr-13 { padding-right: 3.25rem; }
        @keyframes subtle-pulse {
          0%, 100% { opacity: 0.15; transform: scale(1); }
          50% { opacity: 0.25; transform: scale(1.05); }
        }
        .animate-subtle-pulse { animation: subtle-pulse 10s ease-in-out infinite; }
      `}</style>
    </div>
  );
}
