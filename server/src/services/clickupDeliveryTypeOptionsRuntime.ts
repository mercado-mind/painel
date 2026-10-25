import axios from "axios";
import { redis } from "../config/redis";
import { QUEUE_NAMESPACE } from "../queues/queueNames";
import { DeliveryTypeOptionResolver } from "./clickupDeliveryTypeOptions";

export const deliveryTypeOptions = new DeliveryTypeOptionResolver({
    async fetchListFields(listId) {
        const key = process.env.CHAVE_CLICKUP?.replace(/['"\r\n]+/g, "").trim() || "";
        const response = await axios.get(`https://api.clickup.com/api/v2/list/${encodeURIComponent(listId)}/field`, {
            headers: { Authorization: key },
            timeout: 10_000,
        });
        return Array.isArray(response.data?.fields) ? response.data.fields : [];
    },
    cache: {
        get: (key) => redis.get(key),
        async set(key, value, ttl) { await redis.set(key, value, "EX", ttl); },
    },
    env: process.env,
    namespace: QUEUE_NAMESPACE,
});
