import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Eye, EyeOff, Lock, Mail, Loader2, User, Phone, ArrowLeft } from "lucide-react";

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
        // Use o login do context para atualizar o estado global IMEDIATAMENTE
        login({
          session: data.session,
          user: data.user,
          roleData: data.roleData
        });
      }

      const roleData = data.roleData;

      setStatusText("Iniciando painel...");
      // Delay pequeno para garantir que o AuthProvider pegue o localStorage antes da navegação
      await new Promise(resolve => setTimeout(resolve, 800));

      const role = roleData?.role;

      if (role === "admin") {
        navigate("/admin-dashboard", { replace: true });
      } else if (role === "funcionario") {
        navigate("/", { replace: true });
      } else if (role === "cliente" || role === "cliente_saas") {
        // Se for cliente, tenta já salvar o ID dele como selecionado se ele não tiver nada selecionado
        const ownerId = roleData?.linked_owner_id || data.user.id;
        if (!localStorage.getItem('selected_owner_id')) {
          localStorage.setItem('selected_owner_id', ownerId);
        }
        navigate("/pricing", { replace: true });
      } else {
        console.warn("Usuário logado sem role definida ou desconhecida:", role);
        navigate("/", { replace: true });
      }

    } catch (error: any) {
      console.error("Erro no login:", error);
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
    <div className="min-h-screen w-full flex items-center justify-center bg-[#F8FAFC] relative overflow-hidden font-sans text-slate-900">
      {/* Background decoration */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-500/5 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-indigo-500/5 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute top-[20%] right-[10%] w-[20%] h-[20%] bg-purple-500/5 rounded-full blur-[100px] pointer-events-none" />

      <div className="w-full max-w-[420px] px-6 relative z-10 py-8">
        <div className="flex flex-col items-center mb-6">
          <div className="h-14 w-14 p-3 bg-white rounded-2xl shadow-xl shadow-blue-500/10 mb-4 flex items-center justify-center border border-white/50">
            <img src="/favicon.png" alt="Mercado Mind Logo" className="w-full h-full object-contain" />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-[#124675]">
            Mercado <span className="text-blue-500">Mind</span>
          </h1>
        </div>

        <div className="bg-white/80 backdrop-blur-xl border border-white p-6 rounded-[1.5rem] shadow-2xl shadow-blue-900/5 overflow-hidden transition-all duration-500 min-h-[440px]">
          {view === "login" ? (
            <div key="login" className="animate-in fade-in slide-in-from-left duration-500 h-full flex flex-col">
              <div className="mb-6">
                <h2 className="text-lg font-bold text-slate-900">Bem-vindo</h2>
                <p className="text-sm text-slate-500">Insira suas credenciais para acessar</p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4 flex-1">
                <div className="space-y-1.5">
                  <label htmlFor="email" className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">E-mail</label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors">
                      <Mail className="h-5 w-5" />
                    </div>
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="exemplo@mercado.com"
                      className="pl-12 h-11 bg-slate-50/50 border-slate-200 rounded-xl focus:ring-blue-500 focus:border-blue-500 transition-all text-slate-900 placeholder:text-slate-400"
                      required
                      disabled={loading}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="password" className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">Senha</label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors">
                      <Lock className="h-5 w-5" />
                    </div>
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="pl-12 pr-12 h-11 bg-slate-50/50 border-slate-200 rounded-xl focus:ring-blue-500 focus:border-blue-500 transition-all text-slate-900 placeholder:text-slate-400"
                      required
                      disabled={loading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors focus:outline-none"
                      disabled={loading}
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>

                <div className="flex justify-between items-center pt-1">
                  <button
                    type="button"
                    onClick={() => navigate('/forgot-password')}
                    className="text-xs font-bold text-slate-400 hover:text-blue-600 transition-colors"
                    disabled={loading}
                  >
                    Esqueceu sua senha?
                  </button>

                  <button
                    type="button"
                    onClick={() => { setView("register"); setPassword(""); }}
                    className="text-xs font-bold text-blue-600 hover:text-blue-700 transition-colors"
                    disabled={loading}
                  >
                    Criar uma conta
                  </button>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#124675] hover:bg-[#0d3458] text-white rounded-xl font-bold text-sm shadow-lg shadow-blue-900/20 transition-all active:scale-[0.98] mt-4"
                >
                  {loading ? (
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>{statusText}</span>
                    </div>
                  ) : (
                    "Acessar Painel"
                  )}
                </Button>
              </form>
            </div>
          ) : (
            <div key="register" className="animate-in fade-in slide-in-from-right duration-500 h-full flex flex-col">
              <div className="mb-6 flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full"
                  onClick={() => setView("login")}
                  disabled={loading}
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Criar conta</h2>
                  <p className="text-sm text-slate-500">Inicie seu teste gratuito</p>
                </div>
              </div>

              <form onSubmit={handleRegister} className="space-y-3 flex-1">
                <div className="space-y-1.5">
                  <label htmlFor="reg-name" className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">Nome Completo</label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors">
                      <User className="h-5 w-5" />
                    </div>
                    <Input
                      id="reg-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Seu nome"
                      className="pl-12 h-11 bg-slate-50/50 border-slate-200 rounded-xl focus:ring-blue-500 focus:border-blue-500 transition-all text-slate-900 placeholder:text-slate-400"
                      required
                      disabled={loading}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-phone" className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">Telefone / WhatsApp</label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors">
                      <Phone className="h-5 w-5" />
                    </div>
                    <Input
                      id="reg-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(00) 0 0000-0000"
                      className="pl-12 h-11 bg-slate-50/50 border-slate-200 rounded-xl focus:ring-blue-500 focus:border-blue-500 transition-all text-slate-900 placeholder:text-slate-400"
                      required
                      disabled={loading}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-email" className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">E-mail</label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors">
                      <Mail className="h-5 w-5" />
                    </div>
                    <Input
                      id="reg-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="exemplo@mercado.com"
                      className="pl-12 h-11 bg-slate-50/50 border-slate-200 rounded-xl focus:ring-blue-500 focus:border-blue-500 transition-all text-slate-900 placeholder:text-slate-400"
                      required
                      disabled={loading}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-password" className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">Senha</label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors">
                      <Lock className="h-5 w-5" />
                    </div>
                    <Input
                      id="reg-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="pl-12 pr-12 h-11 bg-slate-50/50 border-slate-200 rounded-xl focus:ring-blue-500 focus:border-blue-500 transition-all text-slate-900 placeholder:text-slate-400"
                      required
                      disabled={loading}
                      minLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors focus:outline-none"
                      disabled={loading}
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#124675] hover:bg-[#0d3458] text-white rounded-xl font-bold text-sm shadow-lg shadow-blue-900/20 transition-all active:scale-[0.98] mt-4"
                >
                  {loading ? (
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>Criando conta...</span>
                    </div>
                  ) : (
                    "Cadastrar Agora"
                  )}
                </Button>

                <div className="text-center pt-2">
                  <p className="text-xs text-slate-500">
                    Já tem conta?{" "}
                    <button type="button" onClick={() => setView("login")} className="font-bold text-blue-600 hover:text-blue-700 transition-colors">Fazer login</button>
                  </p>
                </div>
              </form>
            </div>
          )}
        </div>

        <div className="mt-8 text-center text-slate-400 text-[10px] font-medium">
          &copy; {new Date().getFullYear()} Mercado Mind. Todos os direitos reservados.
        </div>
      </div>
    </div>
  );
}
