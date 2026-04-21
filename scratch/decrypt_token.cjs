const crypto = require('crypto');

const ALGORITHM = 'aes-256-cbc';
const keyText = 'E3ZYho6XGlte3fEX0zUYP0mNe13hyZuU';
const encrypted = '7637ebbfdf0ed842a1ee9dacd0d7c51e:a3f3509d4dda2298c579e4e870ac2cb924cee580bcaf0b2676d2b254f55c996d4cf47bc3882bccc0478335c82f5a5f3ed6a6a7182cbe3d1847e43388f551966435b9f02af827b7dfbeaa2d243825231d';

function getKey() {
    return crypto.createHash('sha256').update(keyText).digest();
}

function decrypt(text) {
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

console.log(decrypt(encrypted));
