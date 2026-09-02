import crypto from 'crypto';

const ALGORITHM = 'aes-256-cbc';
const ML_TOKEN_ENCRYPTION_KEY = 'E3ZYho6XGlte3fEX0zUYP0mNe13hyZuU';

function getKey(): Buffer {
    return crypto.createHash('sha256').update(ML_TOKEN_ENCRYPTION_KEY).digest();
}

function decrypt(text: string): string {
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

const encryptedToken = '8b86d0c8d843927772add02f1b8cd2ff:47db0055e1e03e11d96e790e3061ea5fef31b16db19e551c69098397981c352619fb24d48dd29e5c46fb624e8adc9ff6d9b0e15a935d10c50a89b91e103f87c6e74c81485fda6ee3c00fe85959612c72';
console.log(JSON.stringify(decrypt(encryptedToken)));
