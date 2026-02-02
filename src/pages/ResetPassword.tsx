import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";

export default function ResetPassword() {
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [sessionReady, setSessionReady] = useState(false);
    const hasProcessed = useRef(false);

    useEffect(() => {
        // Evitar execução múltipla
        if (hasProcessed.current) {
            console.log('⏭️ Já processado, ignorando...');
            return;
        }

        // Processar o hash da URL que contém o access_token
        const processRecoveryToken = async () => {
            hasProcessed.current = true;

            try {
                // O Supabase envia os tokens no hash (#access_token=...)
                const hashParams = new URLSearchParams(window.location.hash.substring(1));
                const accessToken = hashParams.get('access_token');
                const refreshToken = hashParams.get('refresh_token');
                const type = hashParams.get('type');

                console.log('🔍 Processando recovery token...', {
                    type,
                    hasAccessToken: !!accessToken,
                    hasRefreshToken: !!refreshToken,
                    hash: window.location.hash.substring(0, 50) + '...'
                });

                if (type === 'recovery' && accessToken && refreshToken) {
                    console.log('📝 Estabelecendo sessão com tokens do hash...');

                    // Estabelecer a sessão com os tokens do hash
                    const { data, error } = await supabase.auth.setSession({
                        access_token: accessToken,
                        refresh_token: refreshToken
                    });

                    if (error) {
                        console.error('❌ Erro ao estabelecer sessão:', error);
                        toast.error("Link de recuperação inválido ou expirado");
                        setTimeout(() => navigate("/login"), 2000);
                        return;
                    }

                    console.log('✅ Sessão estabelecida com sucesso!', {
                        email: data.session?.user.email,
                        userId: data.session?.user.id
                    });

                    setSessionReady(true);

                    // Limpar o hash da URL para melhor UX
                    window.history.replaceState(null, '', window.location.pathname);
                } else {
                    console.log('⚠️ Tokens não encontrados no hash, verificando sessão existente...');

                    // Se não há tokens no hash, verificar se já existe uma sessão
                    const { data } = await supabase.auth.getSession();
                    if (data.session) {
                        console.log('✅ Sessão já existe:', data.session.user.email);
                        setSessionReady(true);
                    } else {
                        console.log('❌ Nenhuma sessão encontrada');
                        toast.error("Link de recuperação inválido ou expirado");
                        setTimeout(() => navigate("/login"), 2000);
                    }
                }
            } catch (error) {
                console.error('❌ Erro ao processar token:', error);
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

            // Aguardar um pouco antes de redirecionar
            setTimeout(() => {
                navigate("/login");
            }, 1500);
        } catch (error: any) {
            toast.error(error.message || "Erro ao redefinir senha");
        } finally {
            setLoading(false);
        }
    };

    // Mostrar loading enquanto processa o token
    if (!sessionReady) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted p-4">
                <Card className="w-full max-w-md">
                    <CardContent className="pt-6">
                        <div className="flex flex-col items-center gap-4">
                            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                            <p className="text-sm text-muted-foreground">Verificando link de recuperação...</p>
                        </div>
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted p-4">
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle>Redefinir Senha</CardTitle>
                    <CardDescription>Digite sua nova senha abaixo</CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleResetPassword} className="space-y-4">
                        <div className="space-y-2">
                            <label htmlFor="password" className="text-sm font-medium">
                                Nova Senha
                            </label>
                            <div className="relative">
                                <Input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="••••••••"
                                    required
                                    disabled={loading}
                                    minLength={6}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    disabled={loading}
                                >
                                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label htmlFor="confirmPassword" className="text-sm font-medium">
                                Confirmar Nova Senha
                            </label>
                            <div className="relative">
                                <Input
                                    id="confirmPassword"
                                    type={showConfirmPassword ? "text" : "password"}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    placeholder="••••••••"
                                    required
                                    disabled={loading}
                                    minLength={6}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    disabled={loading}
                                >
                                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>

                        <Button type="submit" className="w-full" disabled={loading}>
                            {loading ? "Redefinindo..." : "Redefinir Senha"}
                        </Button>
                    </form>
                </CardContent>
            </Card>
        </div>
    );
}
