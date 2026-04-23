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
const encrypted = '2c3f4158e039c22aefecdadeda7448d4:871009660644355ab191b334e2329127fa34112048f53ac63c01659cce15632424b53aee5c3237c1a25af84cace113a305642060169b669785a33283f8e4c5d14092eb803470ad9f472a48d0b0d55c6d';

console.log('--- TOKEN DESCRIPTOGRAFADO ---');
console.log(decrypt(encrypted));
console.log('------------------------------');
