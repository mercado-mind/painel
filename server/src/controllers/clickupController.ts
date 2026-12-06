import { Request, Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { isActiveAdmin } from "../middlewares/requireAdmin";
import { ClickUpService } from "../services/clickupService";
import { ClickUpTaskStore } from "../services/clickupTaskStore";
import { ClickUpFolderStore } from "../services/clickupFolderStore";
import { isValidClickUpWebhook } from "../utils/clickupWebhookSecurity";
import { supabase } from "../config/supabase";
import { getMonthlyContractCycle } from "../utils/contractCycle";
import { ClickUpWebhookJobService } from "../services/clickupWebhookJobService";
import { AnuncioFlowJobService } from "../services/anuncioFlowJobService";
import { contaPorLista } from "../services/anuncioContas";
import { randomUUID } from "crypto";
import { OperationalControlService } from "../services/operationalControlService";
import { ClickUpComments, taskExistsInMirror } from "../services/clickupCommentRuntime";
import { addBusinessDaysSaoPaulo } from "../utils/businessDueDate";
import { ClickUpAssignmentSettingsService } from "../services/clickupAssignmentSettingsService";
import { parsePackageMeasurements } from "../utils/taskMeasurements";
import { ClientCommerceMetricsService, parseMetricsPeriod } from "../services/clientCommerceMetricsService";

function parseOperationalListKind(value: unknown): "anuncio" | "gerais" | undefined {
    const normalized = String(value || "").trim().toLowerCase();
    return normalized === "anuncio" || normalized === "gerais" ? normalized : undefined;
}

export class ClickUpController {
    async getClientCommerceMetrics(req: AuthenticatedRequest, res: Response) {
        try {
            if (req.user?.role !== "funcionario" && !isActiveAdmin(req.user)) return res.status(403).json({ error: "Acesso exclusivo para funcionários" });
            const mlUserId = String(req.query.ml_user_id || '').trim();
            const period = parseMetricsPeriod(req.query.from, req.query.to);
            return res.json(mlUserId
                ? await ClientCommerceMetricsService.dashboard(mlUserId, period)
                : await ClientCommerceMetricsService.dashboards(period));
        } catch (error: any) {
            console.error('[OperationalControl] Erro ao carregar métricas comerciais:', error);
            return res.status(error.status || 500).json({ error: error.message || 'Erro ao carregar métricas do cliente' });
        }
    }

    async getOperationalSummary(req: AuthenticatedRequest, res: Response) {
        try {
            // Admin também lê ("Conclusões ao longo do período" na Gestão operacional).
            if (req.user?.role !== "funcionario" && req.user?.role !== "admin") {
                return res.status(403).json({ error: "Acesso exclusivo para funcionários" });
            }

            const from = Number(req.query.from);
            const to = Number(req.query.to);
            const maxPeriod = 366 * 24 * 60 * 60 * 1000;
            if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to || to - from > maxPeriod) {
                return res.status(400).json({ error: "Período inválido. Selecione no máximo 366 dias." });
            }

            const assigneeId = req.query.assignee_id ? String(req.query.assignee_id) : undefined;
            const ownerId = req.query.owner_id ? String(req.query.owner_id) : undefined;
            const listKind = parseOperationalListKind(req.query.list_kind);
            const summary = await OperationalControlService.summary({ from, to, assigneeId, ownerId, listKind });
            return res.json(summary);
        } catch (error: any) {
            console.error("[OperationalControl] Erro ao gerar resumo:", error);
            return res.status(500).json({ error: error.message || "Erro ao carregar controle operacional" });
        }
    }

    async getOperationalRoutine(req: AuthenticatedRequest, res: Response) {
        try {
            // Admin também lê (Gestão operacional reutiliza a fila e os comentários).
            if (req.user?.role !== "funcionario" && req.user?.role !== "admin") {
                return res.status(403).json({ error: "Acesso exclusivo para funcionários" });
            }
            const assigneeId = req.query.assignee_id ? String(req.query.assignee_id) : undefined;
            const ownerId = req.query.owner_id ? String(req.query.owner_id) : undefined;
            const listKind = parseOperationalListKind(req.query.list_kind);
            return res.json(await OperationalControlService.routine({ assigneeId, ownerId, listKind }));
        } catch (error: any) {
            console.error("[OperationalControl] Erro ao montar rotina do dia:", error);
            return res.status(500).json({ error: error.message || "Erro ao carregar a rotina do dia" });
        }
    }

    async getTaskComments(req: AuthenticatedRequest, res: Response) {
        return this.respondTaskComments(req, res, false);
    }

    async refreshTaskComments(req: AuthenticatedRequest, res: Response) {
        return this.respondTaskComments(req, res, true);
    }

    private async respondTaskComments(req: AuthenticatedRequest, res: Response, force: boolean) {
        try {
            // Admin também lê (Gestão operacional reutiliza a fila e os comentários).
            if (req.user?.role !== "funcionario" && req.user?.role !== "admin") {
                return res.status(403).json({ error: "Acesso exclusivo para funcionários" });
            }
            const taskId = String(req.params.taskId || "").trim();
            if (!/^[A-Za-z0-9_-]{1,64}$/.test(taskId)) return res.status(400).json({ error: "Tarefa inválida" });
            if (!await taskExistsInMirror(taskId)) return res.status(404).json({ error: "Tarefa não encontrada" });
            const result = await ClickUpComments.getComments(taskId, { force });
            // Nunca registrar o texto dos comentários em log.
            console.log(`[TaskComments] ${taskId}: ${result.comments.length} comentários (${result.source}, ${result.status}${force ? ", atualização" : ""}).`);
            return res.json(result);
        } catch (error: any) {
            console.error("[TaskComments] Erro ao carregar comentários:", error?.message || error);
            return res.json({
                taskId: String(req.params.taskId || ""),
                status: "loading",
                message: "Comentários carregando, tente em instantes.",
                checkedAt: null,
                source: "database",
                comments: [],
            });
        }
    }

    async getOperationalClientAnalysis(req: AuthenticatedRequest, res: Response) {
        try {
            if (req.user?.role !== "funcionario") {
                return res.status(403).json({ error: "Acesso exclusivo para funcionários" });
            }
            return res.json(await OperationalControlService.clientAnalysis());
        } catch (error: any) {
            console.error("[OperationalControl] Erro ao analisar clientes:", error);
            return res.status(500).json({ error: error.message || "Erro ao analisar limites dos clientes" });
        }
    }

    async getAssignmentSettings(req: AuthenticatedRequest, res: Response) {
        try {
            if (req.user?.role !== "funcionario") return res.status(403).json({ error: "Acesso exclusivo para funcionários" });
            return res.json(await ClickUpAssignmentSettingsService.getConfiguration());
        } catch (error: any) {
            console.error("[ClickUpSettings] Erro ao carregar configurações:", error);
            return res.status(500).json({ error: error.message || "Erro ao carregar responsáveis" });
        }
    }

    async updateAssignmentSettings(req: AuthenticatedRequest, res: Response) {
        try {
            if (req.user?.role !== "funcionario") return res.status(403).json({ error: "Acesso exclusivo para funcionários" });
            return res.json(await ClickUpAssignmentSettingsService.save(req.body?.assignments || {}, req.user!.id));
        } catch (error: any) {
            console.error("[ClickUpSettings] Erro ao salvar configurações:", error);
            return res.status(400).json({ error: error.message || "Erro ao salvar responsáveis" });
        }
    }

    private getCurrentCycle(clientData: any) {
        return getMonthlyContractCycle(clientData?.data_inicio);
    }

    private async resolveClientListIds(req: AuthenticatedRequest, requestedOwnerId?: string): Promise<{ listIds: string[]; clientData: any | null }> {
        const userId = req.user!.id;
        const { data: roleData } = await supabase
            .from('user_roles')
            .select('role, linked_owner_id')
            .eq('user_id', userId)
            .single();

        const role = roleData?.role || req.user?.role;
        const isStaff = role === 'admin' || role === 'funcionario' || role === 'aluno_white_label';
        const ownerId = isStaff
            ? requestedOwnerId
            : (role === 'cliente_white_label' ? userId : (roleData?.linked_owner_id || userId));

        if (!ownerId) {
            return { listIds: [], clientData: null };
        }

        const { data: clientData, error } = await supabase
            .from('ml_tokens')
            .select('owner_id, client_name, list_id, anuncios, pesquisa_mercado, data_inicio, data_conclusao, format_contrat, plano')
            .eq('owner_id', ownerId)
            .maybeSingle();

        if (error || !clientData?.list_id) {
            return { listIds: [], clientData: clientData || null };
        }

        await ClickUpFolderStore.ensureSeeded();
        const clientFolder = await ClickUpFolderStore.ensureFolderSeeded(String(clientData.list_id));
        const listIds = clientFolder?.lists?.map((list: any) => list.id).filter(Boolean) || [];

        return { listIds, clientData };
    }

    /**
     * GET /api/clickup/folders
     * Busca pastas do espaço configurado
     */
    async getFolders(req: AuthenticatedRequest, res: Response) {
        try {
            const requestedOwnerId = typeof req.query.owner_id === 'string' ? req.query.owner_id : undefined;
            if (requestedOwnerId) {
                const { clientData } = await this.resolveClientListIds(req, requestedOwnerId);
                if (!clientData?.list_id) return res.json({ folders: [], source: "database" });
                const folder = await ClickUpFolderStore.ensureFolderSeeded(String(clientData.list_id));
                return res.json({ folders: folder ? [folder] : [], source: "database" });
            }
            const { folders, wasSeeded } = await ClickUpFolderStore.getSeededFolders();
            return res.json({ folders, source: wasSeeded ? "database" : "clickup_initial_sync" });
        } catch (error: any) {
            console.error("[ClickUpController] Erro ao buscar pastas:", error);
            return res.status(500).json({ error: error.message || "Erro ao buscar pastas do ClickUp" });
        }
    }

    /**
     * POST /api/clickup/tasks
     * Busca tarefas de múltiplas listas (substitui clickup-get-tasks)
     * Body: { listIds: string[], date_created_gt?: number }
     */
    async getTasks(req: AuthenticatedRequest, res: Response) {
        try {
            const body = req.body as {
                listIds?: string[];
                date_created_gt?: number;
                date_created_lt?: number;
                mode?: "all" | "regular" | "market_research";
                owner_id?: string;
                page?: number;
                limit?: number;
            };
            const { date_created_gt, date_created_lt } = body;
            let listIds = body.listIds || [];

            // Com owner_id, o backend sempre resolve as listas autorizadas daquele
            // cliente. Nunca confia em uma coleção ampla enviada pelo navegador.
            if (body.owner_id || !listIds.length || req.user?.role === 'cliente' || req.user?.role === 'cliente_saas' || req.user?.role === 'cliente_white_label') {
                const resolved = await this.resolveClientListIds(req, body.owner_id);
                listIds = resolved.listIds;
            }

            if (!listIds || !Array.isArray(listIds) || listIds.length === 0) {
                return res.status(400).json({ error: "listIds array is required" });
            }

            const wasSeeded = await ClickUpTaskStore.ensureListsSeeded(listIds);

            const paginated = typeof body.page === "number" || typeof body.limit === "number";
            const result = await ClickUpTaskStore.getTasks(
                listIds,
                date_created_gt,
                date_created_lt,
                body.mode || "all",
                paginated ? Number(body.page || 0) : undefined,
                paginated ? Number(body.limit || 100) : undefined,
            );
            return res.json({
                tasks: result.tasks,
                source: wasSeeded ? "database" : "clickup_initial_sync",
                ...(paginated ? {
                    pagination: {
                        page: Number(body.page || 0),
                        limit: Math.min(Math.max(1, Number(body.limit || 100)), 100),
                        hasMore: result.hasMore,
                    },
                } : {}),
            });
        } catch (error: any) {
            console.error("[ClickUpController] Erro ao buscar tarefas:", error);
            return res.status(500).json({ error: error.message || "Erro ao buscar tarefas do ClickUp" });
        }
    }

    /** Retorna uma unica tarefa do read model, sem consultar o ClickUp. */
    async getTask(req: AuthenticatedRequest, res: Response) {
        try {
            const body = req.body as { task_id?: string; owner_id?: string };
            if (!body.task_id) return res.status(400).json({ error: "task_id is required" });

            const role = req.user?.role;
            const isStaff = role === "admin" || role === "funcionario";
            let allowedListIds: string[] | undefined;
            if (!isStaff || (body.owner_id && body.owner_id !== "todos")) {
                allowedListIds = (await this.resolveClientListIds(req, body.owner_id)).listIds;
            }

            const task = await ClickUpTaskStore.getTaskById(String(body.task_id), allowedListIds);
            if (!task) return res.status(404).json({ error: "Task not found" });
            return res.json({ task, source: "database" });
        } catch (error: any) {
            console.error("[ClickUpController] Erro ao buscar tarefa no banco:", error);
            return res.status(500).json({ error: error.message || "Erro ao buscar tarefa" });
        }
    }

    /**
     * POST /api/clickup/tasks-summary
     * Retorna apenas contadores das tarefas do cliente/owner informado.
     */
    async getTasksSummary(req: AuthenticatedRequest, res: Response) {
        try {
            const body = req.body as {
                owner_id?: string;
                date_created_gt?: number;
                date_created_lt?: number;
                scope?: "cycle" | "all";
            };
            const { listIds, clientData } = await this.resolveClientListIds(req, body.owner_id);

            if (!listIds.length) {
                return res.json({
                    summary: { total: 0, completed: 0, open: 0, anunciosCriados: 0, pesquisaFeita: 0 },
                    clientData,
                });
            }

            const wasSeeded = await ClickUpTaskStore.ensureListsSeeded(listIds);
            const cycle = body.scope === "all" ? null : this.getCurrentCycle(clientData);
            const dateCreatedGt = body.date_created_gt ?? cycle?.startTimestamp;
            const dateCreatedLt = body.date_created_lt ?? cycle?.endTimestamp;
            const tasks = await ClickUpTaskStore.getParentTasksForSummary(listIds, dateCreatedGt, dateCreatedLt);
            const summary = ClickUpService.summarizeTasks(tasks);
            return res.json({ summary, clientData, source: wasSeeded ? "database" : "clickup_initial_sync" });
        } catch (error: any) {
            console.error("[ClickUpController] Erro ao resumir tarefas:", error);
            return res.status(500).json({ error: error.message || "Erro ao resumir tarefas do ClickUp" });
        }
    }

    /**
     * POST /api/clickup/report-tasks
     * Retorna tarefas concluÃ­das no perÃ­odo informado para gerar relatÃ³rio.
     */
    async getReportTasks(req: AuthenticatedRequest, res: Response) {
        try {
            const body = req.body as {
                owner_id?: string;
                date_done_gte?: number;
                date_done_lte?: number;
                report_type?: "anuncio" | "gerais" | "todos";
            };

            if (!body.date_done_gte || !body.date_done_lte) {
                return res.status(400).json({ error: "PerÃ­odo do relatÃ³rio Ã© obrigatÃ³rio" });
            }

            const userRole = req.user?.role;
            if (!["admin", "funcionario", "cliente", "cliente_saas"].includes(String(userRole))) {
                return res.status(403).json({ error: "Sem permissÃ£o para gerar relatÃ³rios de tarefas" });
            }

            let listIds: string[] = [];
            let clientData: any = null;
            const reportType = body.report_type || "todos";

            if ((userRole === "admin" || userRole === "funcionario") && body.owner_id === "todos") {
                const { data: accounts, error } = await supabase
                    .from("ml_tokens")
                    .select("owner_id, client_name, list_id")
                    .not("list_id", "is", null);

                if (error) throw error;

                const { folders } = await ClickUpFolderStore.getSeededFolders();
                const listIdSet = new Set<string>();
                for (const account of accounts || []) {
                    const folder = folders.find((folder: any) => folder.id === account.list_id);
                    folder?.lists?.forEach((list: any) => {
                        if (list.id) listIdSet.add(list.id);
                    });
                }
                listIds = Array.from(listIdSet);
                clientData = { client_name: "Todos os Clientes" };
            } else {
                const resolved = await this.resolveClientListIds(req, body.owner_id);
                listIds = resolved.listIds;
                clientData = resolved.clientData;
            }

            if (!listIds.length) {
                return res.json({ tasks: [], clientData, summary: { total: 0, anuncios: 0, gerais: 0 } });
            }

            const wasSeeded = await ClickUpTaskStore.ensureListsSeeded(listIds);
            const cached = await ClickUpTaskStore.getTasks(listIds, undefined, undefined, "all");
            const tasks = ClickUpService.buildCompletedReportTasks(
                cached.tasks,
                Number(body.date_done_gte),
                Number(body.date_done_lte),
                reportType
            );

            const taskIds = tasks.map((task: any) => task.id).filter(Boolean);
            const taskMlbs = tasks.map((task: any) => task.report_mlb).filter(Boolean);
            if (taskIds.length || taskMlbs.length) {
                const robotTasksByClickupId = taskIds.length
                    ? await supabase
                        .from("ml_robot_tasks")
                        .select("clickup_task_id, error_type, mlb_id, updated_at")
                        .in("clickup_task_id", taskIds)
                    : { data: [], error: null };

                const robotTasksByMlb = taskMlbs.length
                    ? await supabase
                        .from("ml_robot_tasks")
                        .select("clickup_task_id, error_type, mlb_id, updated_at")
                        .in("mlb_id", taskMlbs)
                    : { data: [], error: null };

                if (robotTasksByClickupId.error) throw robotTasksByClickupId.error;
                if (robotTasksByMlb.error) throw robotTasksByMlb.error;

                const robotTaskMap = new Map((robotTasksByClickupId.data || []).map((task: any) => [task.clickup_task_id, task]));
                const robotTaskByMlbMap = new Map<string, any>();
                (robotTasksByMlb.data || [])
                    .sort((a: any, b: any) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime())
                    .forEach((task: any) => {
                        if (!robotTaskByMlbMap.has(task.mlb_id)) {
                            robotTaskByMlbMap.set(task.mlb_id, task);
                        }
                    });
                tasks.forEach((task: any) => {
                    const robotTask = robotTaskMap.get(task.id) || robotTaskByMlbMap.get(task.report_mlb);
                    if (robotTask?.error_type) {
                        task.report_type_name = robotTask.error_type;
                    }
                    if (robotTask?.mlb_id) {
                        task.report_mlb = robotTask.mlb_id.startsWith("MLB")
                            ? robotTask.mlb_id
                            : `MLB${robotTask.mlb_id}`;
                    }
                });
            }

            const summary = {
                total: tasks.length,
                anuncios: tasks.filter((task: any) => {
                    const listName = String(task.list?.name || "").toLowerCase();
                    return listName.includes("demanda anÃºncio") || listName.includes("demanda anuncio");
                }).length,
                gerais: tasks.filter((task: any) => String(task.list?.name || "").toLowerCase().includes("gerais")).length,
            };

            return res.json({ tasks, clientData, summary, source: wasSeeded ? "database" : "clickup_initial_sync" });
        } catch (error: any) {
            console.error("[ClickUpController] Erro ao gerar relatÃ³rio de tarefas:", error);
            return res.status(500).json({ error: error.message || "Erro ao gerar relatÃ³rio de tarefas" });
        }
    }

    /** Dias úteis a partir de agora, mantendo o horário; dia da semana pelo fuso de São Paulo. */
    private addBusinessDays(days: number): number {
        return addBusinessDaysSaoPaulo(Date.now(), days);
    }

    async createTask(req: AuthenticatedRequest, res: Response) {
        try {
            const files = (req.files as any) || []; // Type assertion for Multer files
            const body = req.body;
            const assignments = await ClickUpAssignmentSettingsService.getAssignments();

            const {
                listId,
                name,
                description,
                tempoGarantia,
                flexAtivo,
                linkReferencia,
                precoCusto,
                qntdEstoque,
                altura,
                peso,
                largura,
                comprimento,
                owner_id,
                fichaTecnica,
                categoriaId,
                categoriaPath
            } = body;

            if (!listId || !name) {
                return res.status(400).json({ error: "listId e name são obrigatórios" });
            }
            const rawPackageMeasurements = { altura, peso, largura, comprimento };
            const hasPackageMeasurements = Object.values(rawPackageMeasurements)
                .some(value => String(value ?? '').trim().length > 0);
            const packageMeasurements = parsePackageMeasurements(rawPackageMeasurements);
            if (hasPackageMeasurements && !packageMeasurements) {
                return res.status(400).json({ error: "Altura, peso, largura e comprimento devem ser informados com valores maiores que zero." });
            }

            // 1. Buscar nome do cliente para o prefixo
            let clientPrefix = "";
            if (owner_id) {
                const { data: accounts } = await supabase
                    .from('ml_tokens')
                    .select('client_name')
                    .or(`owner_id.eq."${owner_id}",id.eq."${owner_id}"`);

                if (accounts && accounts.length > 0 && accounts[0].client_name) {
                    clientPrefix = `${accounts[0].client_name} - `;
                }
            }

            // 2. Calcular Vencimentos (dias úteis contados no fuso de São Paulo)
            const due3Days = this.addBusinessDays(3);
            const due5Days = this.addBusinessDays(5);

            // 3. Construir custom fields
            const customFields = [];

            if (tempoGarantia) {
                customFields.push({
                    id: "45fcb573-2f79-48dd-bda7-b29744307c06",
                    value: parseFloat(tempoGarantia) || 0
                });
            }

            if (flexAtivo) {
                customFields.push({
                    id: "a8dfed35-bf6d-43ce-bc09-efda55dfaf6c",
                    value: flexAtivo
                });
            }

            if (linkReferencia) {
                customFields.push({
                    id: "674ea73e-0def-420c-9e34-716af2e090bc",
                    value: linkReferencia
                });
            }

            if (precoCusto) {
                customFields.push({
                    id: "f0be75f1-6568-44a0-9ae2-aaa8e7ea8650",
                    value: parseFloat(precoCusto) || 0
                });
            }

            if (qntdEstoque) {
                customFields.push({
                    id: "2e6732d5-c3a7-4533-9e22-86ea81548bcd",
                    value: parseFloat(qntdEstoque) || 0
                });
            }

            // Bloco da ficha técnica para a automação (o próximo agente de IA lê daqui).
            // Vai legível (id do atributo + nome + valor + value_id) e também em JSON para parsing.
            let fichaBlock = "";
            try {
                const ficha = fichaTecnica ? JSON.parse(String(fichaTecnica)) : null;
                const itens: any[] = Array.isArray(ficha) ? ficha : (Array.isArray(ficha?.attributes) ? ficha.attributes : []);
                if (itens.length > 0 || categoriaId) {
                    const linhas = itens.map((f: any) =>
                        `- ${f?.name ?? ""} [id=${f?.id ?? ""}]: ${f?.value ?? ""}${f?.valueId ? ` [value_id=${f.valueId}]` : ""}`
                    );
                    // No JSON (que vira o payload do ML) só entram atributos com valor real:
                    // "Não se aplica" e vazios ficam de fora para não serem enviados ao ML.
                    const attrsValidos = itens.filter((f: any) => {
                        const v = String(f?.value ?? "").trim();
                        return v && v.toLowerCase() !== "não se aplica";
                    });
                    // Estoque informado pelo cliente → vai no JSON para a automação publicar
                    // com a quantidade certa (sem isto, a Fase 2 caía no default de 1).
                    const estoqueNum = qntdEstoque != null && String(qntdEstoque).trim() !== ""
                        ? Math.trunc(Number(qntdEstoque))
                        : null;
                    const jsonPayload = JSON.stringify({
                        category_id: categoriaId ?? null,
                        category_path: categoriaPath ?? null,
                        available_quantity: Number.isFinite(estoqueNum as number) && (estoqueNum as number) > 0 ? estoqueNum : null,
                        attributes: attrsValidos.map((f: any) => ({ id: f?.id ?? null, name: f?.name ?? null, value_name: f?.value ?? null, value_id: f?.valueId ?? null })),
                    });
                    fichaBlock = [
                        "🧩 Ficha técnica (para automação)",
                        categoriaId ? `Categoria: ${categoriaPath || ""} (${categoriaId})` : "",
                        ...linhas,
                        "",
                        "<!-- FICHA_JSON",
                        jsonPayload,
                        "FICHA_JSON -->",
                    ].filter(Boolean).join("\n");
                }
            } catch (e) {
                console.warn("[ClickUpController] fichaTecnica inválida, ignorando bloco:", (e as Error).message);
            }

            const taskPayload: any = {
                name: `${clientPrefix}${name}`,
                description: [
                    description || "",
                    ...(packageMeasurements ? [
                        "📦 Dimensões da embalagem",
                        `Altura: ${packageMeasurements.altura} cm`,
                        `Largura: ${packageMeasurements.largura} cm`,
                        `Comprimento: ${packageMeasurements.comprimento} cm`,
                        `Peso: ${packageMeasurements.peso} kg`,
                    ] : []),
                    ...(fichaBlock ? ["", fichaBlock] : []),
                ].filter(Boolean).join("\n"),
                assignees: ClickUpAssignmentSettingsService.asNumbers(assignments, "ad_parent"),
                due_date: due5Days
            };

            if (customFields.length > 0) {
                taskPayload.custom_fields = customFields;
            }

            // Criar Tarefa Pai (com arquivos), já com "Tipo de entrega" = Criação de anúncio
            const result = await ClickUpService.createTask(listId, taskPayload, files, { deliveryType: "adCreation" });
            const parentTaskId = result.task.id;

            // [Fase 1] Gatilho do fluxo de anúncio — só para listas liberadas (ver AUTOMACAO_CONTAS).
            // Enfileira a geração de imagem (BullMQ) e segue; o worker roda o trabalho pesado.
            const contaAutomacao = contaPorLista(listId);
            if (contaAutomacao) {
                void AnuncioFlowJobService.enqueue({
                    taskId: parentTaskId,
                    listId,
                    traceId: randomUUID(),
                    userId: req.user?.id ?? null,
                    ownerId: contaAutomacao.ownerId,
                }).catch((e: any) => console.error("[ClickUpController] falha ao enfileirar anuncio-flow:", e?.message));
            }

            // 4. Criar Subtarefas (sem arquivos)
            // Subtarefa 1: Imagem (3 dias)
            await ClickUpService.createTask(listId, {
                name: "Criação de imagem",
                parent: parentTaskId,
                due_date: due3Days,
                assignees: ClickUpAssignmentSettingsService.asNumbers(assignments, "ad_image")
            }, [], { deliveryType: "imageGeneration" });

            // Subtarefa 2: Anúncio (5 dias)
            await ClickUpService.createTask(listId, {
                name: "Criação de anúncio",
                parent: parentTaskId,
                due_date: due5Days,
                assignees: ClickUpAssignmentSettingsService.asNumbers(assignments, "ad_creation")
            }, [], { deliveryType: "adCreation" });

            return res.json(result);

        } catch (error: any) {
            console.error("[ClickUpController] Erro create task:", error);
            return res.status(500).json({ error: error.message || "Erro ao criar tarefa" });
        }
    }

    async createGeneralTask(req: AuthenticatedRequest, res: Response) {
        try {
            
            const files = (req.files as any) || [];
            const { listId, name, description, owner_id } = req.body;
            const assignments = await ClickUpAssignmentSettingsService.getAssignments();
            

            if (!listId || !name) {
                
                return res.status(400).json({ error: "listId e name são obrigatórios" });
            }

            // 1. Buscar nome do cliente para o prefixo
            let clientPrefix = "";
            if (owner_id) {
                const { data: accounts } = await supabase
                    .from('ml_tokens')
                    .select('client_name')
                    .or(`owner_id.eq."${owner_id}",id.eq."${owner_id}"`);

                if (accounts && accounts.length > 0 && accounts[0].client_name) {
                    clientPrefix = `${accounts[0].client_name} - `;
                }
            }

            // 2. Calcular Due Date (3 dias úteis para frente)
            const dueDate = new Date();
            let addedDays = 0;
            while (addedDays < 3) {
                dueDate.setDate(dueDate.getDate() + 1);
                // 0 = Domingo, 6 = Sábado. Se não for FDS, conta como dia útil.
                if (dueDate.getDay() !== 0 && dueDate.getDay() !== 6) {
                    addedDays++;
                }
            }

            // Transformar em timestamp milissegundos (formato ClickUp)
            const dueTimestamp = dueDate.getTime();

            const taskPayload: any = {
                name: `${clientPrefix}${name}`,
                description: description || "",
                assignees: ClickUpAssignmentSettingsService.asNumbers(assignments, "general"),
                due_date: dueTimestamp,
                // Sem tags conforme solicitado
            };

            const result = await ClickUpService.createTask(listId, taskPayload, files);
            
            return res.json(result);

        } catch (error: any) {
            console.error("[ClickUpController] Erro create general task:", error);
            return res.status(500).json({ error: error.message || "Erro ao criar demanda geral" });
        }
    }

    async createMarketResearchTask(req: AuthenticatedRequest, res: Response) {
        try {
            const files = (req.files as any) || [];
            const body = req.body;
            const assignments = await ClickUpAssignmentSettingsService.getAssignments();

            const {
                listId,
                name,
                description,
                researchType,
                quantidade,
                linkReferencia,
                precoCusto,
                owner_id
            } = body;

            if (!listId || !name || !researchType) {
                return res.status(400).json({ error: "listId, name e researchType são obrigatórios" });
            }

            // 1. Buscar nome do cliente para o prefixo (Cliente)
            let clientPrefix = "";
            if (owner_id) {
                const { data: accounts } = await supabase
                    .from('ml_tokens')
                    .select('client_name')
                    .or(`owner_id.eq."${owner_id}",id.eq."${owner_id}"`);

                if (accounts && accounts.length > 0 && accounts[0].client_name) {
                    clientPrefix = `${accounts[0].client_name} - `;
                }
            }

            // 2. Calcular Due Date (Sempre na próxima sexta-feira)
            const dueDate = new Date();
            // Começamos a contar a partir de amanhã para que, se hoje for sexta, a entrega seja na próxima semana
            dueDate.setDate(dueDate.getDate() + 1);
            while (dueDate.getDay() !== 5) { // 5 = Sexta-feira
                dueDate.setDate(dueDate.getDate() + 1);
            }
            const dueTimestamp = dueDate.getTime();

            const customFields = [];

            if (researchType === "catalogo") {
                if (quantidade) customFields.push({ id: "44b1a5e1-16a8-4281-8d77-eb239c189794", value: parseFloat(quantidade) || 0 });
                customFields.push({ id: "a1e61181-a880-453f-93bf-7fd6395b57db", value: 0 }); // Dropdown index 0
            } else if (researchType === "individual") {
                if (linkReferencia) customFields.push({ id: "674ea73e-0def-420c-9e34-716af2e090bc", value: linkReferencia });
                if (precoCusto) customFields.push({ id: "f0be75f1-6568-44a0-9ae2-aaa8e7ea8650", value: parseFloat(precoCusto) || 0 });
                customFields.push({ id: "a0698bcd-d00f-4f9e-95bc-21bf7bbd97e1", value: 0 }); // Dropdown index 0
            } else if (researchType === "marca") {
                if (linkReferencia) customFields.push({ id: "674ea73e-0def-420c-9e34-716af2e090bc", value: linkReferencia });
                customFields.push({ id: "989d61f4-6bab-4f5f-ae3e-c517e3dccd5e", value: 0 }); // Dropdown index 0
            }

            const taskPayload: any = {
                name: `${clientPrefix}${name}`,
                description: description || "",
                due_date: dueTimestamp,
                assignees: ClickUpAssignmentSettingsService.asNumbers(assignments, "market_research"),
                tags: ["pesquisa de mercado"],
            };

            if (customFields.length > 0) {
                taskPayload.custom_fields = customFields;
            }

            // Upload somente se for catalogo, conforme regra original
            const filesToUpload = (researchType === "catalogo") ? files : [];

            // "Tipo de entrega" = Pesquisa de mercado
            const result = await ClickUpService.createTask(listId, taskPayload, filesToUpload, { deliveryType: "marketResearch" });
            return res.json(result);

        } catch (error: any) {
            console.error("Erro create market research:", error);
            return res.status(500).json({ error: error.message || "Erro ao criar pesquisa de mercado" });
        }
    }

    async handleWebhook(req: Request, res: Response) {
        try {
            if (!isValidClickUpWebhook(req)) return res.status(401).json({ error: "Invalid webhook signature" });
            const payload = req.body;
            await ClickUpWebhookJobService.enqueue(payload);
            return res.json({ success: true, queued: true });
        } catch (error: any) {
            console.error("[ClickUpController] Erro no webhook:", error);
            return res.status(500).json({ error: error.message || "Erro ao processar webhook" });
        }
    }
}
