import crypto from 'crypto';

const ALGORITHM = 'aes-256-cbc';
const keyText = 'E3ZYho6XGlte3fEX0zUYP0mNe13hyZuU';

function getKey() {
    return crypto.createHash('sha256').update(keyText).digest();
}

function decrypt(text) {
    if (!text) return '';
    try {
        const textParts = text.split(':');
        const ivHex = textParts.shift();
        if (!ivHex) return '';
        const iv = Buffer.from(ivHex, 'hex');
        const encryptedText = Buffer.from(textParts.join(':'), 'hex');
        const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), iv);
        let decrypted = decipher.update(encryptedText);
        decrypted = Buffer.concat([decrypted, decipher.final()]);
        return decrypted.toString();
    } catch (err) {
        return "Erro na descriptografia: " + err.message;
    }
}

// Cole aqui o valor criptografado que você quer testar:
const encrypted = '74a8ed60edb799bc77f0c0269970f595:730fe4e5061a6a28791379c761deb33260ae04520d96ab095afc2dab3151ef1f1dba34fdbd71f553bdd1332ae6478ad81f234812b53f78669a07e6c941f81d1e47ff69ecf7407a6f07c21d16224c35b9';

console.log('--- TOKEN DESCRIPTOGRAFADO ---');
console.log(decrypt(encrypted));
console.log('------------------------------');
