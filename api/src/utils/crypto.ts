import crypto from 'crypto';

const ALGORITHM = 'aes-256-cbc';

// Pega a chave do .env e garante que ela tenha 32 bytes (com padding ou hash se necessário)
// Para simular exatamente, vamos usar a chave como está, mas AES-256 precisa de 32 bytes.
// Se a chave for menor, vamos fazer um hash SHA256 dela para ter 32 bytes consistentes.
function getKey(): Buffer {
    const key = process.env.ML_TOKEN_ENCRYPTION_KEY || '';
    return crypto.createHash('sha256').update(key).digest();
}

export function encrypt(text: string): string {
    if (!text) return '';
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
    let encrypted = cipher.update(text);
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    return iv.toString('hex') + ':' + encrypted.toString('hex');
}

export function decrypt(text: string): string {
    if (!text) return '';
    const textParts = text.split(':');
    const ivHex = textParts.shift();
    if (!ivHex) return '';
    const iv = Buffer.from(ivHex, 'hex');
    const encryptedText = Buffer.from(textParts.join(':'), 'hex');
    const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), iv);
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString();
}
