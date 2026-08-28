import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ArrowLeft, Mail, Loader2, CheckCircle2 } from "lucide-react";

export default function ForgotPassword() {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [emailSent, setEmailSent] = useState(false);
    const [gifLoaded, setGifLoaded] = useState(false);
    const [isMobile, setIsMobile] = useState(window.innerWidth < 1024);
    const navigate = useNavigate();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email) {
            toast.error("Por favor, digite seu email");
            return;
        }
        setLoading(true);
        try {
            const apiUrl = import.meta.env.VITE_API_URL_HOMOLOGACAO_2 || import.meta.env.VITE_API_URL || "http://localhost:3000";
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

    useEffect(() => {
        const handleResize = () => {
            setIsMobile(window.innerWidth < 1024);
        };
        const loaderFallback = window.setTimeout(() => setGifLoaded(true), 8000);

        window.addEventListener('resize', handleResize);
        return () => {
            window.removeEventListener('resize', handleResize);
            window.clearTimeout(loaderFallback);
        };
    }, []);

    return (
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
                            onError={() => setGifLoaded(true)}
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
                            onError={() => setGifLoaded(true)}
                            className="auth-gif w-full h-full object-cover"
                        >
                            <source src="https://mercadomind.com.br/tela-de-login/tela-login.mp4" type="video/mp4" />
                        </video>
                    )}
                </div>

            <div className="auth-form-side">
                <div className="auth-card-wrapper">
                    <div className="auth-card">
                        {emailSent ? (
                            <div className="auth-success-wrapper">
                                <div className="auth-success-icon">
                                    <CheckCircle2 className="h-12 w-12" style={{ color: '#0E2C49' }} />
                                </div>
                                <div className="auth-card-header" style={{ textAlign: 'center' }}>
                                    <h1 className="auth-title">E-mail Enviado!</h1>
                                    <p className="auth-subtitle">
                                        Enviamos as instruções para:<br />
                                        <span style={{ color: '#0E2C49', fontWeight: 'bold' }}>{email}</span>
                                    </p>
                                </div>
                                <Button className="auth-btn-primary" onClick={() => navigate("/login")}>
                                    <ArrowLeft className="h-4 w-4 mr-2" />
                                    Voltar para o Login
                                </Button>
                            </div>
                        ) : (
                            <>
                                <div className="auth-card-header">
                                    <button type="button" onClick={() => navigate('/login')} className="auth-back-btn">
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
                                                className="auth-input"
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

                    <div className="auth-social-proof">
                        <span className="auth-social-text">+2 mil anúncios já cadastrados</span>
                    </div>
                </div>
            </div>

            <style>{`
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

                /* DESKTOP: left side blue panel */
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

                /* DESKTOP: right side white form */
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

                /* MOBILE: stacked layout */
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
                        /* 55vw height for the GIF container - scales with screen width */
                        height: 95vw;
                        background: transparent;
                        border-radius: 0;
                        box-shadow: none;
                        z-index: 1;
                        overflow: hidden;
                        display: block;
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
                        /* Pin GIF to the bottom so characters sit at the base */
                        object-position: bottom;
                        display: block;
                        vertical-align: bottom;
                    }

                    /* White card: -8vw overlap scales with screen, same ratio as GIF */
                    .auth-form-side {
                        flex: 1;
                        width: 100%;
                        padding: 40px 24px 60px;
                        border-top-left-radius: 40px;
                        border-top-right-radius: 40px;
                        background: #FFFFFF;
                        margin-top: -35vw;
                        position: relative;
                        z-index: 2;
                        min-height: 70vh;
                        box-sizing: border-box;
                        display: flex;
                        align-items: flex-start;
                        justify-content: center;
                    }
                }

                /* WRAPPER */
                .auth-card-wrapper {
                    position: relative;
                    width: 100%;
                    max-width: 440px;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 32px;
                }

                .auth-card {
                    width: 100%;
                    background: transparent;
                }

                .auth-card-header { margin-bottom: 36px; }
                .auth-title { font-size: 2rem; font-weight: 800; color: #111827; letter-spacing: -0.04em; margin: 0 0 10px; }
                .auth-subtitle { font-size: 1rem; color: #6B7280; font-weight: 500; }

                .auth-form { display: flex; flex-direction: column; gap: 24px; }
                .auth-field { display: flex; flex-direction: column; gap: 8px; }
                .auth-label { font-size: 0.75rem; font-weight: 700; color: #374151; text-transform: uppercase; letter-spacing: 0.05em; }

                .auth-input-wrap { position: relative; display: flex; align-items: center; }
                .auth-icon { position: absolute; left: 16px; width: 18px; height: 18px; color: #9CA3AF; pointer-events: none; }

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
                    border-color: #0E2C49 !important;
                    box-shadow: 0 0 0 4px rgba(14, 44, 73, 0.1) !important;
                }

                .auth-btn-primary {
                    width: 100%; height: 56px !important;
                    border-radius: 14px !important;
                    font-size: 0.9rem !important; font-weight: 700 !important;
                    background: #0E2C49 !important;
                    border: none !important; color: #fff !important;
                    box-shadow: 0 10px 20px rgba(14, 44, 73, 0.2) !important;
                    transition: all 0.3s !important; cursor: pointer; margin-top: 12px;
                }
                .auth-btn-primary:hover:not(:disabled) {
                    transform: translateY(-2px);
                    box-shadow: 0 15px 30px rgba(14, 44, 73, 0.3) !important;
                    filter: brightness(1.1);
                }

                .auth-success-wrapper { display: flex; flex-direction: column; align-items: center; gap: 16px; }
                .auth-success-icon {
                    width: 80px; height: 80px; background: #f0f7ff;
                    border-radius: 20px; display: flex; align-items: center;
                    justify-content: center; margin-bottom: 8px;
                }

                .auth-back-btn { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; color: #6B7280; border: none; background: none; cursor: pointer; margin-bottom: 24px; transition: color 0.2s; }
                .auth-back-btn:hover { color: #0E2C49; }

                .auth-social-proof { color: #9CA3AF; font-weight: 600; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.1em; }
            `}</style>
            </div>
        </div>
    );
}
