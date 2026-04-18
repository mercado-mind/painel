import { supabase } from "../config/supabase";

type LogLevel = 'info' | 'warn' | 'error' | 'critical';

// Mapeia para os níveis aceitos pela tabela system_logs
function mapLevel(level: LogLevel): string {
    if (level === 'warn') return 'warning';
    return level; // 'info' | 'error' | 'critical'
}

export async function logSystemEvent(
    level: LogLevel,
    message: string,
    context: Record<string, any> = {},
    stack_trace?: string
) {
    // --- FILTRAGEM DE LOGS (Reduction) ---
    
    // 1. Ignorar erros 404 específicos solicitados pelo usuário
    if (message.includes('/api/plans/client-kpis') && (message.includes('404') || level === 'error')) {
        return;
    }

    // 2. Regra de retenção:
    // - Sempre logar erros (error/critical)
    // - Para info/warn: Logar apenas "Cadastro concluído" e "Senha atualizada"
    const isError = level === 'error' || level === 'critical';
    const isWhitelistedInfo = 
        message.includes('Cadastro concluído') || 
        message.includes('Senha atualizada') ||
        message.includes('Hotmart') ||
        message.includes('Novo usuário registrado'); // Mensagem atual de registro

    if (!isError && !isWhitelistedInfo) {
        // Desarta logs de sincronização e informativos genéricos
        return;
    }

    // --- FIM DA FILTRAGEM ---

    try {
        const { error } = await supabase
            .from('system_logs')
            .insert([{
                level: mapLevel(level),
                message,
                context,
                stack_trace: stack_trace || null
            }]);

        if (error) {
            console.error("Critical error writing to system_logs:", error);
        }
    } catch (e) {
        console.error("Logger exception:", e);
    }
}
