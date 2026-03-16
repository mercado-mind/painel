import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Eye, EyeOff, Lock, Mail, Loader2, User, Phone, ArrowLeft, TrendingUp, Calculator, BarChart3, CheckCircle2 } from "lucide-react";

type AuthView = "login" | "register";

export default function Login() {
  const [view, setView] = useState<AuthView>("login");
  const [regSuccess, setRegSuccess] = useState(false);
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
            navigate("/");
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
        navigate("/", { replace: true });
      } else if (role === "cliente" || role === "cliente_saas") {
        const ownerId = roleData?.linked_owner_id || data.user.id;
        if (!localStorage.getItem('selected_owner_id')) {
          localStorage.setItem('selected_owner_id', ownerId);
        }
        navigate("/pricing", { replace: true });
      } else {
        navigate("/", { replace: true });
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

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Remove números do nome
    const value = e.target.value.replace(/[0-9]/g, "");
    setName(value);
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Remove tudo que não for número
    let value = e.target.value.replace(/\D/g, "");
    
    // Limita a 11 dígitos
    if (value.length > 11) value = value.slice(0, 11);

    // Aplica máscara (00) 00000-0000
    if (value.length > 10) {
      value = value.replace(/^(\d{2})(\d{5})(\d{4}).*/, "($1) $2-$3");
    } else if (value.length > 5) {
      value = value.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, "($1) $2-$3");
    } else if (value.length > 2) {
      value = value.replace(/^(\d{2})(\d{0,5}).*/, "($1) $2");
    } else {
      value = value.replace(/^(\d*)/, "($1");
    }
    
    setPhone(value);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validação extra antes de enviar
    const cleanPhone = phone.replace(/\D/g, "");
    if (cleanPhone.length < 10) {
      toast.error("Por favor, insira um WhatsApp válido.");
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
        body: JSON.stringify({ email, password, name, phone: cleanPhone })
      });

      const data = await response.json();

      if (!response.ok) {
        // Se o erro for de usuário já existente, mostramos a mensagem amigável do backend
        if (data.message && response.status === 400) {
           toast.error(data.error, {
             description: data.message,
             duration: 6000
           });
           return;
        }
        const error: any = new Error(data.error || "Erro ao realizar cadastro");
        error.status = response.status;
        throw error;
      }

      // Sucesso no cadastro
      setRegSuccess(true);
      toast.success("Conta criada com sucesso!", {
        description: "Verifique seu e-mail agora mesmo.",
        duration: 8000
      });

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
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-white lg:bg-[#F8FAFC] font-sans selection:bg-blue-100 selection:text-blue-900">

      {/* Left Side: Marketing & Benefits */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-[#124675] p-16 flex-col justify-between">
        {/* Animated Background Elements */}
        <div className="absolute top-[-20%] right-[-10%] w-[70%] h-[70%] bg-blue-500/20 rounded-full blur-[140px] animate-pulse" />
        <div className="absolute bottom-[0%] left-[-10%] w-[50%] h-[50%] bg-indigo-500/10 rounded-full blur-[120px]" />

        {/* Premium Mockup Elements (CSS Only) */}
        <div className="absolute top-0 left-0 w-full h-full pointer-events-none">
          {/* Margins Mockup */}
          <div className="absolute top-[25%] right-[15%] w-48 bg-white/10 backdrop-blur-xl rounded-2xl border border-white/20 p-5 shadow-2xl animate-float group hover:bg-white/15 transition-colors duration-500">
            <div className="flex items-center justify-between mb-4">
              <div className="h-8 w-8 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                <TrendingUp className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                <span className="text-[10px] font-bold text-emerald-400">MARGEM REAL</span>
              </div>
            </div>
            <div className="space-y-2">
              <div className="h-2 w-24 bg-white/20 rounded-full" />
              <div className="h-4 w-12 bg-white/60 rounded-full font-bold text-white text-xs flex items-center justify-center">32%</div>
            </div>
          </div>

          {/* Pricing Mockup */}
          <div className="absolute bottom-[20%] right-[10%] w-56 bg-white/5 backdrop-blur-lg rounded-3xl border border-white/10 p-6 shadow-2xl animate-float-delayed">
            <div className="flex items-center gap-3 mb-4">
              <div className="h-10 w-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
                <Calculator className="h-5 w-5 text-blue-300" />
              </div>
              <div className="h-2 w-20 bg-white/20 rounded-full" />
            </div>
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <div className="h-1.5 w-12 bg-white/10 rounded-full" />
                <div className="h-1.5 w-8 bg-white/30 rounded-full" />
              </div>
              <div className="flex justify-between items-center">
                <div className="h-1.5 w-16 bg-white/10 rounded-full" />
                <div className="h-1.5 w-10 bg-white/30 rounded-full" />
              </div>
              <div className="pt-2 border-t border-white/10 flex justify-between">
                <div className="h-2 w-14 bg-blue-400/40 rounded-full" />
                <div className="h-2 w-10 bg-blue-300/80 rounded-full" />
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 w-full">
          <div className="flex items-center gap-4 mb-20 group cursor-default">
            <div className="h-12 w-12 p-1 flex items-center justify-center transition-all duration-500 group-hover:rotate-6 group-hover:scale-110">
              <img src="/favicon.png" alt="Logo" className="w-full h-full object-contain" />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight text-white uppercase leading-none">
                Mercado <span className="text-blue-400">Mind</span>
              </h1>
              <p className="text-[10px] font-bold text-blue-400/60 uppercase tracking-[0.2em] mt-1">Inteligência Estratégica</p>
            </div>
          </div>

          <div className="max-w-xl space-y-8">
            <h2 className="text-5xl xl:text-6xl font-extrabold text-white leading-[1.1] tracking-tight">
              A inteligência que seu <span className="relative inline-block">
                <span className="relative z-10 text-transparent bg-clip-text bg-gradient-to-r from-blue-300 to-indigo-200">e-commerce</span>
                <span className="absolute bottom-2 left-0 w-full h-3 bg-blue-500/20 -z-0 rounded-full blur-[2px]" />
              </span> precisa.
            </h2>
            <p className="text-xl text-blue-100/70 font-medium max-w-md leading-relaxed">
              Poupe horas de trabalho manual e tenha controle total sobre seus anúncios no Mercado Livre.
            </p>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-1 gap-6 max-w-lg">
          <div className="flex items-center gap-5 p-2 transition-all duration-300 hover:translate-x-2">
            <div className="p-3 bg-blue-500/10 rounded-xl text-blue-300 border border-white/5">
              <Calculator className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-bold text-white text-lg">Precifique sem Erros</h3>
              <p className="text-sm text-blue-200/50">Custo, frete, comissões e taxas em um só lugar.</p>
            </div>
          </div>

          <div className="flex items-center gap-5 p-2 transition-all duration-300 hover:translate-x-2">
            <div className="p-3 bg-emerald-500/10 rounded-xl text-emerald-400 border border-white/5">
              <TrendingUp className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-bold text-white text-lg">Margens em Tempo Real</h3>
              <p className="text-sm text-blue-200/50">Saiba exatamente quanto lucra em cada venda.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Side: Auth Forms */}
      <div className="flex-1 flex flex-col justify-center items-center px-6 py-12 lg:px-24 bg-white relative">
        {/* Mobile Header */}
        <div className="lg:hidden flex flex-col items-center mb-12">
          <div className="h-16 w-16 p-1 flex items-center justify-center mb-5">
            <img src="/favicon.png" alt="Logo" className="w-full h-full object-contain" />
          </div>
          <p className="text-blue-600 text-xs font-black uppercase tracking-[0.3em] mb-1">Mercado Mind</p>
          <h1 className="text-3xl font-black tracking-tight text-slate-900">
            Bem-vindo
          </h1>
        </div>

        <div className="w-full max-w-[440px]">
          {regSuccess ? (
            <div className="animate-in fade-in slide-in-from-top-4 duration-700">
              <div className="mb-10 text-center lg:text-left">
                <Button
                  variant="ghost"
                  className="w-fit -ml-2 text-slate-400 hover:text-slate-900 font-bold gap-2 hover:bg-slate-50 rounded-xl mb-6"
                  onClick={() => { setView("login"); setRegSuccess(false); }}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Voltar
                </Button>
                <div className="flex flex-col items-center lg:items-start">
                    <div className="h-20 w-20 bg-emerald-50 rounded-full flex items-center justify-center mb-6 animate-bounce shadow-inner">
                        <Mail className="h-10 w-10 text-emerald-500" />
                    </div>
                    <h2 className="text-4xl font-black text-slate-900 tracking-tight">Verifique seu E-mail</h2>
                    <p className="text-slate-600 font-medium mt-4 leading-relaxed">
                        Um e-mail de confirmação foi enviado para <span className="text-blue-600 font-bold">{email}</span>.
                    </p>
                </div>
              </div>

              <div className="bg-blue-50/50 border border-blue-100 p-8 rounded-[2rem] space-y-4">
                <div className="flex gap-4">
                    <div className="h-6 w-6 mt-1 flex-shrink-0 bg-blue-500 rounded-full flex items-center justify-center text-white text-[10px] font-bold">1</div>
                    <p className="text-slate-700 text-sm font-medium">Acesse sua caixa de entrada (ou spam)</p>
                </div>
                <div className="flex gap-4">
                    <div className="h-6 w-6 mt-1 flex-shrink-0 bg-blue-500 rounded-full flex items-center justify-center text-white text-[10px] font-bold">2</div>
                    <p className="text-slate-700 text-sm font-medium">Clique no botão <span className="font-bold">"Confirmar E-mail"</span></p>
                </div>
                <div className="flex gap-4">
                    <div className="h-6 w-6 mt-1 flex-shrink-0 bg-blue-500 rounded-full flex items-center justify-center text-white text-[10px] font-bold">3</div>
                    <p className="text-slate-700 text-sm font-medium">Você será redirecionado para o painel</p>
                </div>
              </div>

              <div className="mt-10 space-y-4 text-center">
                <Button 
                    variant="link" 
                    className="text-blue-600 font-bold block mx-auto py-1 px-4 hover:bg-blue-50 rounded-[1.25rem] transition-all"
                    onClick={() => { setView("login"); setRegSuccess(false); }}
                >
                    Ir para tela de login
                </Button>
                <p className="text-xs text-slate-400 font-medium">Não recebeu? Verifique a pasta de lixo eletrônico.</p>
              </div>
            </div>
          ) : view === "login" ? (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-700">
              <div className="mb-10 text-center lg:text-left">
                <h2 className="text-4xl font-black text-slate-900 tracking-tight">Login</h2>
                <p className="text-slate-500 font-medium mt-2">Identifique-se para continuar ao seu painel</p>
              </div>

              <form onSubmit={handleLogin} className="space-y-6">
                <div className="space-y-2">
                  <label className="text-[13px] font-bold text-slate-500 ml-1 uppercase tracking-wider">E-mail</label>
                  <div className="relative group">
                    <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors">
                      <Mail className="h-5 w-5" />
                    </div>
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Ex: seu@email.com"
                      className="pl-13 h-14 bg-slate-50 border-slate-200 focus:bg-white focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 transition-all font-medium text-slate-900 rounded-[1.25rem]"
                      required
                      disabled={loading}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between items-center px-1">
                    <label className="text-[13px] font-bold text-slate-500 uppercase tracking-wider">Senha</label>
                    <button
                      type="button"
                      onClick={() => navigate('/forgot-password')}
                      className="text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline underline-offset-4 transition-all"
                      disabled={loading}
                    >
                      Esqueceu sua senha?
                    </button>
                  </div>
                  <div className="relative group">
                    <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors">
                      <Lock className="h-5 w-5" />
                    </div>
                    <Input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="pl-13 pr-13 h-14 bg-slate-50 border-slate-200 focus:bg-white focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 transition-all font-medium text-slate-900 rounded-[1.25rem]"
                      required
                      disabled={loading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors focus:outline-none"
                      disabled={loading}
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-14 bg-[#124675] hover:bg-[#0d3458] text-white rounded-[1.25rem] font-bold text-lg shadow-2xl shadow-blue-900/10 transition-all active:scale-[0.98] mt-4 relative overflow-hidden group"
                >
                  <span className="relative z-10 flex items-center justify-center gap-3">
                    {loading ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span>{statusText}</span>
                      </>
                    ) : (
                      "Entrar no Sistema"
                    )}
                  </span>
                  <div className="absolute inset-0 bg-gradient-to-r from-blue-600/0 via-white/5 to-blue-600/0 -translate-x-full group-hover:animate-shimmer transition-transform" />
                </Button>
              </form>

              <div className="mt-12 text-center">
                <p className="text-slate-500 font-medium">
                  Ainda não tem acesso?{" "}
                  <button
                    onClick={() => { setView("register"); setPassword(""); }}
                    className="text-blue-600 font-black hover:text-blue-700 transition-colors py-1 px-2 hover:bg-blue-50 rounded-lg"
                  >
                    Criar conta gratuita
                  </button>
                </p>
              </div>
            </div>
          ) : (
            <div className="animate-in fade-in slide-in-from-top-4 duration-700">
              <div className="mb-10 flex flex-col gap-6 items-center lg:items-start text-center lg:text-left">
                <Button
                  variant="ghost"
                  className="w-fit -ml-2 text-slate-400 hover:text-slate-900 font-bold gap-2 hover:bg-slate-50 rounded-xl"
                  onClick={() => setView("login")}
                  disabled={loading}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Voltar
                </Button>
                <div>
                  <h2 className="text-4xl font-black text-slate-900 tracking-tight">Criar Conta</h2>
                  <p className="text-slate-500 font-medium mt-2">Comece a transformar seu e-commerce hoje</p>
                </div>
              </div>

              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid grid-cols-1 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-bold text-slate-500 ml-1 uppercase tracking-wider">Nome Completo</label>
                    <div className="relative group">
                      <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors">
                        <User className="h-5 w-5" />
                      </div>
                      <Input
                        type="text"
                        value={name}
                        onChange={handleNameChange}
                        placeholder="Nome Sobrenome"
                        className="pl-12 h-13 bg-slate-50 border-slate-200 focus:bg-white focus:ring-4 focus:ring-blue-100/5 rounded-2xl transition-all"
                        required
                        disabled={loading}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[13px] font-bold text-slate-500 ml-1 uppercase tracking-wider">WhatsApp</label>
                    <div className="relative group">
                      <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors">
                        <Phone className="h-5 w-5" />
                      </div>
                      <Input
                        type="tel"
                        value={phone}
                        onChange={handlePhoneChange}
                        placeholder="(00) 00000-0000"
                        className="pl-12 h-13 bg-slate-50 border-slate-200 focus:bg-white focus:ring-4 focus:ring-blue-100/5 rounded-2xl transition-all"
                        required
                        disabled={loading}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[13px] font-bold text-slate-500 ml-1 uppercase tracking-wider">E-mail</label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors">
                      <Mail className="h-5 w-5" />
                    </div>
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="exemplo@mercado.com"
                      className="pl-12 h-13 bg-slate-50 border-slate-200 focus:bg-white focus:ring-4 focus:ring-blue-100/5 rounded-2xl transition-all"
                      required
                      disabled={loading}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[13px] font-bold text-slate-500 ml-1 uppercase tracking-wider">Senha</label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors">
                      <Lock className="h-5 w-5" />
                    </div>
                    <Input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="pl-12 pr-12 h-13 bg-slate-50 border-slate-200 focus:bg-white focus:ring-4 focus:ring-blue-100/5 rounded-2xl transition-all"
                      required
                      disabled={loading}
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

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-14 bg-[#124675] hover:bg-[#0d3458] text-white rounded-[1.25rem] font-bold text-lg shadow-lg transition-all active:scale-[0.98] mt-6"
                >
                  {loading ? (
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>Processando...</span>
                    </div>
                  ) : (
                    "Finalizar Cadastro"
                  )}
                </Button>
              </form>

              <p className="mt-8 text-[11px] text-center text-slate-400 px-8 leading-relaxed font-medium">
                Ao clicar em finalizar, você declara que leu e concorda com os <button className="underline hover:text-blue-600">Termos de Uso</button>.
              </p>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes float {
          0%, 100% { transform: translate(0, 0) rotate(5deg); }
          50% { transform: translate(15px, -25px) rotate(8deg); }
        }
        @keyframes float-delayed {
          0%, 100% { transform: translate(0, 0) rotate(-6deg); }
          50% { transform: translate(-20px, 20px) rotate(-10deg); }
        }
        @keyframes shimmer {
          100% { transform: translateX(100%); }
        }
        .animate-float {
          animation: float 8s ease-in-out infinite;
        }
        .animate-float-delayed {
          animation: float-delayed 10s ease-in-out infinite;
        }
        .animate-shimmer {
          animation: shimmer 2s infinite;
        }
        .h-13 {
          height: 3.25rem;
        }
        .pl-13 {
           padding-left: 3.5rem;
        }
        .pr-13 {
           padding-right: 3.5rem;
        }
      `}</style>
    </div>
  );
}
