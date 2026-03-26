const crypto = require('crypto');
const keyStr = 'E3ZYho6XGlte3fEX0zUYP0mNe13hyZuU';
const key = crypto.createHash('sha256').update(keyStr).digest();
const alg = 'aes-256-cbc';

function encrypt(text) {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(alg, key, iv);
    let encrypted = cipher.update(text);
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    return iv.toString('hex') + ':' + encrypted.toString('hex');
}

const at = 'APP_USR-634602557834138-032606-80ca184ce62ef8d0b0214ba3ba7ddf2b-2533211279';
const rt = 'TG-69c50fb74e3fc300015186a0-2533211279';

console.log('--- SQL UPDATE ---');
console.log(`UPDATE public.ml_global_token SET access_token = '${encrypt(at)}', refresh_token = '${encrypt(rt)}', updated_at = now() WHERE id = 1;`);
