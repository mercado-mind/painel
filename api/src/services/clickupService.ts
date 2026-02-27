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

    static async createTask(listId: string, taskPayload: any, files: any[]) {
        try {
            console.log(`[ClickUpService] Creating task in list ${listId}`);

            // 1. Criar a tarefa
            const response = await axios.post(
                `https://api.clickup.com/api/v2/list/${listId}/task`,
                taskPayload,
                { headers: this.getHeaders() }
            );

            const taskData = response.data;
            const taskId = taskData.id;
            console.log(`[ClickUpService] Task created: ${taskId}`);

            // 2. Upload de arquivos
            if (files && files.length > 0) {
                console.log(`[ClickUpService] Uploading ${files.length} files...`);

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

                        await axios.post(
                            `https://api.clickup.com/api/v2/task/${taskId}/attachment`,
                            form,
                            { headers }
                        );
                        console.log(`[ClickUpService] File ${file.originalname} uploaded.`);
                    } catch (uploadError: any) {
                        console.error(`[ClickUpService] Error uploading file ${file.originalname}:`, uploadError.message);
                        // Não falha a tarefa inteira se um anexo falhar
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
            console.log(`[ClickUpService] Fetching folders for space ${spaceId}`);
            const response = await axios.get(
                `https://api.clickup.com/api/v2/space/${spaceId}/folder`,
                { headers: this.getHeaders() }
            );

            const folders = response.data.folders?.map((folder: any) => ({
                id: folder.id,
                name: folder.name,
                lists: folder.lists?.map((list: any) => ({
                    id: list.id,
                    name: list.name,
                })) || [],
            })) || [];

            return folders;
        } catch (error: any) {
            console.error("[ClickUpService] Error fetching folders:", error.message);
            throw new Error(`ClickUp API Error: ${error.message}`);
        }
    }

    static async getTasksFromList(listId: string, page: number = 0, dateCreatedGt?: number): Promise<ClickUpTask[]> {
        try {
            let url = `https://api.clickup.com/api/v2/list/${listId}/task?page=${page}&include_closed=true`;
            if (dateCreatedGt) {
                url += `&date_created_gt=${dateCreatedGt}`;
            }

            console.log(`[ClickUpService] Fetching tasks from list ${listId} page ${page}`);
            const response = await axios.get(url, { headers: this.getHeaders() });
            return response.data.tasks || [];
        } catch (error: any) {
            console.error(`[ClickUpService] Error fetching tasks for list ${listId}:`, error.response?.data || error.message);
            // If error (e.g. list not found), return empty to handle gracefully in bulk ops
            return [];
        }
    }

    static async getAllTasksFromLists(listIds: string[], dateCreatedGt?: number): Promise<ClickUpTask[]> {
        if (!listIds || listIds.length === 0) return [];

        console.log(`[ClickUpService] Fetching tasks for ${listIds.length} lists...`);
        const allTasks: ClickUpTask[] = [];

        // Parallel processing could be dangerous for rate limits, so we check one by one or in small batches
        // For now, sequential per list, parallel pagination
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
                    // Safety break to avoid infinite loops if API changes behavior
                    if (page > 50) {
                        console.warn(`[ClickUpService] Infinite loop safeguard for list ${listId}`);
                        hasMore = false;
                    }
                }
            }
        }

        console.log(`[ClickUpService] Total tasks fetched: ${allTasks.length}`);
        return allTasks;
    }

    static async getTask(taskId: string): Promise<ClickUpTask | null> {
        try {
            console.log(`[ClickUpService] Fetching task ${taskId}`);
            const response = await axios.get(
                `https://api.clickup.com/api/v2/task/${taskId}`,
                { headers: this.getHeaders() }
            );
            return response.data;
        } catch (error: any) {
            console.error(`[ClickUpService] Error fetching task ${taskId}:`, error.message);
            return null;
        }
    }

    static async postComment(taskId: string, comment: string, notifyAll: boolean = true) {
        try {
            console.log(`[ClickUpService] Posting comment to task ${taskId}`);
            await axios.post(
                `https://api.clickup.com/api/v2/task/${taskId}/comment`,
                {
                    comment_text: comment,
                    notify_all: notifyAll
                },
                { headers: this.getHeaders() }
            );
            return { success: true };
        } catch (error: any) {
            console.error(`[ClickUpService] Error posting comment to task ${taskId}:`, error.message);
            throw error;
        }
    }

    static async getFolderLists(folderId: string): Promise<any[]> {
        try {
            console.log(`[ClickUpService] Fetching lists for folder ${folderId}`);
            const response = await axios.get(
                `https://api.clickup.com/api/v2/folder/${folderId}/list`,
                { headers: this.getHeaders() }
            );
            return response.data.lists || [];
        } catch (error: any) {
            console.error(`[ClickUpService] Error fetching lists for folder ${folderId}:`, error.message);
            return [];
        }
    }
}
