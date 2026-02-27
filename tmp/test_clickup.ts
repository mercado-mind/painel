import dotenv from 'dotenv';
import path from 'path';
import axios from 'axios';

dotenv.config({ path: path.join(__dirname, '../.env') });

const apiKey = process.env.CHAVE_CLICKUP;
console.log('API Key length:', apiKey ? apiKey.length : 'null');
console.log('API Key start:', apiKey ? apiKey.substring(0, 5) : 'null');

async function test() {
    try {
        const response = await axios.get('https://api.clickup.com/api/v2/user', {
            headers: {
                'Authorization': apiKey || ''
            }
        });
        console.log('Success!', response.data.user.username);
    } catch (error: any) {
        console.error('Error:', error.response?.status, error.response?.data);
    }
}

test();
