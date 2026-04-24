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
const encrypted = '200031107139f01416dc248fdd0c3316:6ed2500f371a80668690376322726aaa3bbdd377fa5300472596692221a4f15c2654a7f8f1a0702fec14e9fad656a2e9f6479ef2afec2160c93705703ef8cb04e2c92e677b24ac7cd28dde8f963cfecf';

console.log('--- TOKEN DESCRIPTOGRAFADO ---');
console.log(decrypt(encrypted));
console.log('------------------------------');

