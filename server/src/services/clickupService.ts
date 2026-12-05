import axios from "axios";
import { portaoClickup } from "./clickupLimiter";
import FormData from "form-data";
import { DeliveryTypeKind, withDeliveryOption, withDeliveryType, withoutDeliveryType } from "../config/clickupDeliveryType";

export const CLICKUP_SPACE_ID = "90137342754"; // ID fixo conforme edge function original

export interface ClickUpTask {
    id: string;
    name: string;
    status?: { status: string; color: string; type?: string };
    date_created: string;
    url?: string;
    custom_fields: any[];
    [key: string]: any;
}

export type ClickUpTaskMode = "all" | "regular" | "market_research";

export const MARKET_RESEARCH_TAG = "pesquisa de mercado";

export interface ClickUpTasksPage {
    tasks: ClickUpTask[];
    page: number;
    limit: number;
    hasMore: boolean;
}

export class ClickUpService {
    private static membersCache: { expiresAt: number; members: any[] } | null = null;
    private static getHeaders() {
        const apiKey = process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, '').trim();
        if (!apiKey) {
            throw new Error("CHAVE_CLICKUP not configured");
        }
        return {
            Authorization: apiKey,
            "Content-Type": "application/json",
        };
    }

    /**
     * 429 do ClickUp (limite por minuto): espera até o limite renovar (cabeçalho X-RateLimit-Reset) e tenta de novo.
     * Antes eram 3 tentativas em ~14 s, menos que a janela de 1 minuto: a criação de tarefas do robô falhava.
     */
    private static async requestWithRetry(fn: () => Promise<any>, retries = 5, delay = 2000): Promise<any> {
        try {
            await portaoClickup.vaga();
            return await fn();
        } catch (error: any) {
            if (error.response?.status === 429 && retries > 0) {
                const reset = Number(error.response?.headers?.["x-ratelimit-reset"]);
                const untilReset = Number.isFinite(reset) && reset > 0 ? reset * 1000 - Date.now() + 500 : NaN;
                const wait = Math.min(65_000, Math.max(delay, Number.isFinite(untilReset) ? untilReset : delay));
                portaoClickup.pausar(Date.now() + wait); // todos os serviços esperam juntos
                console.warn(`[ClickUpService] Rate limit hit (429). Retrying in ${wait}ms...`);
                await new Promise(resolve => setTimeout(resolve, wait));
                return this.requestWithRetry(fn, retries - 1, Math.min(delay * 2, 32_000));
            }
            throw error;
        }
    }

    static async createTask(listId: string, taskPayload: any, files: any[], options: { deliveryType?: DeliveryTypeKind; deliveryOptionId?: string } = {}) {
        try {
            console.log(`[ClickUpService] Creating task in list ${listId}`);

            const post = (payload: any) => this.requestWithRetry(() => axios.post(
                `https://api.clickup.com/api/v2/list/${listId}/task`,
                payload,
                { headers: this.getHeaders() }
            ));

            let response;
            const delivery = options.deliveryType;
            if (delivery || options.deliveryOptionId) {
                // Caminho feliz: uma única chamada já com o "Tipo de entrega".
                try {
                    response = await post(options.deliveryOptionId ? withDeliveryOption(taskPayload, options.deliveryOptionId) : withDeliveryType(taskPayload, delivery!));
                } catch (error: any) {
                    const status = Number(error?.response?.status);
                    // Lista sem o campo (fora do espaço) → o ClickUp recusa com 4xx de
                    // validação. A tarefa não foi criada: recria sem o campo.
                    if (![400, 422].includes(status)) throw error;
                    console.warn(`[ClickUpService] Campo "Tipo de entrega" recusado na lista ${listId} (HTTP ${status}); criando a tarefa sem o campo.`);
                    response = await post(withoutDeliveryType(taskPayload));
                }
            } else {
                response = await post(taskPayload);
            }

            const taskData = response.data;
            const taskId = taskData.id;
            console.log(`[ClickUpService] Task created: ${taskId}`);

            if (files && files.length > 0) {
                for (const file of files) {
                    try {
                        const form = new FormData();
                        form.append("attachment", file.buffer, {
                            filename: file.originalname,
                            contentType: file.mimetype
                        });

                        const headers = {
                            Authorization: process.env.CHAVE_CLICKUP!,
                            ...form.getHeaders()
                        };

                        await this.requestWithRetry(() => axios.post(
                            `https://api.clickup.com/api/v2/task/${taskId}/attachment`,
                            form,
                            { headers }
                        ));
                    } catch (uploadError: any) {
                        console.error(`[ClickUpService] Error uploading file:`, uploadError.message);
                    }
                }
            }

            return { success: true, task: taskData };
        } catch (error: any) {
            console.error("[ClickUpService] Error creating task:", error.response?.data || error.message);
            throw new Error(`ClickUp API Error: ${JSON.stringify(error.response?.data) || error.message}`);
        }
    }

    /** Move a tarefa para um status (nome exato do status na lista). */
    static async updateTaskStatus(taskId: string, status: string) {
        return this.requestWithRetry(() => axios.put(
            `https://api.clickup.com/api/v2/task/${taskId}`,
            { status },
            { headers: this.getHeaders() }
        ));
    }

    /** Anexa um arquivo (buffer) a uma tarefa existente (mesmo endpoint usado no createTask). */
    static async attachBufferToTask(taskId: string, buffer: Buffer, filename: string, contentType = "image/png") {
        const form = new FormData();
        form.append("attachment", buffer, { filename, contentType });
        const headers = { Authorization: process.env.CHAVE_CLICKUP!, ...form.getHeaders() };
        return this.requestWithRetry(() => axios.post(
            `https://api.clickup.com/api/v2/task/${taskId}/attachment`,
            form,
            { headers }
        ));
    }

    static async getFolders(spaceId: string = CLICKUP_SPACE_ID) {
        try {
            const response = await this.requestWithRetry(() => axios.get(
                `https://api.clickup.com/api/v2/space/${spaceId}/folder`,
                { headers: this.getHeaders() }
            ));

            return response.data.folders?.map((folder: any) => ({
                id: folder.id,
                name: folder.name,
                lists: folder.lists?.map((list: any) => ({
                    id: list.id,
                    name: list.name,
                })) || [],
            })) || [];
        } catch (error: any) {
            throw new Error(`ClickUp API Error: ${error.message}`);
        }
    }

    private static isMarketResearchTask(task: any): boolean {
        return task.tags?.some((tag: any) => String(tag.name || "").toLowerCase().includes(MARKET_RESEARCH_TAG));
    }

    static normalizeTask(task: any): ClickUpTask {
        return {
            id: task.id,
            custom_id: task.custom_id ?? null,
            name: task.name,
            status: task.status ? {
                status: task.status.status,
                color: task.status.color,
                type: task.status.type,
            } : undefined,
            due_date: task.due_date ?? null,
            date_created: task.date_created,
            date_updated: task.date_updated ?? null,
            date_done: task.date_done ?? null,
            parent: task.parent ?? null,
            url: task.url ?? null,
            assignees: (task.assignees || []).map((assignee: any) => ({
                id: assignee.id ? String(assignee.id) : null,
                username: assignee.username,
                email: assignee.email,
            })),
            custom_fields: (task.custom_fields || []).map((field: any) => {
                const compact: any = { id: field.id, name: field.name, value: field.value };
                // Lista suspensa: o valor vem como orderindex; guarda também o option_id
                // resolvido pelas opções vivas do próprio campo (não depende de lista fixa).
                if (field.type === "drop_down" && field.value !== undefined && field.value !== null && field.value !== "") {
                    const option = (field.type_config?.options || []).find((item: any) =>
                        String(item?.id) === String(field.value) || Number(item?.orderindex) === Number(field.value));
                    if (option?.id) compact.option_id = String(option.id);
                }
                return compact;
            }),
            list: task.list ? {
                id: task.list.id,
                name: task.list.name,
            } : undefined,
            tags: (task.tags || []).map((tag: any) => ({
                name: tag.name,
                tag_fg: tag.tag_fg,
                tag_bg: tag.tag_bg,
            })),
        } as ClickUpTask;
    }

    static summarizeTasks(tasks: ClickUpTask[]) {
        // Subtarefas continuam disponíveis na listagem, mas os indicadores do
        // painel representam demandas principais e devem contabilizar apenas o pai.
        const parentTasks = tasks.filter((task: any) => !task.parent);
        const completed = parentTasks.filter((task: any) => {
            const status = task.status?.status?.toLowerCase();
            return status === "complete" ||
                status === "closed" ||
                status === "concluido" ||
                task.status?.type === "closed" ||
                task.date_done !== null;
        }).length;

        const anunciosCriados = parentTasks.filter((task: any) => {
            const listName = String(task.list?.name || "")
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .trim()
                .toLowerCase();
            return listName === "demanda anuncio";
        }).length * 3;

        const pesquisaFeita = parentTasks
            .filter((task: any) => this.isMarketResearchTask(task))
            .reduce((sum: number, task: any) => {
                const field = task.custom_fields?.find((f: any) => f.name === "Qntd de produto");
                return sum + (field?.value ? parseInt(field.value) : 0);
            }, 0);

        return {
            total: parentTasks.length,
            completed,
            open: parentTasks.length - completed,
            anunciosCriados,
            pesquisaFeita,
        };
    }

    static async getTasksFromList(
        listId: string,
        page: number = 0,
        dateCreatedGt?: number,
        tags?: string[],
        dateDoneGt?: number,
        dateDoneLt?: number,
        dateUpdatedGt?: number,
    ): Promise<ClickUpTask[]> {
        try {
            const params = new URLSearchParams({
                page: String(page),
                include_closed: "true",
                subtasks: "true",
            });
            if (dateCreatedGt) params.set("date_created_gt", String(dateCreatedGt));
            if (dateDoneGt) params.set("date_done_gt", String(dateDoneGt));
            if (dateDoneLt) params.set("date_done_lt", String(dateDoneLt));
            if (dateUpdatedGt) params.set("date_updated_gt", String(dateUpdatedGt));
            tags?.forEach((tag) => params.append("tags[]", tag));

            const url = `https://api.clickup.com/api/v2/list/${listId}/task?${params.toString()}`;

            const response = await this.requestWithRetry(() => axios.get(url, { headers: this.getHeaders() }));
            return response.data.tasks || [];
        } catch (error: any) {
            console.error(`[ClickUpService] Error fetching tasks list:`, error.message);
            throw error;
        }
    }

    private static isCompletedTask(task: any): boolean {
        const status = task.status?.status?.toLowerCase();
        return status === "complete" ||
            status === "closed" ||
            status === "concluido" ||
            task.status?.type === "closed" ||
            task.date_done !== null;
    }

    private static matchesReportType(task: any, reportType: "anuncio" | "gerais" | "todos"): boolean {
        if (reportType === "todos") return true;
        const listName = String(task.list?.name || "").toLowerCase();
        const isAdDemand = listName.includes("demanda anÃºncio") || listName.includes("demanda anuncio");
        const isGeneralDemand = listName.includes("gerais");
        if (reportType === "anuncio") return isAdDemand;
        return isGeneralDemand;
    }

    private static extractMlb(task: any): string | null {
        const text = `${task.name || ""} ${task.description || ""}`;
        const fullMatch = text.match(/\bMLB\d{6,}\b/i);
        if (fullMatch) return fullMatch[0].toUpperCase();
        const numericMatch = text.match(/\bMLB[:\s-]*(\d{6,})\b/i);
        return numericMatch ? `MLB${numericMatch[1]}` : null;
    }

    private static normalizeReportTypeName(value: string | null | undefined): string | null {
        if (!value) return null;
        const cleaned = String(value)
            .replace(/\[ROB[^\]]*\]/gi, "")
            .replace(/^ROB[^\w\d]*/gi, "")
            .trim();
        return cleaned || null;
    }

    static async getCompletedReportTasksFromLists(
        listIds: string[],
        dateDoneGt: number,
        dateDoneLt: number,
        reportType: "anuncio" | "gerais" | "todos" = "todos"
    ): Promise<ClickUpTask[]> {
        if (!listIds || listIds.length === 0) return [];
        const allTasks: ClickUpTask[] = [];

        for (const listId of listIds) {
            let page = 0;
            let hasMore = true;
            const parentNameCache = new Map<string, string | null>();
            while (hasMore) {
                const tasks = await this.getTasksFromList(listId, page, undefined, undefined, dateDoneGt, dateDoneLt);
                if (tasks.length === 0) {
                    hasMore = false;
                } else {
                    const filteredTasks = tasks.filter((task) => {
                        const doneAt = Number(task.date_done || 0);
                        return this.isCompletedTask(task) &&
                            doneAt >= dateDoneGt &&
                            doneAt <= dateDoneLt &&
                            this.matchesReportType(task, reportType);
                    });

                    for (const task of filteredTasks) {
                        const mlb = this.extractMlb(task);
                        let parentName: string | null = null;
                        if (task.parent) {
                            if (parentNameCache.has(task.parent)) {
                                parentName = parentNameCache.get(task.parent) || null;
                            } else {
                                const parentTask = await this.getTask(task.parent);
                                parentName = this.normalizeReportTypeName(parentTask?.name);
                                parentNameCache.set(task.parent, parentName);
                            }
                        }

                        allTasks.push({
                            ...this.normalizeTask(task),
                            report_type_name: parentName || this.normalizeReportTypeName(task.name) || task.name,
                            report_mlb: mlb,
                        } as ClickUpTask);
                    }
                    page++;
                    if (page > 50) hasMore = false;
                }
            }
        }

        return allTasks.sort((a: any, b: any) => Number(b.date_done || 0) - Number(a.date_done || 0));
    }

    static async getWorkspaceMembers(): Promise<Array<{ id: string; username: string; email: string | null; profilePicture: string | null }>> {
        if (this.membersCache && this.membersCache.expiresAt > Date.now()) return this.membersCache.members;
        const response = await this.requestWithRetry(() => axios.get(
            "https://api.clickup.com/api/v2/team",
            { headers: this.getHeaders() },
        ));
        const members = (response.data?.teams || []).flatMap((team: any) => team.members || []).map((member: any) => ({
            id: String(member.user?.id || ""),
            username: String(member.user?.username || member.user?.email || "Sem nome"),
            email: member.user?.email || null,
            profilePicture: member.user?.profilePicture || null,
        })).filter((member: any) => member.id);
        const unique: Array<{ id: string; username: string; email: string | null; profilePicture: string | null }> = [
            ...new Map<string, { id: string; username: string; email: string | null; profilePicture: string | null }>(
                members.map((member: any) => [member.id, member]),
            ).values(),
        ];
        this.membersCache = { members: unique, expiresAt: Date.now() + 60 * 60_000 };
        return unique;
    }

    static buildCompletedReportTasks(
        tasks: ClickUpTask[],
        dateDoneGt: number,
        dateDoneLt: number,
        reportType: "anuncio" | "gerais" | "todos" = "todos",
    ): ClickUpTask[] {
        const taskById = new Map(tasks.map((task) => [String(task.id), task]));
        return tasks
            .filter((task) => {
                const doneAt = Number(task.date_done || 0);
                return this.isCompletedTask(task) &&
                    doneAt >= dateDoneGt &&
                    doneAt <= dateDoneLt &&
                    this.matchesReportType(task, reportType);
            })
            .map((task) => {
                const parentTask = task.parent ? taskById.get(String(task.parent)) : undefined;
                return {
                    ...task,
                    report_type_name: this.normalizeReportTypeName(parentTask?.name) ||
                        this.normalizeReportTypeName(task.name) || task.name,
                    report_mlb: this.extractMlb(task),
                } as ClickUpTask;
            })
            .sort((a: any, b: any) => Number(b.date_done || 0) - Number(a.date_done || 0));
    }

    static async getAllTasksFromLists(
        listIds: string[],
        dateCreatedGt?: number,
        mode: ClickUpTaskMode = "all",
        dateUpdatedGt?: number,
    ): Promise<ClickUpTask[]> {
        if (!listIds || listIds.length === 0) return [];
        const allTasks: ClickUpTask[] = [];
        const tags = mode === "market_research" ? [MARKET_RESEARCH_TAG] : undefined;

        for (const listId of listIds) {
            let page = 0;
            let hasMore = true;
            while (hasMore) {
                const tasks = await this.getTasksFromList(listId, page, dateCreatedGt, tags, undefined, undefined, dateUpdatedGt);
                if (tasks.length === 0) {
                    hasMore = false;
                } else {
                    const filteredTasks = mode === "regular"
                        ? tasks.filter((task) => !this.isMarketResearchTask(task))
                        : tasks;
                    allTasks.push(...filteredTasks.map((task) => this.normalizeTask(task)));
                    page++;
                    if (page > 50) hasMore = false;
                }
            }
        }
        return allTasks;
    }

    static async getTasksPageFromLists(
        listIds: string[],
        dateCreatedGt?: number,
        mode: ClickUpTaskMode = "all",
        page: number = 0,
        limit: number = 100
    ): Promise<ClickUpTasksPage> {
        if (!listIds || listIds.length === 0) {
            return { tasks: [], page, limit, hasMore: false };
        }

        const safePage = Math.max(0, page);
        const safeLimit = Math.min(Math.max(1, limit), 100);
        const offset = safePage * safeLimit;
        const tasksPage: ClickUpTask[] = [];
        const tags = mode === "market_research" ? [MARKET_RESEARCH_TAG] : undefined;
        let skipped = 0;

        for (const listId of listIds) {
            let clickupPage = 0;
            let hasMoreInList = true;

            while (hasMoreInList) {
                const tasks = await this.getTasksFromList(listId, clickupPage, dateCreatedGt, tags);
                if (tasks.length === 0) {
                    hasMoreInList = false;
                    continue;
                }

                const filteredTasks = mode === "regular"
                    ? tasks.filter((task) => !this.isMarketResearchTask(task))
                    : tasks;

                for (const task of filteredTasks) {
                    if (skipped < offset) {
                        skipped++;
                        continue;
                    }

                    tasksPage.push(this.normalizeTask(task));

                    if (tasksPage.length > safeLimit) {
                        return {
                            tasks: tasksPage.slice(0, safeLimit),
                            page: safePage,
                            limit: safeLimit,
                            hasMore: true,
                        };
                    }
                }

                clickupPage++;
                if (clickupPage > 50) hasMoreInList = false;
            }
        }

        return {
            tasks: tasksPage,
            page: safePage,
            limit: safeLimit,
            hasMore: false,
        };
    }

    static async getTask(taskId: string): Promise<ClickUpTask | null> {
        try {
            const response = await this.requestWithRetry(() => axios.get(
                `https://api.clickup.com/api/v2/task/${taskId}`,
                { headers: this.getHeaders() }
            ));
            return response.data;
        } catch (error: any) {
            // Somente 404 significa que a tarefa realmente nao existe mais.
            // Erros transitorios precisam subir para o BullMQ aplicar retry.
            if (error?.response?.status === 404) return null;
            throw error;
        }
    }

    static async postComment(taskId: string, comment: string, notifyAll: boolean = true) {
        try {
            await this.requestWithRetry(() => axios.post(
                `https://api.clickup.com/api/v2/task/${taskId}/comment`,
                { comment_text: comment, notify_all: notifyAll },
                { headers: this.getHeaders() }
            ));
            return { success: true };
        } catch (error: any) {
            throw error;
        }
    }

    static async getFolderLists(folderId: string): Promise<any[]> {
        try {
            const response = await this.requestWithRetry(() => axios.get(
                `https://api.clickup.com/api/v2/folder/${folderId}/list`,
                { headers: this.getHeaders() }
            ));
            return response.data.lists || [];
        } catch (error: any) {
            return [];
        }
    }
}
