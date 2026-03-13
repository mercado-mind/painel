import { supabase } from "../config/supabase";

type LogLevel = 'info' | 'warn' | 'error';

// Mapeia para os níveis aceitos pela tabela system_logs
function mapLevel(level: LogLevel): string {
    if (level === 'warn') return 'warning';
    return level; // 'info' | 'error'
}

export async function logSystemEvent(level: LogLevel, message: string, context: Record<string, any> = {}) {
    try {
        const { error } = await supabase
            .from('system_logs')
            .insert([{
                level: mapLevel(level),
                message,
                context
            }]);

        if (error) {
            console.error("Critical error writing to system_logs:", error);
        }
    } catch (e) {
        console.error("Logger exception:", e);
    }
}
