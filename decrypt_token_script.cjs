const crypto = require('crypto');

const ALGORITHM = 'aes-256-cbc';
const keyStr = 'E3ZYho6XGlte3fEX0zUYP0mNe13hyZuU';
const encryptedFull = '50e76dca7956b55924d18671489a19fd:c6bacf9f2813a2a9c76468d06234dd3b183c26ff0c9693997c938a9907c297857cad413197efc17870b2f1f4595221616559ce468cb8106ff53e56161d98d6d8996a3d72f2ef57506c236c72aedf9d7b';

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
    console.log('Decrypted Token:', result);
} catch (error) {
    console.error('Error decrypting:', error.message);
}
