/**
 * Resolve o option_id de "Gerar imagem" no campo "Tipo de entrega" pelo NOME,
 * com a CHAVE_CLICKUP do servidor (GET /list/{list_id}/field).
 *
 * - Override: CLICKUP_DELIVERY_TYPE_OPTION_IMAGE (não chama a API).
 * - Cache de 24 h (Redis, com cópia em memória), inclusive do "não encontrado":
 *   no máximo 1 chamada extra por dia, nunca por tarefa.
 * - Qualquer falha devolve null: a subtarefa é criada sem o campo (com aviso).
 */
import { DELIVERY_TYPE_DEFAULTS, IMAGE_OPTION_ENV, deliveryTypeFieldId } from "../config/clickupDeliveryType";

export const OPTION_CACHE_TTL_SECONDS = 24 * 60 * 60;
const NOT_FOUND = "__not_found__";

export interface OptionCacheStore {
    get(key: string): Promise<string | null>;
    set(key: string, value: string, ttlSeconds: number): Promise<void>;
}

export interface DeliveryOptionDeps {
    fetchListFields(listId: string): Promise<any[]>;
    cache: OptionCacheStore;
    env: Record<string, string | undefined>;
    now?: () => number;
    log?: (message: string) => void;
    namespace?: string;
}

function normalize(value: unknown) {
    return String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

/** Procura a opção pelo nome dentro do campo "Tipo de entrega". */
export function findOptionIdByName(fields: any[], fieldId: string, optionName: string): string | null {
    const field = (fields || []).find((item) => String(item?.id) === fieldId);
    const options: any[] = field?.type_config?.options || [];
    const match = options.find((option) => normalize(option?.name ?? option?.label) === normalize(optionName));
    return match?.id ? String(match.id) : null;
}

export class DeliveryTypeOptionResolver {
    private memory: { value: string; expiresAt: number } | null = null;

    constructor(private readonly deps: DeliveryOptionDeps) {}

    private get now() {
        return (this.deps.now || Date.now)();
    }

    private get cacheKey() {
        return `${this.deps.namespace || "painel"}:clickup-delivery-type:${deliveryTypeFieldId(this.deps.env)}:image-option`;
    }

    async imageOptionId(listId: string): Promise<string | null> {
        const log = this.deps.log || ((message: string) => console.warn(message));
        const override = String(this.deps.env[IMAGE_OPTION_ENV] || "").trim();
        if (override) return override;
        if (this.memory && this.memory.expiresAt > this.now) return this.memory.value === NOT_FOUND ? null : this.memory.value;
        try {
            const cached = await this.deps.cache.get(this.cacheKey).catch(() => null);
            if (cached) {
                this.memory = { value: cached, expiresAt: this.now + OPTION_CACHE_TTL_SECONDS * 1000 };
                return cached === NOT_FOUND ? null : cached;
            }
            const fields = await this.deps.fetchListFields(listId);
            const found = findOptionIdByName(fields, deliveryTypeFieldId(this.deps.env), DELIVERY_TYPE_DEFAULTS.imageOptionName);
            const value = found || NOT_FOUND;
            this.memory = { value, expiresAt: this.now + OPTION_CACHE_TTL_SECONDS * 1000 };
            await this.deps.cache.set(this.cacheKey, value, OPTION_CACHE_TTL_SECONDS).catch(() => undefined);
            if (!found) log(`[DeliveryType] Opção "${DELIVERY_TYPE_DEFAULTS.imageOptionName}" não encontrada no campo "Tipo de entrega" (lista ${listId}); subtarefas de imagem sem o campo por até 24 h.`);
            return found;
        } catch (error: any) {
            // Falha transitória: não guarda cache longo; tenta de novo em 10 min.
            this.memory = { value: NOT_FOUND, expiresAt: this.now + 10 * 60 * 1000 };
            log(`[DeliveryType] Não foi possível consultar os campos da lista ${listId} (${error?.response?.status ? `HTTP ${error.response.status}` : "erro"}); subtarefa de imagem sem o campo.`);
            return null;
        }
    }
}
