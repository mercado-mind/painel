import { supabase } from "../config/supabase";
import { MLTokenService } from "./mlTokenService";
import { ClickUpService, ClickUpTask } from "./clickupService";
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
    quality: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    categoryCheck: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    fullInventory: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
    pricingCheck: {
        status: 'success' | 'error';
        data?: any;
        error?: string;
    };
}

export class MLRobotService {
    // Variáveis de qualidade que o usuário deseja monitorar
    private static readonly QUALITY_KEYS = [
        'UP_PROMOTIONS',
        'UP_PRICE',
        'UP_PICTURES',
        'UP_TECHNICAL_SPECIFICATIONS_MAIN',
        'UP_GTIN'
    ];

    static async scanAllClients(): Promise<RobotScanResult[]> {
        console.log("🤖 Iniciando varredura global do robô...");

        const { data: accounts, error } = await supabase
            .from('ml_tokens')
            .select('id, owner_id, ml_user_id, list_id');

        if (error) {
            console.error("Erro ao buscar contas para varredura:", error);
            throw error;
        }

        const results: RobotScanResult[] = [];

        for (const account of (accounts || [])) {
            try {
                await new Promise(resolve => setTimeout(resolve, 1000));
                const clientResult = await this.scanSingleClient(account.owner_id);

                if (account.list_id) {
                    const folderLists = await ClickUpService.getFolderLists(account.list_id);
                    const targetList = folderLists.find((l: any) =>
                        l.name.toLowerCase().includes('gerais')
                    );

                    if (targetList) {
                        await this.processRobotLogic(clientResult, targetList.id);
                    }
                }
                results.push(clientResult);
            } catch (err: any) {
                console.error(`❌ Erro ao processar cliente ${account.owner_id}:`, err.message);
            }
        }
        return results;
    }

    static async scanSingleClient(ownerId: string): Promise<RobotScanResult> {
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken("", ownerId);

        const result: RobotScanResult = {
            ownerId,
            mlUserId,
            catalog: { status: 'success', data: [] },
            moderations: { status: 'success', data: [] },
            competition: { status: 'success', data: [] },
            quality: { status: 'success', data: [] },
            categoryCheck: { status: 'success', data: [] },
            fullInventory: { status: 'success', data: [] },
            pricingCheck: { status: 'success', data: [] }
        };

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
                if (results.length < limit || allIds.length >= 1000) hasMore = false;
                else offset += limit;
            }
            return allIds;
        };

        // 1. Catálogo
        try {
            const catalogItemIds = await fetchAllIds({ tags: 'catalog_listing_eligible' });
            result.catalog.data = { total: catalogItemIds.length, items: catalogItemIds };
        } catch (err: any) {
            result.catalog.status = 'error';
            result.catalog.error = err.message;
        }

        // 2. Moderações
        try {
            const moderatedIds = await fetchAllIds({ status: 'under_review' });
            const pausedIds = await fetchAllIds({ status: 'paused' });
            const issuesIds = await fetchAllIds({ status: 'active', tags: 'poor_quality_thumbnail' });
            const potentialItemIds = [...new Set([...moderatedIds, ...pausedIds, ...issuesIds])].slice(0, 50);

            const stats = [];
            for (let i = 0; i < potentialItemIds.length; i += 5) {
                const chunk = potentialItemIds.slice(i, i + 5);
                const res = await Promise.all(chunk.map(itemId =>
                    axios.get(`https://api.mercadolibre.com/moderations/last_moderation/${itemId}-ITM`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, moderation: r.data })).catch(() => null)
                ));
                stats.push(...res.filter(r => r !== null));
                await new Promise(r => setTimeout(r, 200));
            }
            result.moderations.data = { total_verified: potentialItemIds.length, details: stats };
        } catch (err: any) {
            result.moderations.status = 'error';
        }

        // 3. Competição
        try {
            const inCatalogIds = await fetchAllIds({ catalog_listing: 'true' });
            const sampleIds = inCatalogIds.slice(0, 20);
            const stats = [];
            for (let i = 0; i < sampleIds.length; i += 5) {
                const chunk = sampleIds.slice(i, i + 5);
                const res = await Promise.all(chunk.map(itemId =>
                    axios.get(`https://api.mercadolibre.com/items/${itemId}/price_to_win?version=v2`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, data: r.data })).catch(() => null)
                ));
                stats.push(...res.filter(r => r !== null));
                await new Promise(r => setTimeout(r, 200));
            }
            result.competition.data = { total_in_catalog: inCatalogIds.length, results: stats };
        } catch (err: any) {
            result.competition.status = 'error';
        }

        // 4. Qualidade de Anúncio (Performance)
        try {
            const activeIds = await fetchAllIds({ status: 'active' });
            const sampleIds = activeIds.slice(0, 30); // Analisar os 30 mais recentes por vez para performance
            const qualityIssues: any[] = [];

            for (let i = 0; i < sampleIds.length; i += 5) {
                const chunk = sampleIds.slice(i, i + 5);
                const res = await Promise.all(chunk.map(itemId =>
                    axios.get(`https://api.mercadolibre.com/item/${itemId}/performance`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    }).then(r => ({ itemId, performance: r.data })).catch(() => null)
                ));

                res.forEach(item => {
                    if (!item) return;
                    const pendingVars = [];
                    for (const bucket of (item.performance.buckets || [])) {
                        for (const variable of (bucket.variables || [])) {
                            if (this.QUALITY_KEYS.includes(variable.key) && variable.status !== 'COMPLETED') {
                                pendingVars.push({
                                    key: variable.key,
                                    title: variable.title,
                                    score: variable.score
                                });
                            }
                        }
                    }
                    if (pendingVars.length > 0) {
                        qualityIssues.push({
                            itemId: item.itemId,
                            pendingVariables: pendingVars
                        });
                    }
                });
                await new Promise(r => setTimeout(r, 200));
            }
            result.quality.data = qualityIssues;
        } catch (err: any) {
            result.quality.status = 'error';
            result.quality.error = err.message;
        }

        // 5. Categoria Incorreta (Domain Discovery)
        try {
            // Pegar os 20 anúncios MAIS RECENTES (Ativos)
            const recentResponse = await axios.get(
                `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                {
                    params: {
                        status: 'active',
                        orders: 'start_time_desc',
                        limit: 20,
                        attributes: 'results'
                    },
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            const recentIds = recentResponse.data.results || [];
            const categoryDivergences = [];

            if (recentIds.length > 0) {
                // Pegar os detalhes (Título e Categoria Atual)
                const itemsDetails = await axios.get(`https://api.mercadolibre.com/items?ids=${recentIds.join(',')}&attributes=id,title,category_id`, {
                    headers: { Authorization: `Bearer ${accessToken}` }
                });

                for (const item of itemsDetails.data) {
                    if (!item.body?.title) continue;

                    // Consultar o Preditor do Mercado Livre
                    const prediction = await axios.get(
                        `https://api.mercadolibre.com/sites/MLB/domain_discovery/search?q=${encodeURIComponent(item.body.title)}`,
                        { headers: { Authorization: `Bearer ${accessToken}` } }
                    );

                    const suggested = prediction.data[0]; // Melhor sugestão
                    if (suggested && suggested.category_id !== item.body.category_id) {
                        categoryDivergences.push({
                            itemId: item.body.id,
                            currentCategoryId: item.body.category_id,
                            suggestedCategoryId: suggested.category_id,
                            suggestedCategoryName: suggested.category_name,
                            title: item.body.title
                        });
                    }
                    // Ir na paz (delay para não estressar a API)
                    await new Promise(r => setTimeout(r, 300));
                }
            }
            result.categoryCheck.data = categoryDivergences;
        } catch (err: any) {
            result.categoryCheck.status = 'error';
        }

        // 6. Estoque Parado no FULL (Fulfillment)
        try {
            const fullResponse = await axios.get(
                `https://api.mercadolibre.com/users/${mlUserId}/items/search`,
                {
                    params: {
                        status: 'active',
                        logistic_type: 'fulfillment',
                        limit: 50
                    },
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            const fullIds = fullResponse.data.results || [];
            const lowHealthItems = [];

            if (fullIds.length > 0) {
                // Pegar os detalhes (Título e Saúde) em lotes de 20
                for (let i = 0; i < fullIds.length; i += 20) {
                    const chunk = fullIds.slice(i, i + 20);
                    const itemsDetails = await axios.get(`https://api.mercadolibre.com/items?ids=${chunk.join(',')}&attributes=id,title,health,sold_quantity`, {
                        headers: { Authorization: `Bearer ${accessToken}` }
                    });

                    itemsDetails.data.forEach((item: any) => {
                        const health = item.body.health || 0;
                        // Notificar apenas se a saúde estiver ABAIXO DE 30% conforme solicitado pelo usuário
                        if (health < 0.3) {
                            lowHealthItems.push({
                                itemId: item.body.id,
                                title: item.body.title,
                                health: (health * 100).toFixed(0),
                                total_sold: item.body.sold_quantity
                            });
                        }
                    });
                    if (i + 20 < fullIds.length) await new Promise(r => setTimeout(r, 400));
                }
            }
            result.fullInventory.data = lowHealthItems;
        } catch (err: any) {
            result.fullInventory.status = 'error';
        }

        // 7. Divergência de Preço (DB vs ML)
        try {
            const { data: pricingData } = await supabase
                .from('item_pricing')
                .select('item_id, final_price')
                .eq('owner_id', ownerId);

            if (pricingData && pricingData.length > 0) {
                const priceDivergences: any[] = [];
                // Processar em lotes para evitar excesso de chamadas
                // Limitamos a 50 itens mais recentes/relevantes (ou todos se for pequeno)
                const itemsToScan = pricingData.slice(0, 100);

                for (let i = 0; i < itemsToScan.length; i += 10) {
                    const chunk = itemsToScan.slice(i, i + 10);
                    const mlPrices = await Promise.all(chunk.map(async (p) => {
                        try {
                            const priceResponse = await axios.get(
                                `https://api.mercadolibre.com/items/${p.item_id}/prices`,
                                { headers: { Authorization: `Bearer ${accessToken}` } }
                            );

                            // Pegar o menor preço ativo (incluindo promoções reais que o usuário vê)
                            const prices = priceResponse.data?.prices
                                ?.map((pr: any) => pr.amount)
                                .filter((amount: number) => typeof amount === 'number' && amount > 0) || [];

                            const currentBestPrice = prices.length > 0 ? Math.min(...prices) : null;

                            return {
                                itemId: p.item_id,
                                dbPrice: p.final_price,
                                mlPrice: currentBestPrice
                            };
                        } catch (e) { return null; }
                    }));

                    mlPrices.forEach(res => {
                        if (res && res.mlPrice !== null) {
                            // Só notifica se a diferença for MAIOR que R$ 3,00 (conforme solicitado pelo usuário)
                            if (Math.abs(res.mlPrice - res.dbPrice) > 3.00) {
                                priceDivergences.push(res);
                            }
                        }
                    });
                    // Delay pequeno entre lotes
                    await new Promise(r => setTimeout(r, 300));
                }
                result.pricingCheck.data = priceDivergences;
            } else {
                result.pricingCheck.data = [];
            }
        } catch (err: any) {
            result.pricingCheck.status = 'error';
            result.pricingCheck.error = err.message;
        }

        // 8. Lógica de Robô Automática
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
                    await this.processRobotLogic(result, targetList.id);
                }
            }
        } catch (err: any) { }

        return result;
    }

    private static async processRobotLogic(result: RobotScanResult, listId: string) {
        const { ownerId, mlUserId } = result;
        const CAUA_ID = 106049124;

        // 1. Catálogo
        if (result.catalog.status === 'success' && result.catalog.data?.items?.length > 0) {
            const desc = "Item elegível para catálogo. Verifique as condições para migrar e ganhar exposição.";
            const descMap = new Map<string, string>(result.catalog.data.items.map((id: string) => [id, desc]));
            await this.handleErrorGroup(ownerId, mlUserId, listId, 'CATALOG_ELIGIBILITY', 'Elegíveis para catálogo', result.catalog.data.items, CAUA_ID, descMap);
        }

        // 2. Moderações
        if (result.moderations.status === 'success' && result.moderations.data?.details?.length > 0) {
            const moderatedIds = result.moderations.data.details.map((d: any) => d.itemId);
            const desc = "O anúncio sofreu uma moderação ou foi pausado. Verifique os motivos no Mercado Livre e corrija.";
            const descMap = new Map<string, string>(moderatedIds.map((id: string) => [id, desc]));
            await this.handleErrorGroup(ownerId, mlUserId, listId, 'MODERATION', 'Moderações/Pausados', moderatedIds, CAUA_ID, descMap);
        }

        // 3. Competição (Preço a ganhar)
        if (result.competition.status === 'success' && result.competition.data?.results?.length > 0) {
            const losingItems = result.competition.data.results.filter((r: any) =>
                r.data?.status !== 'winning' &&
                r.data?.current_price != null &&
                r.data?.price_to_win != null
            );

            if (losingItems.length > 0) {
                const losingIds = losingItems.map((r: any) => r.itemId);
                const descMap = new Map<string, string>();

                losingItems.forEach((r: any) => {
                    const currentPrice = r.data?.current_price ?? 'N/A';
                    const priceToWin = r.data?.price_to_win ?? 'N/A';
                    descMap.set(r.itemId, `O anúncio está perdendo no catálogo.\nPreço Atual: R$ ${currentPrice}\nPreço para Ganhar: R$ ${priceToWin}\nVerifique e ajuste o preço para recuperar a primeira posição.`);
                });

                await this.handleErrorGroup(ownerId, mlUserId, listId, 'COMPETITION', 'Perdendo no catálogo', losingIds, CAUA_ID, descMap);
            }
        }

        // 4. Qualidade
        if (result.quality.status === 'success' && result.quality.data?.length > 0) {
            // Agrupar por tipo de erro de qualidade para criar tarefas organizadas
            const qualityGroups: Record<string, { name: string, items: { id: string, description: string }[] }> = {
                'UP_PROMOTIONS': { name: 'Melhorar Qualidade: Promoções', items: [] },
                'UP_PRICE': { name: 'Melhorar Qualidade: Preço/Atacado', items: [] },
                'UP_PICTURES': { name: 'Melhorar Qualidade: Imagens', items: [] },
                'UP_TECHNICAL_SPECIFICATIONS_MAIN': { name: 'Melhorar Qualidade: Ficha Técnica', items: [] },
                'UP_GTIN': { name: 'Melhorar Qualidade: Código Universal', items: [] }
            };

            result.quality.data.forEach((issue: any) => {
                issue.pendingVariables.forEach((v: any) => {
                    if (qualityGroups[v.key]) {
                        qualityGroups[v.key].items.push({
                            id: issue.itemId,
                            description: v.title
                        });
                    }
                });
            });

            for (const key of Object.keys(qualityGroups)) {
                const group = qualityGroups[key];
                if (group.items.length > 0) {
                    const uniqueItemIds = [...new Set(group.items.map(i => i.id))];
                    const descriptionsMap = new Map<string, string>(group.items.map(i => [i.id, i.description]));

                    await this.handleErrorGroup(
                        ownerId,
                        mlUserId,
                        listId,
                        `QUALITY_${key}`,
                        group.name,
                        uniqueItemIds,
                        CAUA_ID,
                        descriptionsMap
                    );
                }
            }
        }

        // 5. Categoria Incorreta
        if (result.categoryCheck.status === 'success' && result.categoryCheck.data?.length > 0) {
            const divergences = result.categoryCheck.data;
            const itemIds = divergences.map((d: any) => d.itemId);
            const descMap = new Map<string, string>();

            divergences.forEach((d: any) => {
                descMap.set(d.itemId,
                    `O anúncio está em uma categoria possivelmente incorreta.\n` +
                    `Título: ${d.title}\n` +
                    `Categoria Atual: ${d.currentCategoryId}\n` +
                    `Sugestão do ML: ${d.suggestedCategoryName} (${d.suggestedCategoryId})\n` +
                    `Verifique e corrija para evitar que o anúncio seja pausado pelo Mercado Livre.`
                );
            });

            await this.handleErrorGroup(
                ownerId,
                mlUserId,
                listId,
                'INCORRECT_CATEGORY',
                'Categorias Divergentes',
                itemIds,
                CAUA_ID,
                descMap
            );
        }

        // 6. Estoque Parado no FULL
        if (result.fullInventory.status === 'success' && result.fullInventory.data?.length > 0) {
            const lowHealthItems = result.fullInventory.data;
            const itemIds = lowHealthItems.map((i: any) => i.itemId);
            const descMap = new Map<string, string>();

            lowHealthItems.forEach((i: any) => {
                descMap.set(i.itemId,
                    `Este item está no Mercado Envios FULL mas possui um giro de estoque muito baixo.\n` +
                    `Título: ${i.title}\n` +
                    `Saúde do Anúncio: ${i.health}%\n` +
                    `Vendas Históricas: ${i.total_sold}\n` +
                    `Atenção: Saúde abaixo de 30% no FULL pode gerar taxas de armazenamento prolongado e prejudicar a relevância da conta. Considere realizar uma promoção ou retirar parte do estoque.`
                );
            });

            await this.handleErrorGroup(
                ownerId,
                mlUserId,
                listId,
                'FULL_INVENTORY_LOW_HEALTH',
                'Estoque Parado no FULL',
                itemIds,
                CAUA_ID,
                descMap
            );
        }

        // 7. Divergência de Preço
        if (result.pricingCheck.status === 'success' && result.pricingCheck.data?.length > 0) {
            const divergences = result.pricingCheck.data;
            const itemIds = divergences.map((d: any) => d.itemId);
            const descMap = new Map<string, string>();

            divergences.forEach((d: any) => {
                descMap.set(d.itemId,
                    `O preço do anúncio no Mercado Livre diverge do preço calculado no sistema.\n` +
                    `Preço no Sistema: R$ ${d.dbPrice.toFixed(2)}\n` +
                    `Preço Atual no ML: R$ ${d.mlPrice.toFixed(2)}\n` +
                    `Atenção: Se o item estiver em promoção, o robô considera o menor preço da promoção como o preço atual. Verifique se esta alteração foi planejada.`
                );
            });

            await this.handleErrorGroup(
                ownerId,
                mlUserId,
                listId,
                'PRICE_DIVERGENCE',
                'Preço Divergente do Calculado',
                itemIds,
                CAUA_ID,
                descMap
            );
        }
    }

    private static async handleErrorGroup(
        ownerId: string,
        mlUserId: string,
        listId: string,
        errorType: string,
        parentTaskName: string,
        itemIds: string[],
        responsibleId: number,
        descriptionsMap?: Map<string, string>
    ) {
        try {
            const allTasksInList = await ClickUpService.getAllTasksFromLists([listId]);
            const tasksByMlb = new Map<string, ClickUpTask>();
            allTasksInList.forEach(t => {
                const mlb = t.name.startsWith('MLB: ') ? t.name.replace('MLB: ', '') : null;
                if (mlb && t.parent) {
                    tasksByMlb.set(mlb, t);
                }
            });

            let parentTask = allTasksInList.find(t =>
                t.name.includes(parentTaskName) &&
                !['complete', 'closed', 'concluido'].includes(t.status?.status.toLowerCase() || '')
            );

            if (!parentTask) {
                const parentResult = await ClickUpService.createTask(listId, {
                    name: `[ROBÔ] ${parentTaskName}`,
                    description: `O robô identificou pendências de: ${parentTaskName}`,
                    assignees: [responsibleId]
                }, []);
                parentTask = parentResult.task;
            }

            if (!parentTask) return;

            const { data: existingTasks } = await supabase
                .from('ml_robot_tasks')
                .select('*')
                .eq('owner_id', ownerId)
                .eq('error_type', errorType);

            const dbTaskMap = new Map(existingTasks?.map(t => [t.mlb_id, t]));
            const newTasksToDb = [];
            const upDatedTasksToDb = [];
            const newAlertsToDb = [];

            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

            for (const mlbId of itemIds) {
                const dbEntry: any = dbTaskMap.get(mlbId);
                const clickupTask = tasksByMlb.get(mlbId);

                // 1. Verificação de Tarefa Aberta no ClickUp (Prioridade Máxima)
                if (clickupTask && !['complete', 'closed', 'concluido'].includes(clickupTask.status?.status.toLowerCase() || '')) {
                    console.log(`[Robot] Pulando ${mlbId} (${errorType}): Tarefa já está ABERTA no ClickUp.`);
                    continue;
                }

                // 2. Lógica de Soneca (7 dias) para tarefas Concluídas/Deletadas
                if (dbEntry) {
                    const lastUpdate = new Date(dbEntry.updated_at || dbEntry.created_at);
                    if (lastUpdate > sevenDaysAgo) {
                        console.log(`[Robot] Pulando ${mlbId} (${errorType}): Em período de SONECA (7 dias).`);
                        continue;
                    }
                }

                // Se chegou aqui, ou não existe no banco ou a soneca de 7 dias expirou ou a tarefa antiga foi concluída
                try {
                    const customDescription = descriptionsMap?.get(mlbId) || `Identificado pelo robô: ${parentTaskName}`;
                    const subResult = await ClickUpService.createTask(listId, {
                        name: `MLB: ${mlbId}`,
                        parent: parentTask.id,
                        assignees: [responsibleId],
                        description: customDescription
                    }, []);

                    if (subResult.task) {
                        if (!dbEntry) {
                            // Novo registro
                            newTasksToDb.push({
                                owner_id: ownerId,
                                ml_user_id: mlUserId,
                                mlb_id: mlbId,
                                error_type: errorType,
                                clickup_task_id: subResult.task.id,
                                last_status: subResult.task.status?.status || 'to do'
                            });
                        } else {
                            // Atualiza registro existente (reseta soneca)
                            upDatedTasksToDb.push({
                                id: dbEntry.id,
                                clickup_task_id: subResult.task.id,
                                last_status: subResult.task.status?.status || 'to do',
                                updated_at: new Date().toISOString()
                            });
                        }

                        newAlertsToDb.push({
                            owner_id: ownerId,
                            mlb_id: mlbId,
                            title: `Robô: ${parentTaskName}`,
                            message: customDescription,
                            type: 'warning'
                        });
                    }
                    await new Promise(r => setTimeout(r, 400));
                } catch (err) { }
            }

            if (newTasksToDb.length > 0) await supabase.from('ml_robot_tasks').insert(newTasksToDb);
            if (upDatedTasksToDb.length > 0) {
                for (const update of upDatedTasksToDb) {
                    await supabase.from('ml_robot_tasks').update(update).eq('id', update.id);
                }
            }
            if (newAlertsToDb.length > 0) await supabase.from('ml_robot_alerts').insert(newAlertsToDb);

        } catch (err: any) {
            console.error(`[RobotLogic] Erro no grupo ${errorType}:`, err.message);
        }
    }
}
