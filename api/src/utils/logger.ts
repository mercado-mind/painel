import { supabase } from "../config/supabase";

type LogLevel = 'info' | 'warn' | 'error';

export async function logSystemEvent(level: LogLevel, message: string, details: any = {}) {
    try {
        const { error } = await supabase
            .from('system_logs')
            .insert([{
                level,
                message,
                details
            }]);

        if (error) {
            console.error("Critical error writing to system_logs:", error);
        }
    } catch (e) {
        console.error("Logger exception:", e);
    }
}
