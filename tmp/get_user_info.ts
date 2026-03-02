import { MLTokenService } from "../src/services/mlTokenService";
import axios from "axios";

async function getUserInfo() {
    try {
        const ownerId = "3ef25df9-4db7-4d0d-82e2-b11b94a96d71"; // João (ou troque pelo ID desejado)
        const { accessToken, mlUserId } = await MLTokenService.getValidAccessToken("", ownerId);

        console.log(`🚀 Buscando info do usuário ML: ${mlUserId}`);
        const response = await axios.get(`https://api.mercadolibre.com/users/${mlUserId}`, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });

        console.log(JSON.stringify(response.data, null, 2));

    } catch (err: any) {
        console.error("❌ Erro ao buscar dados do usuário:", err.response?.data || err.message);
    }
}

getUserInfo();
