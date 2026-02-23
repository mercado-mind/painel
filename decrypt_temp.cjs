const crypto = require('crypto');

const ALGORITHM = 'aes-256-cbc';
const keyStr = 'E3ZYho6XGlte3fEX0zUYP0mNe13hyZuU';
const encryptedFull = '8a5e311091de1c40c06aa528d21be8ad:23c9078728cecb31336a6c29e9b0a0b6f9a2e99e22007a60326d0d412c0d8cc4fcae141423235a562d72a84e6b8e8c80198b14ebfc379abdb15072ac17afeab842357e025cd181c63a215397732cfaea';

function getKey(key) {
    return crypto.createHash('sha256').update(key).digest();
}

function decrypt(text) {
    if (!text) return '';
    const textParts = text.split(':');
    const ivHex = textParts.shift();
    if (!ivHex) return '';
    const iv = Buffer.from(ivHex, 'hex');
    const encryptedText = Buffer.from(textParts.join(':'), 'hex');
    const decipher = crypto.createDecipheriv(ALGORITHM, getKey(keyStr), iv);
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString();
}

try {
    const result = decrypt(encryptedFull);
    console.log('Decrypted Result:', result);
} catch (error) {
    console.error('Error decrypting:', error.message);
}
