import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ArrowLeft, Mail, Loader2, CheckCircle2 } from "lucide-react";

export default function ForgotPassword() {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [emailSent, setEmailSent] = useState(false);
    const navigate = useNavigate();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email) {
            toast.error("Por favor, digite seu email");
            return;
        }
        setLoading(true);
        try {
            const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
            const response = await fetch(`${apiUrl}/api/auth/forgot-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email })
            });
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || "Erro ao solicitar reset de senha");
            }
            setEmailSent(true);
            toast.success("Email de recuperação enviado! Verifique sua caixa de entrada.");
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : "Erro ao solicitar reset de senha";
            toast.error(errorMessage);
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
                    {emailSent ? (
                        <div className="auth-success">
                            <div className="auth-success-icon">
                                <CheckCircle2 className="h-10 w-10" style={{ color: '#4ade80' }} />
                            </div>
                            <h2 className="auth-title" style={{ textAlign: 'center' }}>Email Enviado!</h2>
                            <p className="auth-subtitle" style={{ textAlign: 'center', marginTop: 8 }}>
                                Enviamos as instruções de recuperação para<br />
                                <strong style={{ color: 'rgba(255,255,255,0.75)' }}>{email}</strong>
                            </p>
                            <Button
                                className="auth-btn-primary"
                                style={{ marginTop: 24 }}
                                onClick={() => navigate("/login")}
                            >
                                <ArrowLeft className="h-4 w-4" style={{ marginRight: 8 }} />
                                Voltar para o Login
                            </Button>
                        </div>
                    ) : (
                        <>
                            <div className="auth-card-header">
                                <button
                                    type="button"
                                    onClick={() => navigate('/login')}
                                    className="auth-back-btn"
                                >
                                    <ArrowLeft className="h-4 w-4" /> Voltar
                                </button>
                                <h1 className="auth-title">Recuperar Senha</h1>
                                <p className="auth-subtitle">Insira seu e-mail para receber um link de reset.</p>
                            </div>

                            <form onSubmit={handleSubmit} className="auth-form">
                                <div className="auth-field">
                                    <label htmlFor="fp-email" className="auth-label">E-mail cadastrado</label>
                                    <div className="auth-input-wrap">
                                        <Mail className="auth-icon" />
                                        <Input
                                            id="fp-email"
                                            type="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            placeholder="seu@email.com"
                                            className="auth-input auth-input-icon-left"
                                            required
                                            disabled={loading}
                                            autoFocus
                                        />
                                    </div>
                                </div>

                                <Button type="submit" disabled={loading} className="auth-btn-primary">
                                    {loading ? (
                                        <span className="auth-btn-loading">
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                            Enviando link...
                                        </span>
                                    ) : "Enviar Instruções"}
                                </Button>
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
