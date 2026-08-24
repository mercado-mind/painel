import axios from "axios";
import FormData from "form-data";
import { CLICKUP_SPACE_ID } from "./clickupService";

interface UploadedLogo {
    buffer: Buffer;
    originalname: string;
    mimetype: string;
}

export class ClientOnboardingClickUpService {
    private static getApiKey() {
        const apiKey = process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, "").trim();
        if (!apiKey) throw new Error("CHAVE_CLICKUP not configured");
        return apiKey;
    }

    private static jsonHeaders() {
        return { Authorization: this.getApiKey(), "Content-Type": "application/json" };
    }

    static async createFolder(name: string) {
        const response = await axios.post(
            `https://api.clickup.com/api/v2/space/${CLICKUP_SPACE_ID}/folder`,
            { name },
            { headers: this.jsonHeaders() }
        );
        return response.data;
    }

    static async createList(folderId: string, name: string) {
        const response = await axios.post(
            `https://api.clickup.com/api/v2/folder/${folderId}/list`,
            { name },
            { headers: this.jsonHeaders() }
        );
        return response.data;
    }

    static async createTaskWithLogo(listId: string, taskPayload: object, logo: UploadedLogo) {
        const taskResponse = await axios.post(
            `https://api.clickup.com/api/v2/list/${listId}/task`,
            taskPayload,
            { headers: this.jsonHeaders() }
        );
        const task = taskResponse.data;
        if (!task?.id) throw new Error("O ClickUp não retornou o ID da tarefa criada");

        const form = new FormData();
        form.append("attachment", logo.buffer, {
            filename: logo.originalname,
            contentType: logo.mimetype,
        });
        await axios.post(
            `https://api.clickup.com/api/v2/task/${task.id}/attachment`,
            form,
            { headers: { Authorization: this.getApiKey(), ...form.getHeaders() } }
        );
        return task;
    }
}
