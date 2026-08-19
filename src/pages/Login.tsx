import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, isCliente } from "@/hooks/useAuth";
import { OnboardingQualificationModal } from "@/components/OnboardingQualificationModal";
import { apiRequest } from "@/lib/api";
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
  const [gifLoaded, setGifLoaded] = useState(false);
  const [statusText, setStatusText] = useState("Autenticando...");
  const [isMobile, setIsMobile] = useState(window.innerWidth < 1024);
  const [registeredListings, setRegisteredListings] = useState<number | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [pendingDestination, setPendingDestination] = useState("/pricing");
  const [deferOnboardingSave, setDeferOnboardingSave] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const loadPublicStats = async () => {
      try {
        const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
        const response = await fetch(`${apiUrl}/api/auth/public-stats`);
        if (response.ok) {
          const data = await response.json();
          if (typeof data.totalListings === "number") setRegisteredListings(data.totalListings);
        }
      } catch (error) {
        console.error("Erro ao carregar estatisticas publicas:", error);
      }
    };
    loadPublicStats();

    const checkAuth = async () => {
      const sessionStr = localStorage.getItem('mm_session');
      if (!sessionStr) return;
      try {
        const session = JSON.parse(sessionStr);
        const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
        const response = await fetch(`${apiUrl}/api/auth/me`, {
          headers: { 'Authorization': `Bearer ${session.access_token}` }
        });
        if (response.ok) {
          const data = await response.json();
          const roleData = data.roleData;
          if (isCliente(roleData?.role) && roleData?.onboarding_completed === false) {
            setPendingDestination("/pricing");
            setOnboardingOpen(true);
          } else if (roleData?.role === "admin" || roleData?.role === "funcionario") {
            navigate("/anuncios");
          } else if (isCliente(roleData?.role)) {
            navigate("/pricing");
          }
        }
      } catch (error) {
        console.error("Erro ao verificar sessão no backend:", error);
      }
    };
    checkAuth();

    const handleResize = () => {
      setIsMobile(window.innerWidth < 1024);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [navigate]);

  const formatPhone = (value: string) => {
    const numbers = value.replace(/\D/g, "");
    if (numbers.length <= 11) {
      return numbers
        .replace(/^(\d{2})(\d)/, "($1) $2")
        .replace(/(\d{5})(\d)/, "$1-$2")
        .replace(/(\d{4})-(\d)(\d{4})/, "$1$2-$3");
    }
    return numbers.slice(0, 11)
      .replace(/^(\d{2})(\d)/, "($1) $2")
      .replace(/(\d{5})(\d)/, "$1-$2");
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhone(formatPhone(e.target.value));
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setName(e.target.value.replace(/[0-9]/g, ""));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatusText("Autenticando...");
    try {
      const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
      const response = await fetch(`${apiUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
        login({ session: data.session, user: data.user, roleData: data.roleData });
      }
      const roleData = data.roleData;
      setStatusText("Iniciando painel...");
      const role = roleData?.role;
      const destination = role === "admin" ? "/admin-dashboard" : role === "funcionario" ? "/anuncios" : "/pricing";
      const pendingAnswers = localStorage.getItem("pending_onboarding_answers");
      if (pendingAnswers && isCliente(role)) {
        await apiRequest("/api/auth/onboarding", { method: "PUT", body: JSON.stringify({ answers: JSON.parse(pendingAnswers) }) });
        localStorage.removeItem("pending_onboarding_answers");
        roleData.onboarding_completed = true;
      }
      if (isCliente(role) && roleData?.onboarding_completed === false) {
        setPendingDestination(destination);
        setOnboardingOpen(true);
        setLoading(false);
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 800));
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
    if (!email.includes("@") || !email.includes(".")) {
      toast.error("Por favor, insira um e-mail válido.");
      return;
    }
    setLoading(true);
    try {
      const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
      const response = await fetch(`${apiUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, name, phone })
      });
      const data = await response.json();
      if (!response.ok) {
        const error: any = new Error(data.error || "Erro ao realizar cadastro");
        error.status = response.status;
        throw error;
      }
      toast.success(data.message || "Cadastro realizado com sucesso!");
      if (data.session && data.user) {
        login({ session: data.session, user: data.user, roleData: data.roleData });
        setPendingDestination("/pricing");
        setOnboardingOpen(true);
      } else {
        setDeferOnboardingSave(true);
        setPendingDestination("/login");
        setOnboardingOpen(true);
      }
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
    <>
      <OnboardingQualificationModal
        open={onboardingOpen}
        onSaveAnswers={deferOnboardingSave ? async (answers) => {
          localStorage.setItem("pending_onboarding_answers", JSON.stringify(answers));
        } : undefined}
        onCompleted={() => {
          setOnboardingOpen(false);
          setDeferOnboardingSave(false);
          if (pendingDestination === "/login") {
            setView("login");
            toast.info("Confirme seu e-mail e faca login para liberar o painel.");
          } else {
            navigate(pendingDestination, { replace: true });
          }
        }}
      />
    <div className="auth-root">
      {/* Full Page Loader Section */}
      {!gifLoaded && (
        <div className="fixed inset-0 z-[100] bg-[#0E2C49] flex flex-col items-center justify-center space-y-6 animate-pulse">
          <img src="/favicon.png" alt="Mercado Mind" className="w-16 h-16 rounded-3xl glow-effect" />
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="w-8 h-8 text-white animate-spin" />
            <span className="text-white/40 text-[10px] font-black uppercase tracking-[4px]">Carregando...</span>
          </div>
          <style>{`
             .glow-effect { filter: drop-shadow(0 0 20px rgba(255,255,255,0.2)); }
           `}</style>
        </div>
      )}

      {/* Main Content with Fade In */}
      <div className={`flex flex-col lg:flex-row w-full h-full transition-all duration-1000 ${gifLoaded ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
        <div className="auth-video-container">
          {isMobile ? (
            <video
              autoPlay
              muted
              loop
              playsInline
              onCanPlayThrough={() => setGifLoaded(true)}
              className="auth-gif w-full h-full object-contain object-bottom"
            >
              <source src="https://mercadomind.com.br/tela-de-login/tela-login-mob.mp4" type="video/mp4" />
            </video>
          ) : (
            <video
              autoPlay
              muted
              loop
              playsInline
              onCanPlayThrough={() => setGifLoaded(true)}
              className="auth-gif w-full h-full object-cover"
            >
              <source src="https://mercadomind.com.br/tela-de-login/tela-login.mp4" type="video/mp4" />
            </video>
          )}
        </div>

        {/* Lado Direito: Formulário */}
        <div className="auth-form-side">
          {/* Lado Direito: Limpo e Branco conforme solicitado */}
          <div className="auth-card-wrapper">

            <div className="auth-card">
              {view === "login" ? (
                <>
                  <div className="auth-card-header">
                    <h1 className="auth-title">Bem-vindo de volta</h1>
                    <p className="auth-subtitle">Acesse seu painel agora.</p>
                  </div>

                  <form onSubmit={handleLogin} className="auth-form">
                    <div className="auth-field">
                      <label className="auth-label">E-mail</label>
                      <div className="auth-input-wrap">
                        <Mail className="auth-icon" />
                        <Input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="seu@email.com"
                          className="auth-input"
                          required
                        />
                      </div>
                    </div>

                    <div className="auth-field">
                      <div className="auth-label-row">
                        <label className="auth-label">Senha</label>
                        <button
                          type="button"
                          onClick={() => navigate('/forgot-password')}
                          className="auth-link"
                        >
                          Esqueci a senha
                        </button>
                      </div>
                      <div className="auth-input-wrap">
                        <Lock className="auth-icon" />
                        <Input
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="auth-input"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="auth-eye"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <Button type="submit" disabled={loading} className="auth-btn-primary">
                      {loading ? (
                        <span className="auth-btn-loading">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          {statusText}
                        </span>
                      ) : "Entrar na Plataforma"}
                    </Button>

                    <p className="auth-switch-text">
                      Ainda não possui acesso?{" "}
                      <button
                        type="button"
                        onClick={() => { setView("register"); setPassword(""); }}
                        className="auth-link auth-link-bold"
                      >
                        Criar conta gratuita
                      </button>
                    </p>
                  </form>
                </>
              ) : (
                <>
                  <div className="auth-card-header">
                    <button
                      type="button"
                      onClick={() => setView("login")}
                      className="auth-back-btn"
                    >
                      <ArrowLeft className="h-4 w-4" /> Voltar
                    </button>
                    <h1 className="auth-title">Crie sua conta</h1>
                    <p className="auth-subtitle">Comece a escalar hoje.</p>
                  </div>

                  <form onSubmit={handleRegister} className="auth-form">
                    <div className="auth-grid-2">
                      <div className="auth-field">
                        <label className="auth-label">Nome Completo</label>
                        <div className="auth-input-wrap">
                          <User className="auth-icon" />
                          <Input
                            type="text"
                            value={name}
                            onChange={handleNameChange}
                            placeholder="John Doe"
                            className="auth-input"
                            required
                          />
                        </div>
                      </div>
                      <div className="auth-field">
                        <label className="auth-label">Telefone</label>
                        <div className="auth-input-wrap">
                          <Phone className="auth-icon" />
                          <Input
                            type="tel"
                            value={phone}
                            onChange={handlePhoneChange}
                            placeholder="(00) 00000-0000"
                            className="auth-input"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    <div className="auth-field">
                      <label className="auth-label">E-mail</label>
                      <div className="auth-input-wrap">
                        <Mail className="auth-icon" />
                        <Input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="exemplo@gmail.com"
                          className="auth-input"
                          required
                        />
                      </div>
                    </div>

                    <div className="auth-field">
                      <label className="auth-label">Senha de Acesso</label>
                      <div className="auth-input-wrap">
                        <Lock className="auth-icon" />
                        <Input
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Mínimo 6 caracteres"
                          className="auth-input"
                          required
                          minLength={6}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="auth-eye"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <Button type="submit" disabled={loading} className="auth-btn-primary auth-btn-blue">
                      {loading ? (
                        <span className="auth-btn-loading">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Criando conta...
                        </span>
                      ) : "Finalizar Cadastro"}
                    </Button>
                  </form>
                </>
              )}
            </div>

            <div className="auth-social-proof">
              <span className="auth-social-text">+{registeredListings !== null ? registeredListings.toLocaleString("pt-BR") : "2 mil"} anúncios já cadastrados</span>
            </div>
          </div>
        </div>
      </div>


      <style>{`
        /* ── ROOT ── */
        .auth-root {
          min-height: 100vh;
          width: 100%;
          height: 100vh;
          display: flex;
          background-color: #FFFFFF;
          position: relative;
          overflow: hidden;
          font-family: 'Manrope', system-ui, sans-serif;
          box-sizing: border-box;
        }

        /* ── LEFT/TOP SIDE (GIF + BLUE BG) ── */
        .auth-video-container {
          flex: 1.2;
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          background-color: #0E2C49;
          border-top-right-radius: 60px;
          border-bottom-right-radius: 60px;
          z-index: 11;
          box-shadow: 15px 0 40px rgba(0,0,0,0.1);
        }

        .auth-picture, .auth-gif {
          width: 100%;
          height: 100%;
          display: block;
        }
        
        .auth-gif {
          object-fit: cover;
          z-index: 1;
        }


        /* ── RIGHT/BOTTOM SIDE (FORM + WHITE BG) ── */
        .auth-form-side {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          padding: 40px;
          z-index: 10;
          background: #FFFFFF;
        }

        /* ── MOBILE ADAPTATION ── */
        @media (max-width: 1024px) {
          .auth-root {
            flex-direction: column;
            overflow-y: auto;
            height: auto;
            min-height: 100vh;
            background-color: #0E2C49;
          }

          .auth-video-container {
            flex: none;
            width: 100%;
            height: 95vw; /* Escala proporcionalmente com a largura da tela */
            background: transparent;
            border-radius: 0;
            box-shadow: none;
            z-index: 1;
            overflow: hidden;
          }

          .auth-picture {
            display: block;
            width: 100%;
            height: 100%;
            line-height: 0;
          }

          .auth-gif {
            width: 100%;
            height: 100%;
            object-fit: contain;
            object-position: bottom; /* Personagens sempre grudados na base */
            display: block;
            vertical-align: bottom;
          }

          .auth-form-side {
            flex: 1;
            width: 100%;
            padding: 40px 24px 60px;
            border-top-left-radius: 40px;
            border-top-right-radius: 40px;
            background: #FFFFFF;
            margin-top: -35vw; /* Proporcional: escala junto com o container do GIF */
            position: relative;
            z-index: 2;
            min-height: 70vh;
            box-sizing: border-box;
          }
        }

        /* ── WRAPPER ── */
        .auth-card-wrapper {
          position: relative;
          width: 100%;
          max-width: 440px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 32px;
          animation: card-in 0.6s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        @keyframes card-in {
          from { opacity: 0; transform: translateX(20px); }
          to { opacity: 1; transform: translateX(0); }
        }

        /* ── CARD ── */
        .auth-card {
          width: 100%;
          background: transparent;
        }

        .auth-logo-circle {
          width: 64px; height: 64px;
          background: #f3f4f6;
          border: 1px solid #e5e7eb;
          border-radius: 18px;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          padding: 10px;
        }
        .auth-logo-img { width: 100%; height: 100%; object-fit: contain; }

        .auth-card-header { margin-bottom: 36px; }
        .auth-title { font-size: 2rem; font-weight: 800; color: #111827; letter-spacing: -0.04em; margin: 0 0 10px; }
        .auth-subtitle { font-size: 1rem; color: #6B7280; font-weight: 500; }

        .auth-form { display: flex; flex-direction: column; gap: 24px; }
        .auth-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .auth-field { display: flex; flex-direction: column; gap: 8px; }
        .auth-label { font-size: 0.75rem; font-weight: 700; color: #374151; text-transform: uppercase; letter-spacing: 0.05em; }
        .auth-label-row { display: flex; justify-content: space-between; align-items: center; }

        .auth-input-wrap { position: relative; display: flex; align-items: center; }
        .auth-icon { position: absolute; left: 16px; width: 18px; height: 18px; color: #9CA3AF; pointer-events: none; }
        .auth-eye { position: absolute; right: 16px; background: none; border: none; cursor: pointer; color: #9CA3AF; padding: 0; }
        
        .auth-input {
          width: 100%; height: 56px !important;
          background: #F9FAFB !important;
          border: 1px solid #E5E7EB !important;
          border-radius: 14px !important;
          color: #111827 !important; font-size: 1rem !important;
          padding-left: 48px !important; transition: all 0.3s !important;
        }
        .auth-input:focus {
          background: #FFFFFF !important;
          border-color: #0c3154 !important;
          box-shadow: 0 0 0 4px rgba(12, 49, 84, 0.1) !important;
        }
        .auth-input::placeholder { color: #9CA3AF !important; }

        .auth-btn-primary {
          width: 100%; height: 56px !important;
          border-radius: 14px !important;
          font-size: 0.9rem !important; font-weight: 700 !important;
          letter-spacing: 0.02em !important;
          background: #0c3154 !important;
          border: none !important; color: #fff !important;
          box-shadow: 0 10px 20px rgba(12, 49, 84, 0.2) !important;
          transition: all 0.3s !important; cursor: pointer; margin-top: 12px;
        }
        .auth-btn-primary:hover:not(:disabled) {
          transform: translateY(-2px);
          box-shadow: 0 15px 30px rgba(12, 49, 84, 0.3) !important;
          filter: brightness(1.1);
        }

        .auth-btn-blue {
          background: #0c3154 !important;
          box-shadow: 0 10px 20px rgba(12, 49, 84, 0.2) !important;
        }
        .auth-btn-blue:hover:not(:disabled) {
           background: #111827 !important;
           filter: brightness(1.2);
        }

        .auth-link { font-size: 0.85rem; color: #0c3154; font-weight: 600; background: none; border: none; cursor: pointer; }
        .auth-switch-text { font-size: 0.95rem; color: #4B5563; text-align: center; }
        .auth-link-bold { font-weight: 700; }

        .auth-social-proof { color: #9CA3AF; font-weight: 600; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.1em; }
        .auth-back-btn { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; color: #6B7280; border: none; background: none; cursor: pointer; margin-bottom: 24px; transition: color 0.2s; }
        .auth-back-btn:hover { color: #0c3154; }
      `}</style>
    </div>
    </>
  );
}
