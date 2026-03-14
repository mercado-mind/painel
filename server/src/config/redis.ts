import { ConnectionOptions } from "bullmq";
import dotenv from "dotenv";

dotenv.config();

export const redisConnection: ConnectionOptions = {
    host: process.env.REDIS_HOST || 'localhost',
    port: Number(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD,
    username: process.env.REDIS_USERNAME || 'default',
    tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
    maxRetriesPerRequest: null, // Obrigatório para BullMQ
};
