import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Eye, EyeOff, Lock, Loader2, ShieldCheck } from "lucide-react";

export default function ResetPassword() {
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const navigate = useNavigate();
    const [sessionReady, setSessionReady] = useState(false);
    const hasProcessed = useRef(false);

    useEffect(() => {
        if (hasProcessed.current) return;

        const processRecoveryToken = async () => {
            hasProcessed.current = true;
            try {
                const hashParams = new URLSearchParams(window.location.hash.substring(1));
                const accessToken = hashParams.get('access_token');
                const refreshToken = hashParams.get('refresh_token');
                const type = hashParams.get('type');

                if (type === 'recovery' && accessToken && refreshToken) {
                    const { error } = await supabase.auth.setSession({
                        access_token: accessToken,
                        refresh_token: refreshToken
                    });

                    if (error) {
                        toast.error("Link de recuperação inválido ou expirado");
                        setTimeout(() => navigate("/login"), 2000);
                        return;
                    }
                    setSessionReady(true);
                    window.history.replaceState(null, '', window.location.pathname);
                } else {
                    const { data } = await supabase.auth.getSession();
                    if (data.session) {
                        setSessionReady(true);
                    } else {
                        toast.error("Link de recuperação inválido ou expirado");
                        setTimeout(() => navigate("/login"), 2000);
                    }
                }
            } catch (error) {
                console.error('Erro ao processar token:', error);
                toast.error("Erro ao processar link de recuperação");
                setTimeout(() => navigate("/login"), 2000);
            }
        };

        processRecoveryToken();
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
            const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
            const { data } = await supabase.auth.getSession();

            const response = await fetch(`${apiUrl}/api/auth/reset-password`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${data.session?.access_token}`
                },
                body: JSON.stringify({ password })
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error || "Erro ao redefinir senha");
            }

            toast.success("Senha redefinida com sucesso!");

            setTimeout(() => {
                navigate("/login");
            }, 1500);
        } catch (error: any) {
            toast.error(error.message || "Erro ao redefinir senha");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen w-full flex items-center justify-center bg-[#F8FAFC] relative overflow-hidden font-sans">
            {/* Background decoration */}
            <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-500/5 rounded-full blur-[120px] pointer-events-none" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-indigo-500/5 rounded-full blur-[120px] pointer-events-none" />

            <div className="w-full max-w-[400px] px-6 relative z-10 animate-in fade-in zoom-in duration-500 py-8">
                <div className="flex flex-col items-center mb-6">
                    <div className="h-14 w-14 p-3 bg-white rounded-2xl shadow-xl shadow-blue-500/10 mb-4 flex items-center justify-center border border-white/50">
                        <img src="/favicon.png" alt="Mercado Mind Logo" className="w-full h-full object-contain" />
                    </div>
                    <h1 className="text-2xl font-black tracking-tight text-[#124675]">
                        Mercado <span className="text-blue-500">Mind</span>
                    </h1>
                </div>

                <div className="bg-white/80 backdrop-blur-xl border border-white p-6 rounded-[1.5rem] shadow-2xl shadow-blue-900/5">
                    {!sessionReady ? (
                        <div className="flex flex-col items-center py-10 gap-4">
                            <Loader2 className="h-12 w-12 animate-spin text-blue-500" />
                            <p className="text-sm font-medium text-slate-500">Validando sua sessão segura...</p>
                        </div>
                    ) : (
                        <>
                            <div className="mb-8">
                                <div className="flex items-center gap-2 mb-1">
                                    <ShieldCheck className="h-5 w-5 text-blue-600" />
                                    <h2 className="text-xl font-bold text-slate-900">Nova Senha</h2>
                                </div>
                                <p className="text-sm text-slate-500">Defina uma senha forte para sua segurança</p>
                            </div>

                            <form onSubmit={handleResetPassword} className="space-y-5">
                                <div className="space-y-2">
                                    <label htmlFor="password" className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">
                                        Senha
                                    </label>
                                    <div className="relative group">
                                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors">
                                            <Lock className="h-5 w-5" />
                                        </div>
                                        <Input
                                            id="password"
                                            type={showPassword ? "text" : "password"}
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            placeholder="Mínimo 6 caracteres"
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

                                <div className="space-y-2">
                                    <label htmlFor="confirmPassword" className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">
                                        Confirme a Senha
                                    </label>
                                    <div className="relative group">
                                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors">
                                            <Lock className="h-5 w-5" />
                                        </div>
                                        <Input
                                            id="confirmPassword"
                                            type={showConfirmPassword ? "text" : "password"}
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            placeholder="Repita a nova senha"
                                            className="pl-12 pr-12 h-11 bg-slate-50/50 border-slate-200 rounded-xl focus:ring-blue-500 focus:border-blue-500 transition-all text-slate-900 placeholder:text-slate-400"
                                            required
                                            disabled={loading}
                                            minLength={6}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors focus:outline-none"
                                            disabled={loading}
                                        >
                                            {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                                        </button>
                                    </div>
                                </div>

                                <div className="pt-2">
                                    <Button
                                        type="submit"
                                        disabled={loading}
                                        className="w-full h-11 bg-[#124675] hover:bg-[#0d3458] text-white rounded-xl font-bold text-sm shadow-lg shadow-blue-900/20 transition-all active:scale-[0.98]"
                                    >
                                        {loading ? (
                                            <div className="flex items-center gap-2">
                                                <Loader2 className="h-5 w-5 animate-spin" />
                                                <span>Redefinindo...</span>
                                            </div>
                                        ) : (
                                            "Confirmar Nova Senha"
                                        )}
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="ghost"
                                        className="w-full h-12 mt-2 text-slate-500 hover:text-[#124675] hover:bg-transparent font-bold text-sm"
                                        onClick={() => navigate("/login")}
                                        disabled={loading}
                                    >
                                        Cancelar
                                    </Button>
                                </div>
                            </form>
                        </>
                    )}
                </div>

                <div className="mt-8 text-center text-slate-400 text-[10px] font-medium">
                    &copy; {new Date().getFullYear()} Mercado Mind. Todos os direitos reservados.
                </div>
            </div>
        </div>
    );
}
