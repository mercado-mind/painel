import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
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
  const [statusText, setStatusText] = useState("Autenticando...");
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
          headers: { 'Authorization': `Bearer ${session.access_token}` }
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
    <div className="auth-root">
      {/* Orbs decorativos */}
      <div className="auth-orb auth-orb-1" />
      <div className="auth-orb auth-orb-2" />

      <div className="auth-card-wrapper">
        {/* Logo */}


        {/* Card */}
        <div className="auth-card">
          {view === "login" ? (
            <>
              <div className="auth-card-header">
                <h1 className="auth-title">Bem-vindo de volta</h1>
                <p className="auth-subtitle">Acesse seu painel agora.</p>
              </div>

              <form onSubmit={handleLogin} className="auth-form">
                {/* Email */}
                <div className="auth-field">
                  <label className="auth-label">E-mail</label>
                  <div className="auth-input-wrap">
                    <Mail className="auth-icon" />
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seu@email.com"
                      className="auth-input auth-input-icon-left"
                      required
                    />
                  </div>
                </div>

                {/* Senha */}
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
                      className="auth-input auth-input-icon-both"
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
                {/* Nome + Telefone */}
                <div className="auth-grid-2">
                  <div className="auth-field">
                    <label className="auth-label">Nome Completo</label>
                    <div className="auth-input-wrap">
                      <User className="auth-icon" />
                      <Input
                        type="text"
                        value={name}
                        onChange={handleNameChange}
                        placeholder="Pedro Henrique"
                        className="auth-input auth-input-icon-left"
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
                        className="auth-input auth-input-icon-left"
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* Email */}
                <div className="auth-field">
                  <label className="auth-label">E-mail</label>
                  <div className="auth-input-wrap">
                    <Mail className="auth-icon" />
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="exemplo@mercado.com"
                      className="auth-input auth-input-icon-left"
                      required
                    />
                  </div>
                </div>

                {/* Senha */}
                <div className="auth-field">
                  <label className="auth-label">Senha de Acesso</label>
                  <div className="auth-input-wrap">
                    <Lock className="auth-icon" />
                    <Input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="auth-input auth-input-icon-both"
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

        {/* Social proof */}
        <div className="auth-social-proof">

          <span className="auth-social-text">+2 mil anúncios ja cadastrados</span>
        </div>

        <p className="auth-footer">© {new Date().getFullYear()} Mercado Mind. Todos os direitos reservados.</p>
      </div>

      <style>{`
        /* ── ROOT ── */
        .auth-root {
          min-height: 100vh;
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          background-color: #0F182C;
          position: relative;
          overflow: hidden;
          font-family: 'Inter', system-ui, sans-serif;
          padding: 24px 16px;
          box-sizing: border-box;
        }

        /* ── ORBS ── */
        .auth-orb {
          position: absolute;
          border-radius: 50%;
          filter: blur(100px);
          pointer-events: none;
          animation: orb-pulse 12s ease-in-out infinite;
        }
        .auth-orb-1 {
          width: 500px; height: 500px;
          background: radial-gradient(circle, rgba(59,130,246,0.18) 0%, transparent 70%);
          top: -15%; left: -10%;
        }
        .auth-orb-2 {
          width: 400px; height: 400px;
          background: radial-gradient(circle, rgba(99,102,241,0.12) 0%, transparent 70%);
          bottom: -10%; right: -10%;
          animation-delay: -6s;
        }
        @keyframes orb-pulse {
          0%, 100% { opacity: 0.8; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.08); }
        }

        /* ── WRAPPER ── */
        .auth-card-wrapper {
          position: relative;
          z-index: 10;
          width: 100%;
          max-width: 440px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 20px;
          animation: card-in 0.5s cubic-bezier(0.22,1,0.36,1) both;
        }
        @keyframes card-in {
          from { opacity: 0; transform: translateY(20px) scale(0.97); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }

        /* ── LOGO ── */
        .auth-logo-area {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
        }
        .auth-logo-circle {
          width: 56px; height: 56px;
          background: rgba(255,255,255,0.08);
          backdrop-filter: blur(10px);
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 16px;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 8px 32px rgba(0,0,0,0.4);
          overflow: hidden;
          padding: 4px;
        }
        .auth-logo-img {
          width: 100%; height: 100%;
          object-fit: contain;
          border-radius: 10px;
        }
        .auth-brand {
          font-size: 1.25rem;
          font-weight: 800;
          color: #ffffff;
          letter-spacing: -0.02em;
        }
        .auth-brand-accent {
          color: #60a5fa;
        }

        /* ── CARD ── */
        .auth-card {
          width: 100%;
          background: rgba(255,255,255,0.04);
          backdrop-filter: blur(20px);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 24px;
          padding: 32px 28px;
          box-shadow: 0 24px 64px rgba(0,0,0,0.5);
        }
        @media (max-width: 400px) {
          .auth-card { padding: 24px 20px; border-radius: 20px; }
        }

        /* ── HEADER ── */
        .auth-card-header {
          margin-bottom: 24px;
        }
        .auth-title {
          font-size: 1.6rem;
          font-weight: 800;
          color: #f8fafc;
          letter-spacing: -0.03em;
          line-height: 1.2;
          margin: 0 0 6px;
        }
        @media (max-width: 360px) {
          .auth-title { font-size: 1.35rem; }
        }
        .auth-subtitle {
          font-size: 0.875rem;
          color: rgba(255,255,255,0.45);
          font-weight: 500;
          margin: 0;
        }
        .auth-back-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 0.75rem;
          color: rgba(255,255,255,0.4);
          font-weight: 600;
          background: none;
          border: none;
          cursor: pointer;
          padding: 0;
          margin-bottom: 14px;
          transition: color 0.2s;
        }
        .auth-back-btn:hover { color: rgba(255,255,255,0.75); }

        /* ── FORM ── */
        .auth-form {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .auth-grid-2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
        }
        @media (max-width: 380px) {
          .auth-grid-2 { grid-template-columns: 1fr; }
        }

        /* ── FIELD ── */
        .auth-field {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .auth-label {
          font-size: 0.65rem;
          font-weight: 700;
          color: rgba(255,255,255,0.35);
          text-transform: uppercase;
          letter-spacing: 0.1em;
        }
        .auth-label-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        /* ── INPUT WRAP ── */
        .auth-input-wrap {
          position: relative;
          display: flex;
          align-items: center;
        }
        .auth-icon {
          position: absolute;
          left: 14px;
          width: 16px; height: 16px;
          color: rgba(255,255,255,0.25);
          pointer-events: none;
          z-index: 1;
          flex-shrink: 0;
        }
        .auth-eye {
          position: absolute;
          right: 14px;
          background: none;
          border: none;
          cursor: pointer;
          color: rgba(255,255,255,0.3);
          padding: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: color 0.2s;
        }
        .auth-eye:hover { color: rgba(255,255,255,0.65); }

        /* ── INPUT ── */
        .auth-input {
          width: 100%;
          height: 48px !important;
          background: rgba(255,255,255,0.05) !important;
          border: 1px solid rgba(255,255,255,0.08) !important;
          border-radius: 12px !important;
          color: #f8fafc !important;
          font-size: 0.875rem !important;
          font-weight: 500 !important;
          transition: border-color 0.2s, background 0.2s, box-shadow 0.2s !important;
          box-shadow: none !important;
        }
        .auth-input::placeholder {
          color: rgba(255,255,255,0.2) !important;
        }
        .auth-input:focus {
          background: rgba(255,255,255,0.08) !important;
          border-color: rgba(96,165,250,0.5) !important;
          box-shadow: 0 0 0 3px rgba(59,130,246,0.12) !important;
          outline: none !important;
        }
        .auth-input-icon-left { padding-left: 40px !important; }
        .auth-input-icon-both { padding-left: 40px !important; padding-right: 40px !important; }

        /* ── BUTTONS ── */
        .auth-btn-primary {
          width: 100%;
          height: 50px !important;
          border-radius: 12px !important;
          font-size: 0.8rem !important;
          font-weight: 700 !important;
          letter-spacing: 0.08em !important;
          text-transform: uppercase !important;
          background: linear-gradient(135deg, #1e3a5f 0%, #1e40af 50%, #2563eb 100%) !important;
          border: 1px solid rgba(96,165,250,0.2) !important;
          color: #fff !important;
          box-shadow: 0 4px 20px rgba(37,99,235,0.35) !important;
          transition: all 0.2s !important;
          cursor: pointer;
          margin-top: 4px;
        }
        .auth-btn-primary:hover:not(:disabled) {
          background: linear-gradient(135deg, #1e40af 0%, #2563eb 50%, #3b82f6 100%) !important;
          box-shadow: 0 6px 28px rgba(37,99,235,0.5) !important;
          transform: translateY(-1px);
        }
        .auth-btn-primary:active:not(:disabled) { transform: scale(0.98) !important; }
        .auth-btn-primary:disabled { opacity: 0.6 !important; cursor: not-allowed !important; }
        .auth-btn-loading {
          display: flex; align-items: center; gap: 8px; justify-content: center;
        }

        /* ── LINKS ── */
        .auth-link {
          font-size: 0.75rem;
          color: #60a5fa;
          font-weight: 600;
          background: none;
          border: none;
          cursor: pointer;
          padding: 0;
          transition: color 0.2s;
          text-decoration: none;
        }
        .auth-link:hover { color: #93c5fd; }
        .auth-link-bold { font-weight: 700; }

        .auth-switch-text {
          font-size: 0.8rem;
          color: rgba(255,255,255,0.4);
          text-align: center;
          margin: 0;
          font-weight: 500;
        }

        /* ── SOCIAL PROOF ── */
        .auth-social-proof {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .auth-avatars {
          display: flex;
        }
        .auth-avatar {
          width: 28px; height: 28px;
          border-radius: 50%;
          border: 2px solid #0F182C;
          object-fit: cover;
          margin-left: -8px;
        }
        .auth-avatar:first-child { margin-left: 0; }
        .auth-social-text {
          font-size: 0.7rem;
          color: rgba(255,255,255,0.3);
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.08em;
        }

        /* ── FOOTER ── */
        .auth-footer {
          font-size: 0.65rem;
          color: rgba(255,255,255,0.2);
          text-align: center;
          margin: 0;
        }
      `}</style>
    </div>
  );
}
