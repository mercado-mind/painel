import axios from "axios";
import FormData from "form-data";
import { CLICKUP_SPACE_ID } from "./clickupService";
import { withRetry } from "../utils/retry";

interface UploadedLogo { buffer: Buffer; originalname: string; mimetype: string; }
export interface ClickUpTaskPayload { name: string; description?: string; assignees?: number[]; parent?: string; status?: string; }
export interface OnboardingClickUpTask { id: string; name?: string; description?: string; }

export class ClientOnboardingClickUpService {
    private static nextMutationAt = 0;

    private static async waitForMutationSlot() {
        const now = Date.now();
        const waitMs = Math.max(0, this.nextMutationAt - now);
        this.nextMutationAt = Math.max(now, this.nextMutationAt) + 700;
        if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    }

    private static getApiKey() {
        const apiKey = process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, "").trim();
        if (!apiKey) throw new Error("CHAVE_CLICKUP not configured");
        return apiKey;
    }

    private static jsonHeaders() {
        return { Authorization: this.getApiKey(), "Content-Type": "application/json" };
    }

    static async createFolder(name: string) {
        return withRetry(async () => {
            await this.waitForMutationSlot();
            const response = await axios.post(`https://api.clickup.com/api/v2/space/${CLICKUP_SPACE_ID}/folder`, { name }, { headers: this.jsonHeaders() });
            return response.data;
        }, { label: "ClickUp create folder" });
    }

    static async createList(folderId: string, name: string) {
        return withRetry(async () => {
            await this.waitForMutationSlot();
            const response = await axios.post(`https://api.clickup.com/api/v2/folder/${folderId}/list`, { name }, { headers: this.jsonHeaders() });
            return response.data;
        }, { label: `ClickUp create list ${name}` });
    }

    /**
     * Status próprios da lista (em vez de herdar os do espaço). Lista recém-criada, sem tarefas: não precisa remapear.
     * PUT /list/{id} com override_statuses + statuses (mesmo recurso que a edição de lista do ClickUp usa).
     */
    static async setListStatuses(listId: string, statuses: ReadonlyArray<{ status: string; type: string; color: string }>) {
        return withRetry(async () => {
            await this.waitForMutationSlot();
            await axios.put(`https://api.clickup.com/api/v2/list/${listId}`, { override_statuses: true, statuses }, { headers: this.jsonHeaders() });
            // A resposta do PUT não traz os status: confere lendo a lista.
            const response = await axios.get(`https://api.clickup.com/api/v2/list/${listId}`, { headers: this.jsonHeaders() });
            const applied: string[] = (response.data?.statuses || []).map((s: any) => String(s.status).toLowerCase());
            const missing = statuses.filter((s) => !applied.includes(s.status.toLowerCase()));
            if (missing.length) throw new Error(`O ClickUp não aplicou os status: ${missing.map((s) => s.status).join(", ")}`);
            return response.data;
        }, { label: `ClickUp list statuses ${listId}` });
    }

    static async folderExists(folderId: string) {
        return withRetry(async () => {
            try {
                await axios.get(`https://api.clickup.com/api/v2/folder/${folderId}`, { headers: this.jsonHeaders() });
                return true;
            } catch (error) {
                if (axios.isAxiosError(error) && error.response?.status === 404) return false;
                throw error;
            }
        }, { label: "ClickUp check folder" });
    }

    static async listExists(listId: string) {
        return withRetry(async () => {
            try {
                await axios.get(`https://api.clickup.com/api/v2/list/${listId}`, { headers: this.jsonHeaders() });
                return true;
            } catch (error) {
                if (axios.isAxiosError(error) && error.response?.status === 404) return false;
                throw error;
            }
        }, { label: "ClickUp check list" });
    }

    static async createTask(listId: string, taskPayload: ClickUpTaskPayload) {
        // A lista acabou de ser criada e já recebeu outras tarefas: um 404 aqui é instabilidade do ClickUp
        // (aconteceu em 06/11 na "Reunião de alinhamento"). Tenta de novo antes de desistir.
        for (let attempt = 1; ; attempt += 1) {
            try {
                return await withRetry(async () => {
                    await this.waitForMutationSlot();
                    const response = await axios.post(`https://api.clickup.com/api/v2/list/${listId}/task`, taskPayload, { headers: this.jsonHeaders() });
                    if (!response.data?.id) throw new Error("O ClickUp não retornou o ID da tarefa criada");
                    return response.data as OnboardingClickUpTask;
                }, { label: `ClickUp create task ${taskPayload.name}` });
            } catch (error) {
                if (axios.isAxiosError(error) && error.response?.data) {
                    const d: any = error.response.data;
                    error.message = `${error.message} (${[d.ECODE, d.err].filter(Boolean).join(": ") || JSON.stringify(d).slice(0, 200)})`;
                }
                if (attempt >= 3 || !axios.isAxiosError(error) || error.response?.status !== 404) throw error;
                console.warn(`[ClientOnboarding] ClickUp 404 ao criar "${taskPayload.name}" (${attempt}/3); tentando de novo.`);
                await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
            }
        }
    }

    static async listTasks(listId: string) {
        return withRetry(async () => {
            const response = await axios.get(`https://api.clickup.com/api/v2/list/${listId}/task`, {
                headers: this.jsonHeaders(), params: { subtasks: true, include_closed: true },
            });
            return (response.data?.tasks || []) as OnboardingClickUpTask[];
        }, { attempts: 5, delaysMs: [1000, 3000, 8000, 15000], label: "ClickUp list onboarding tasks" });
    }

    static async findTaskByMarker(listId: string, marker: string) {
        return withRetry(async () => {
            const response = await axios.get(`https://api.clickup.com/api/v2/list/${listId}/task`, {
                headers: this.jsonHeaders(), params: { subtasks: true, include_closed: true },
            });
            const tasks = (response.data?.tasks || []) as OnboardingClickUpTask[];
            return tasks.find((task) => task.description?.includes(marker)) || null;
        }, { label: "ClickUp find onboarding task" });
    }

    static async ensureTask(listId: string, marker: string, taskPayload: ClickUpTaskPayload,
        knownTasks?: OnboardingClickUpTask[], checkpointTaskId?: string) {
        const existing = knownTasks
            ? knownTasks.find((task) => task.id === checkpointTaskId)
                || knownTasks.find((task) => task.description?.includes(marker))
            : await this.findTaskByMarker(listId, marker);
        if (existing) return existing;
        const created = await this.createTask(listId, {
            ...taskPayload,
            description: [taskPayload.description, marker].filter(Boolean).join("\n\n"),
        });
        knownTasks?.push(created);
        return created;
    }

    /** Anexa um arquivo do cliente (ex.: planilha de custo) na tarefa "Dados do cliente". */
    static async attachFile(taskId: string, file: UploadedLogo) {
        return this.attachLogo(taskId, file);
    }

    /** Comentário na tarefa (ex.: link do Google Planilhas enviado pelo cliente). */
    static async comment(taskId: string, text: string) {
        return withRetry(async () => {
            await this.waitForMutationSlot();
            await axios.post(`https://api.clickup.com/api/v2/task/${taskId}/comment`, { comment_text: text, notify_all: false }, { headers: this.jsonHeaders() });
        }, { label: "ClickUp onboarding comment" });
    }

    static async attachLogo(taskId: string, logo: UploadedLogo) {
        return withRetry(async () => {
            await this.waitForMutationSlot();
            const form = new FormData();
            form.append("attachment", logo.buffer, { filename: logo.originalname, contentType: logo.mimetype });
            await axios.post(`https://api.clickup.com/api/v2/task/${taskId}/attachment`, form, {
                headers: { Authorization: this.getApiKey(), ...form.getHeaders() },
            });
        }, { label: "ClickUp attach client logo" });
    }
}
