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

    static async getTasksFromList(listId: string, page: number = 0, dateCreatedGt?: number): Promise<ClickUpTask[]> {
        try {
            let url = `https://api.clickup.com/api/v2/list/${listId}/task?page=${page}&include_closed=true&subtasks=true`;
            if (dateCreatedGt) url += `&date_created_gt=${dateCreatedGt}`;

            const response = await this.requestWithRetry(() => axios.get(url, { headers: this.getHeaders() }));
            return response.data.tasks || [];
        } catch (error: any) {
            console.error(`[ClickUpService] Error fetching tasks list:`, error.message);
            return [];
        }
    }

    static async getAllTasksFromLists(listIds: string[], dateCreatedGt?: number): Promise<ClickUpTask[]> {
        if (!listIds || listIds.length === 0) return [];
        const allTasks: ClickUpTask[] = [];

        for (const listId of listIds) {
            let page = 0;
            let hasMore = true;
            while (hasMore) {
                const tasks = await this.getTasksFromList(listId, page, dateCreatedGt);
                if (tasks.length === 0) {
                    hasMore = false;
                } else {
                    allTasks.push(...tasks);
                    page++;
                    if (page > 50) hasMore = false;
                }
            }
        }
        return allTasks;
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
