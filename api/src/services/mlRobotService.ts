import { supabase } from "../config/supabase";
import { MLTokenService } from "./mlTokenService";
import { ClickUpService } from "./clickupService";
import axios from "axios";

export interface RobotScanResult {
    ownerId: string;
    mlUserId: string;
    catalog: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    moderations: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    competition: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
}

export class MLRobotService {
    /**
     * Executa uma varredura em todos os clientes cadastrados.
     * Por enquanto, foca em Catálogo e Moderações conforme alinhado.
     */
    static async scanAllClients(): Promise<RobotScanResult[]> {
        console.log("🤖 Iniciando varredura global do robô...");

        const { data: accounts, error } = await supabase
            .from('ml_tokens')
            .select('id, owner_id, ml_user_id, list_id');

        if (error) {
            console.error("Erro ao buscar contas para varredura:", error);
            throw error;
        }

        console.log(`🔍 Encontradas ${accounts?.length || 0} contas para processar.`);

        const results: RobotScanResult[] = [];

        for (const account of (accounts || [])) {
            try {
                const clientResult = await this.scanSingleClient(account.owner_id);

                // Processar lógica de acompanhamento (ClickUp + Banco)
                if (account.list_id) {
                    // O list_id na verdade é o ID da PASTA no ClickUp
                    // Precisamos encontrar a lista "Demandas Gerais" dentro dessa pasta
                    const folderLists = await ClickUpService.getFolderLists(account.list_id);
                    const targetList = folderLists.find((l: any) =>
                        l.name.toLowerCase().includes('gerais')
                    );

                    if (!targetList) {
                        console.warn(`[RobotScanner] Lista 'Gerais' não encontrada na pasta ${account.list_id} para o cliente ${account.owner_id}`);
                    } else {
                        const listId = targetList.id;
                        console.log(`[RobotScanner] Processando cliente ${account.owner_id} na lista ${targetList.name} (${listId})`);
                        await this.processRobotLogic(clientResult, listId);
                    }
                } else {
                    console.warn(`⚠️ Cliente ${account.owner_id} sem list_id configurado. Pulando lógica de ClickUp.`);
                }

                results.push(clientResult);
            } catch (err: any) {
                console.error(`❌ Erro ao processar cliente ${account.owner_id}:`, err.message);
                results.push({
                    ownerId: account.owner_id,
                    mlUserId: account.ml_user_id,
                    catalog: { status: 'error', error: err.message },
                    moderations: { status: 'error', error: err.message },
                    competition: { status: 'error', error: err.message }
                });
            }
        }

        return results;
    }

    /**
     * Executa a varredura para um único cliente.
     */
    static async scanSingleClient(ownerId: string): Promise<RobotScanResult> {
        // 1. Obter token válido
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken("", ownerId);

        const result: RobotScanResult = {
            ownerId,
            mlUserId,
            catalog: { status: 'success', data: [] },
            moderations: { status: 'success', data: [] },
            competition: { status: 'success', data: [] }
        };

        // Helper para buscar todos os IDs de uma busca (com offset)
        const fetchAllIds = async (params: any) => {
            let allIds: string[] = [];
            let offset = 0;
            const limit = 50;
            let hasMore = true;

            while (hasMore) {
                const response = await axios.get(
                    `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                    {
                        params: { ...params, limit, offset },
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }
                );
                const results = response.data.results || [];
                allIds = [...allIds, ...results];

                if (results.length < limit || allIds.length >= 1000) { // Trava de segurança para o teste
                    hasMore = false;
                } else {
                    offset += limit;
                }
            }
            return allIds;
        };

        // 2. Coleta de Catálogo (Elegibilidade)
        try {
            const catalogItemIds = await fetchAllIds({ tags: 'catalog_listing_eligible' });
            result.catalog.data = { total: catalogItemIds.length, items: catalogItemIds };
        } catch (err: any) {
            result.catalog.status = 'error';
            result.catalog.error = err.response?.data?.message || err.message;
        }

        // 3. Coleta de Moderações
        try {
            const moderatedIds = await fetchAllIds({ status: 'under_review' });
            const pausedIds = await fetchAllIds({ status: 'paused' });

            // BUSCA DE ATIVOS COM PROBLEMAS (Escalabilidade)
            const activeWithIssuesIds = await fetchAllIds({
                status: 'active',
                tags: 'poor_quality_thumbnail'
            });

            const potentialItemIds = [...new Set([...moderatedIds, ...pausedIds, ...activeWithIssuesIds])].slice(0, 50);

            if (potentialItemIds.length === 0) {
                result.moderations.data = { message: "Nenhum item em revisão, pausado ou ativo com problemas de qualidade encontrado." };
            } else {
                const moderationPromises = potentialItemIds.map(itemId =>
                    axios.get(`https://api.mercadolibre.com/moderations/last_moderation/${itemId}-ITM`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(res => ({ itemId, moderation: res.data }))
                        .catch(() => null)
                );

                const stats = await Promise.all(moderationPromises);
                result.moderations.data = {
                    total_verified: potentialItemIds.length,
                    total_paused_found: pausedIds.length,
                    total_under_review_found: moderatedIds.length,
                    total_active_with_issues_found: activeWithIssuesIds.length,
                    details: stats.filter(s => s !== null)
                };
            }
        } catch (err: any) {
            result.moderations.status = 'error';
            result.moderations.error = err.response?.data?.message || err.message;
        }

        // 4. Coleta de Competição de Catálogo
        try {
            const inCatalogIds = await fetchAllIds({ catalog_listing: 'true' });
            const sampleIds = inCatalogIds.slice(0, 20);

            if (sampleIds.length === 0) {
                result.competition.data = { message: "Nenhum anúncio em catálogo encontrado nesta conta." };
            } else {
                const competitionPromises = sampleIds.map(itemId =>
                    axios.get(`https://api.mercadolibre.com/items/${itemId}/price_to_win?version=v2`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(res => ({ itemId, data: res.data }))
                        .catch(() => null)
                );

                const stats = await Promise.all(competitionPromises);
                result.competition.data = {
                    total_in_catalog: inCatalogIds.length,
                    analyzed: sampleIds.length,
                    results: stats.filter(s => s !== null)
                };
            }
        } catch (err: any) {
            result.competition.status = 'error';
            result.competition.error = err.response?.data?.message || err.message;
        }

        // 5. Processar lógica do robô se houver list_id
        try {
            const { data: account } = await supabase
                .from('ml_tokens')
                .select('list_id')
                .eq('owner_id', ownerId)
                .single();

            if (account?.list_id) {
                const folderLists = await ClickUpService.getFolderLists(account.list_id);
                const targetList = folderLists.find((l: any) =>
                    l.name.toLowerCase().includes('gerais')
                );

                if (targetList) {
                    console.log(`[RobotScanner] Processando lógica para cliente único ${ownerId} na lista ${targetList.name}`);
                    await this.processRobotLogic(result, targetList.id);
                }
            }
        } catch (err: any) {
            console.error(`[RobotScanner] Erro na lógica de acompanhamento (single client):`, err.message);
        }

        return result;
    }

    /**
     * Processa a lógica de acompanhamento no ClickUp e Banco de Dados.
     */
    private static async processRobotLogic(result: RobotScanResult, listId: string) {
        const { ownerId, mlUserId } = result;
        const CAUA_ID = 106049124;

        // 1. Processar itens de catálogo
        if (result.catalog.status === 'success' && result.catalog.data?.items?.length > 0) {
            await this.handleErrorGroup(
                ownerId,
                mlUserId,
                listId,
                'CATALOG_ELIGIBILITY',
                'Itens elegíveis para catálogo',
                result.catalog.data.items,
                CAUA_ID
            );
        }

        // 2. Processar moderações
        if (result.moderations.status === 'success' && result.moderations.data?.details?.length > 0) {
            const moderatedIds = result.moderations.data.details.map((d: any) => d.itemId);
            await this.handleErrorGroup(
                ownerId,
                mlUserId,
                listId,
                'MODERATION',
                'Itens com moderação/pausados',
                moderatedIds,
                CAUA_ID
            );
        }

        // 3. Processar competição (Preço a ganhar)
        if (result.competition.status === 'success' && result.competition.data?.results?.length > 0) {
            const losingIds = result.competition.data.results
                .filter((r: any) => r.data?.status !== 'winning')
                .map((r: any) => r.itemId);

            if (losingIds.length > 0) {
                await this.handleErrorGroup(
                    ownerId,
                    mlUserId,
                    listId,
                    'COMPETITION',
                    'Itens perdendo no catálogo',
                    losingIds,
                    CAUA_ID
                );
            }
        }
    }

    /**
     * Gerencia um grupo de erros (ex: todos os MLBs elegíveis para catálogo)
     */
    private static async handleErrorGroup(
        ownerId: string,
        mlUserId: string,
        listId: string,
        errorType: string,
        parentTaskName: string,
        itemIds: string[],
        responsibleId: number
    ) {
        // Buscar tarefas existentes no banco para este erro/dono
        const { data: existingTasks } = await supabase
            .from('ml_robot_tasks')
            .select('*')
            .eq('owner_id', ownerId)
            .eq('error_type', errorType);

        const taskMap = new Map<string, any>();
        existingTasks?.forEach(t => taskMap.set(t.mlb_id, t));

        // Resolver tarefa pai no ClickUp (Buscar se existe ou criar uma nova para o grupo)
        // Optamos por buscar uma tarefa aberta com o mesmo nome na lista
        const allTasksInList = await ClickUpService.getTasksFromList(listId, 0);
        let parentTask: any = allTasksInList.find((t: any) =>
            t.name.includes(parentTaskName) &&
            (t.status?.status.toLowerCase() !== 'complete' && t.status?.status.toLowerCase() !== 'closed')
        );

        if (!parentTask) {
            const createResult = await ClickUpService.createTask(listId, {
                name: parentTaskName,
                description: `O robô identificou problemas do tipo: ${parentTaskName}`,
                assignees: [responsibleId]
            }, []);

            if (!createResult.success || !createResult.task) {
                console.error(`[RobotLogic] Falha ao criar tarefa pai no ClickUp para ${parentTaskName}`);
                return;
            }
            parentTask = createResult.task;
        }

        for (const mlbId of itemIds) {
            const existing = taskMap.get(mlbId);

            if (existing) {
                // Existe no banco, verificar status no ClickUp
                const clickupTask = await ClickUpService.getTask(existing.clickup_task_id);
                const status = clickupTask?.status?.status.toLowerCase();

                if (status === 'complete' || status === 'closed' || status === 'concluido') {
                    // Já resolvido, ignorar conforme solicitado
                    console.log(`[RobotLogic] Item ${mlbId} (${errorType}) já resolvido no ClickUp. Ignorando.`);
                    continue;
                } else {
                    // Ainda aberto, adicionar comentário de alerta
                    await ClickUpService.postComment(
                        existing.clickup_task_id,
                        `🚨 @${responsibleId}: O problema "${errorType}" ainda persiste para o item ${mlbId}. Por favor, verifique.`
                    );
                }
            } else {
                // Novo erro, criar subtarefa
                const subtaskResult = await ClickUpService.createTask(listId, {
                    name: `MLB: ${mlbId}`,
                    parent: parentTask.id,
                    assignees: [responsibleId],
                    description: `Identificado pelo robô: ${parentTaskName}`
                }, []);

                if (!subtaskResult.success || !subtaskResult.task) {
                    console.error(`[RobotLogic] Falha ao criar subtarefa para ${mlbId}`);
                    continue;
                }

                const subtaskId = subtaskResult.task.id;

                // Registrar no banco
                await supabase.from('ml_robot_tasks').insert({
                    owner_id: ownerId,
                    ml_user_id: mlUserId,
                    mlb_id: mlbId,
                    error_type: errorType,
                    clickup_task_id: subtaskId,
                    last_status: subtaskResult.task.status?.status || 'to do'
                });

                // Notificar cliente na Visão Geral
                await supabase.from('ml_robot_alerts').insert({
                    owner_id: ownerId,
                    mlb_id: mlbId,
                    title: `Nova tarefa Robô: ${parentTaskName}`,
                    message: `O robô identificou uma pendência no item ${mlbId} e criou uma tarefa no ClickUp.`,
                    type: 'warning'
                });
            }
        }
    }
}
