import { Request, Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { supabase as targetSupabase } from "../config/supabase";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";

export class MigrationController {
    async migrateData(req: AuthenticatedRequest, res: Response) {
        const { sourceUrl, sourceKey } = req.body;
        const user = req.user;

        if (!user) {
            return res.status(401).json({ error: "Unauthorized" });
        }

        // Validate user has admin or funcionario role
        const { data: userRoleData } = await targetSupabase
            .from('user_roles')
            .select('role')
            .eq('user_id', user.id)
            .single();

        if (!userRoleData || !['admin', 'funcionario'].includes(userRoleData.role)) {
            return res.status(403).json({ error: "Only admins/staff can run migration" });
        }

        if (!sourceUrl || !sourceKey) {
            return res.status(400).json({ error: "Source URL and Key are required" });
        }

        const sourceSupabase = createClient(sourceUrl, sourceKey);
        const logs: string[] = [];

        try {
            logs.push("🚀 Iniciando migração de dados...");

            // 1. Migrar Usuários de Autenticação
            logs.push("⌛ Migrando usuários de Autenticação...");
            const { data: { users }, error: listError } = await sourceSupabase.auth.admin.listUsers();

            if (listError) {
                logs.push(`❌ Erro ao listar usuários da origem: ${listError.message}`);
                throw listError;
            }

            for (const userEntry of users) {
                // Tenta criar o usuário com o mesmo ID
                const { error: createError } = await targetSupabase.auth.admin.createUser({
                    id: userEntry.id,
                    email: userEntry.email,
                    password: 'MigrationTempPass123!', // Senha temporária, usuários precisarão resetar
                    user_metadata: userEntry.user_metadata,
                    app_metadata: userEntry.app_metadata,
                    email_confirm: true
                });

                if (createError) {
                    if (createError.message.includes("already exists")) {
                        logs.push(`ℹ️ Usuário ${userEntry.email} já existe, atualizando metadados...`);
                        await targetSupabase.auth.admin.updateUserById(userEntry.id, {
                            user_metadata: userEntry.user_metadata,
                            app_metadata: userEntry.app_metadata
                        });
                    } else {
                        logs.push(`❌ Erro ao migrar usuário ${userEntry.email}: ${createError.message}`);
                    }
                } else {
                    logs.push(`✅ Usuário ${userEntry.email} migrado com sucesso.`);
                }
            }

            // 2. Migrar Tabelas Públicas
            const tables = [
                'action_logs',
                'item_pricing',
                'market_research',
                'user_roles',
                'ml_tokens',
                'item_pricing_pesquisa'
            ];

            for (const table of tables) {
                logs.push(`⌛ Migrando tabela: ${table}...`);

                // Fetch all records from source
                const { data: sourceData, error: fetchError } = await sourceSupabase
                    .from(table)
                    .select('*');

                if (fetchError) {
                    logs.push(`❌ Erro ao buscar dados da tabela ${table}: ${fetchError.message}`);
                    continue;
                }

                if (!sourceData || sourceData.length === 0) {
                    logs.push(`ℹ️ Tabela ${table} está vazia ou sem novos dados.`);
                    continue;
                }

                // Upsert into target (preserva os IDs originais)
                const { error: upsertError } = await targetSupabase
                    .from(table)
                    .upsert(sourceData, { onConflict: 'id' }); // A maioria das tabelas deve ter 'id' como PK

                if (upsertError) {
                    // Tenta sem 'onConflict' se der erro (algumas tabelas podem ter chaves compostas ou nomes diferentes)
                    const { error: upsertErrorRetry } = await targetSupabase
                        .from(table)
                        .upsert(sourceData);

                    if (upsertErrorRetry) {
                        logs.push(`❌ Erro ao inserir na tabela ${table}: ${upsertErrorRetry.message}`);
                    } else {
                        logs.push(`✅ Tabela ${table} migrada via upsert genérico (${sourceData.length} registros).`);
                    }
                } else {
                    logs.push(`✅ Tabela ${table} migrada com sucesso (${sourceData.length} registros).`);
                }
            }

            logs.push("🏁 Migração concluída com sucesso!");
            res.json({ success: true, logs });

        } catch (error: any) {
            console.error("Migration Error:", error);
            logs.push(`🛑 Erro Fatal: ${error.message}`);
            res.status(500).json({ success: false, logs, error: error.message });
        }
    }
}
