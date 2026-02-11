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

const encryptedToken = '51e3680183748939ad40684aab912fb5:05082a96ec4fad08b95a951c77635466540a8e5e068e4ae5db47423760e549cb14093fc47c9f0fcc09ee30362688491487a33bb508dfabe0dded52a0825fff2356eb9ee7b0fe613ca3f4697359be8554';
console.log(JSON.stringify(decrypt(encryptedToken)));
