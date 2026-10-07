import multer from "multer";
import { NextFunction, Request, Response } from "express";

const storage = multer.memoryStorage();
export const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
});

const MAX_REQUEST_FILE_BYTES = 4.5 * 1024 * 1024;

export function validateTaskUploadSize(req: Request, res: Response, next: NextFunction) {
    const files = Array.isArray(req.files) ? req.files : [];
    const totalBytes = files.reduce((total, file) => total + file.size, 0);
    if (totalBytes > MAX_REQUEST_FILE_BYTES) {
        return res.status(413).json({ error: "Limite de imagem atingido. Adicione fotos com até 5 MB." });
    }
    next();
}
