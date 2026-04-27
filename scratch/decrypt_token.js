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
const encrypted = '3a5be10e5c37bba3f7f0ff289112a4fd:843f8936f3cd0c9ff727f147af1992f2930943ce59a8a76fddb7be7a48d7d96fadad975f628c8a4b129e392c22578c3199d8a29e3e0274edd0f1350b82543b275ecb39fa0c62a9cae95b2fd104f06226';

console.log('--- TOKEN DESCRIPTOGRAFADO ---');
console.log(decrypt(encrypted));
console.log('------------------------------');


