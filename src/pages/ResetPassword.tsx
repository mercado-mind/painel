import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Eye, EyeOff, Lock, Loader2, CheckCircle2 } from "lucide-react";

export default function ResetPassword() {
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [sessionReady, setSessionReady] = useState(false);
    const [done, setDone] = useState(false);
    const navigate = useNavigate();
    const hasProcessed = useRef(false);

    useEffect(() => {
        if (hasProcessed.current) return;

        const processRecoveryToken = async () => {
            hasProcessed.current = true;

            try {
                const currentUrl = new URL(window.location.href);
                const code = currentUrl.searchParams.get("code");
                const hashParams = new URLSearchParams(currentUrl.hash.substring(1));
                const accessToken = hashParams.get("access_token");
                const refreshToken = hashParams.get("refresh_token");
                const type = hashParams.get("type");

                if (code) {
                    const { error } = await supabase.auth.exchangeCodeForSession(code);
                    if (error) throw error;
                } else if (type === "recovery" && accessToken && refreshToken) {
                    const { error } = await supabase.auth.setSession({
                        access_token: accessToken,
                        refresh_token: refreshToken,
                    });
                    if (error) throw error;
                }

                const { data, error: sessionError } = await supabase.auth.getSession();
                if (sessionError || !data.session) {
                    throw sessionError || new Error("Recovery session not found");
                }

                setSessionReady(true);
                window.history.replaceState(null, "", currentUrl.pathname);
            } catch (error) {
                console.error("Erro ao processar token:", error);
                toast.error("Link de recuperação inválido ou expirado");
                window.setTimeout(() => navigate("/forgot-password"), 2500);
            }
        };

        void processRecoveryToken();
    }, [navigate]);

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (password !== confirmPassword) {
            toast.error("As senhas não coincidem");
            return;
        }
        if (password.length < 6) {
            toast.error("A senha deve ter no mínimo 6 caracteres");
            return;
        }
        setLoading(true);
        try {
            const apiUrl = import.meta.env.VITE_API_URL_HOMOLOGACAO_2 || import.meta.env.VITE_API_URL || "http://localhost:3000";
            const { data, error: sessionError } = await supabase.auth.getSession();
            const accessToken = data.session?.access_token;
            if (sessionError || !accessToken) {
                throw new Error("Sua sessão de recuperação expirou. Solicite um novo link.");
            }

            const response = await fetch(`${apiUrl}/api/auth/reset-password`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${accessToken}`
                },
                body: JSON.stringify({ password })
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.error || "Erro ao redefinir senha");
            }
            await supabase.auth.signOut();
            toast.success("Senha redefinida com sucesso!");
            setDone(true);
            setTimeout(() => navigate("/login"), 2000);
        } catch (error: any) {
            toast.error(error.message || "Erro ao redefinir senha");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-root">
            <div className="auth-orb auth-orb-1" />
            <div className="auth-orb auth-orb-2" />

            <div className="auth-card-wrapper">
                {/* Logo */}
                <div className="auth-logo-area">
                    <div className="auth-logo-circle">
                        <img src="/favicon.png" alt="Mercado Mind" className="auth-logo-img" />
                    </div>
                    <span className="auth-brand">
                        Mercado<span className="auth-brand-accent">Mind</span>
                    </span>
                </div>

                {/* Card */}
                <div className="auth-card">
                    {!sessionReady ? (
                        <div className="auth-loading-state">
                            <Loader2 className="h-10 w-10 animate-spin" style={{ color: '#60a5fa' }} />
                            <p className="auth-subtitle">Validando sua sessão segura...</p>
                        </div>
                    ) : done ? (
                        <div className="auth-success">
                            <div className="auth-success-icon">
                                <CheckCircle2 className="h-10 w-10" style={{ color: '#4ade80' }} />
                            </div>
                            <h2 className="auth-title" style={{ textAlign: 'center' }}>Senha Redefinida!</h2>
                            <p className="auth-subtitle" style={{ textAlign: 'center', marginTop: 8 }}>
                                Redirecionando para o login...
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="auth-card-header">
                                <h1 className="auth-title">Nova Senha</h1>
                                <p className="auth-subtitle">Defina uma senha forte para sua segurança.</p>
                            </div>

                            <form onSubmit={handleResetPassword} className="auth-form">
                                {/* Nova Senha */}
                                <div className="auth-field">
                                    <label htmlFor="rp-password" className="auth-label">Nova Senha</label>
                                    <div className="auth-input-wrap">
                                        <Lock className="auth-icon" />
                                        <Input
                                            id="rp-password"
                                            type={showPassword ? "text" : "password"}
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            placeholder="Mínimo 6 caracteres"
                                            className="auth-input auth-input-icon-both"
                                            required
                                            disabled={loading}
                                            minLength={6}
                                            autoFocus
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="auth-eye"
                                            disabled={loading}
                                        >
                                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>

                                {/* Confirmar Senha */}
                                <div className="auth-field">
                                    <label htmlFor="rp-confirm" className="auth-label">Confirme a Nova Senha</label>
                                    <div className="auth-input-wrap">
                                        <Lock className="auth-icon" />
                                        <Input
                                            id="rp-confirm"
                                            type={showConfirmPassword ? "text" : "password"}
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            placeholder="Repita a nova senha"
                                            className="auth-input auth-input-icon-both"
                                            required
                                            disabled={loading}
                                            minLength={6}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                            className="auth-eye"
                                            disabled={loading}
                                        >
                                            {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>

                                <Button type="submit" disabled={loading} className="auth-btn-primary">
                                    {loading ? (
                                        <span className="auth-btn-loading">
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                            Redefinindo...
                                        </span>
                                    ) : "Confirmar Nova Senha"}
                                </Button>

                                <button
                                    type="button"
                                    onClick={() => navigate("/login")}
                                    className="auth-cancel-btn"
                                    disabled={loading}
                                >
                                    Cancelar
                                </button>
                            </form>
                        </>
                    )}
                </div>

                <p className="auth-footer">© {new Date().getFullYear()} Mercado Mind. Todos os direitos reservados.</p>
            </div>

            <style>{`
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
                .auth-brand-accent { color: #60a5fa; }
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
                .auth-card-header { margin-bottom: 24px; }
                .auth-title {
                    font-size: 1.6rem;
                    font-weight: 800;
                    color: #f8fafc;
                    letter-spacing: -0.03em;
                    line-height: 1.2;
                    margin: 0 0 6px;
                }
                .auth-subtitle {
                    font-size: 0.875rem;
                    color: rgba(255,255,255,0.45);
                    font-weight: 500;
                    margin: 0;
                }
                .auth-form {
                    display: flex;
                    flex-direction: column;
                    gap: 16px;
                }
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
                .auth-input::placeholder { color: rgba(255,255,255,0.2) !important; }
                .auth-input:focus {
                    background: rgba(255,255,255,0.08) !important;
                    border-color: rgba(96,165,250,0.5) !important;
                    box-shadow: 0 0 0 3px rgba(59,130,246,0.12) !important;
                    outline: none !important;
                }
                .auth-input-icon-left { padding-left: 40px !important; }
                .auth-input-icon-both { padding-left: 40px !important; padding-right: 40px !important; }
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
                .auth-cancel-btn {
                    width: 100%;
                    padding: 12px;
                    background: none;
                    border: none;
                    color: rgba(255,255,255,0.3);
                    font-size: 0.8rem;
                    font-weight: 600;
                    cursor: pointer;
                    transition: color 0.2s;
                    text-align: center;
                }
                .auth-cancel-btn:hover { color: rgba(255,255,255,0.6); }
                .auth-cancel-btn:disabled { opacity: 0.4; cursor: not-allowed; }
                .auth-loading-state {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    gap: 16px;
                    padding: 32px 0;
                }
                .auth-success {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    text-align: center;
                    gap: 4px;
                }
                .auth-success-icon {
                    width: 72px; height: 72px;
                    background: rgba(74,222,128,0.08);
                    border: 1px solid rgba(74,222,128,0.15);
                    border-radius: 20px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin-bottom: 8px;
                    animation: success-pop 0.4s cubic-bezier(0.22,1,0.36,1);
                }
                @keyframes success-pop {
                    from { transform: scale(0.5); opacity: 0; }
                    to { transform: scale(1); opacity: 1; }
                }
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
