import axios from "axios";
import FormData from "form-data";

export const CLICKUP_SPACE_ID = "90137342754"; // ID fixo conforme edge function original

export interface ClickUpTask {
    id: string;
    name: string;
    status?: { status: string; color: string };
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

    private static async requestWithRetry(fn: () => Promise<any>, retries = 3, delay = 2000): Promise<any> {
        try {
            return await fn();
        } catch (error: any) {
            if (error.response?.status === 429 && retries > 0) {
                console.warn(`[ClickUpService] Rate limit hit (429). Retrying in ${delay}ms...`);
                await new Promise(resolve => setTimeout(resolve, delay));
                return this.requestWithRetry(fn, retries - 1, delay * 2);
            }
            throw error;
        }
    }

    static async createTask(listId: string, taskPayload: any, files: any[]) {
        try {
            console.log(`[ClickUpService] Creating task in list ${listId}`);

            const response = await this.requestWithRetry(() => axios.post(
                `https://api.clickup.com/api/v2/list/${listId}/task`,
                taskPayload,
                { headers: this.getHeaders() }
            ));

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

    private static slimTask(task: any): ClickUpTask {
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
            date_done: task.date_done ?? null,
            assignees: (task.assignees || []).map((assignee: any) => ({
                username: assignee.username,
                email: assignee.email,
            })),
            custom_fields: (task.custom_fields || []).map((field: any) => ({
                name: field.name,
                value: field.value,
            })),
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
        const completed = tasks.filter((task: any) => {
            const status = task.status?.status?.toLowerCase();
            return status === "complete" ||
                status === "closed" ||
                status === "concluido" ||
                task.status?.type === "closed" ||
                task.date_done !== null;
        }).length;

        const anunciosCriados = tasks.filter((task: any) =>
            task.list?.name?.toLowerCase().includes("demanda anúncio") ||
            task.list?.name?.toLowerCase().includes("demanda anuncio")
        ).length * 3;

        const pesquisaFeita = tasks
            .filter((task: any) => this.isMarketResearchTask(task))
            .reduce((sum: number, task: any) => {
                const field = task.custom_fields?.find((f: any) => f.name === "Qntd de produto");
                return sum + (field?.value ? parseInt(field.value) : 0);
            }, 0);

        return {
            total: tasks.length,
            completed,
            open: tasks.length - completed,
            anunciosCriados,
            pesquisaFeita,
        };
    }

    static async getTasksFromList(listId: string, page: number = 0, dateCreatedGt?: number, tags?: string[]): Promise<ClickUpTask[]> {
        try {
            const params = new URLSearchParams({
                page: String(page),
                include_closed: "true",
                subtasks: "true",
            });
            if (dateCreatedGt) params.set("date_created_gt", String(dateCreatedGt));
            tags?.forEach((tag) => params.append("tags[]", tag));

            const url = `https://api.clickup.com/api/v2/list/${listId}/task?${params.toString()}`;

            const response = await this.requestWithRetry(() => axios.get(url, { headers: this.getHeaders() }));
            return response.data.tasks || [];
        } catch (error: any) {
            console.error(`[ClickUpService] Error fetching tasks list:`, error.message);
            return [];
        }
    }

    static async getAllTasksFromLists(listIds: string[], dateCreatedGt?: number, mode: ClickUpTaskMode = "all"): Promise<ClickUpTask[]> {
        if (!listIds || listIds.length === 0) return [];
        const allTasks: ClickUpTask[] = [];
        const tags = mode === "market_research" ? [MARKET_RESEARCH_TAG] : undefined;

        for (const listId of listIds) {
            let page = 0;
            let hasMore = true;
            while (hasMore) {
                const tasks = await this.getTasksFromList(listId, page, dateCreatedGt, tags);
                if (tasks.length === 0) {
                    hasMore = false;
                } else {
                    const filteredTasks = mode === "regular"
                        ? tasks.filter((task) => !this.isMarketResearchTask(task))
                        : tasks;
                    allTasks.push(...filteredTasks.map((task) => this.slimTask(task)));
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

                    tasksPage.push(this.slimTask(task));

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
            return null;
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
