# Processo de Autenticação e Atualização de Tokens do Mercado Livre

Este documento descreve como o sistema gerencia a conexão com o Mercado Livre, desde a autorização inicial do usuário até a renovação automática dos tokens.

---

## 1. Fluxo de Autorização Inicial (OAuth 2.0)

O processo começa quando o usuário deseja conectar sua conta do Mercado Livre ao painel.

### Passo 1.1: Inicialização (`/api/auth/ml/init`)
- O sistema gera uma URL de autorização do Mercado Livre.
- **Parâmetros importantes:**
  - `client_id`: ID da aplicação cadastrada no Mercado Livre.
  - `redirect_uri`: A URL de retorno (callback) da nossa API.
  - `state`: Contém o `owner_id` (ID do usuário no nosso sistema) para que possamos identificar de quem é o token quando o ML nos devolver o código.
  - `response_type=code`: Indica que queremos um código de autorização.

### Passo 1.2: Callback e Troca de Código (`/api/auth/ml/callback`)
- Após o usuário autorizar no Mercado Livre, ele é redirecionado de volta para nossa API com um parâmetro `code`.
- A API então faz uma requisição POST para `https://api.mercadolibre.com/oauth/token` enviando:
  - `grant_type`: `authorization_code`
  - `code`: O código recebido.
  - `client_id` e `client_secret`.
  - `redirect_uri`.
- O Mercado Livre retorna:
  - `access_token`: Usado para chamadas na API.
  - `refresh_token`: Usado para obter um novo access_token quando este expirar.
  - `expires_in`: Tempo de vida do token (geralmente 6 horas).

### Passo 1.3: Armazenamento Seguro
- Os tokens são **encriptados** antes de serem salvos no banco de dados para garantir a segurança.
- Os dados são salvos na tabela `ml_tokens`, vinculados ao `owner_id` (que veio no parâmetro `state`).
- Também buscamos informações do usuário ML (através do endpoint `/users/me`) para salvar o `ml_user_id`.

---

## 2. Renovação Automática de Tokens (Refresh)

Os tokens do Mercado Livre expiram periodicamente. O sistema lida com isso de forma transparente através da classe `MLTokenService`.

### Fluxo de Uso do Token
Sempre que o sistema precisa fazer uma chamada ao Mercado Livre (ex: buscar métricas, atualizar preços), ele chama o método `MLTokenService.getValidAccessToken(userId)`.

### Verificação de Expiração
1. O serviço busca o registro do token no banco de dados.
2. Compara a data atual com o campo `expires_at`.
3. Se o token estiver **expirado** ou faltar menos de **5 minutos** para expirar, o processo de refresh é iniciado.

### Processo de Refresh (`refreshAccessToken`)
1. O `refresh_token` encriptado é recuperado do banco e decriptado.
2. Uma requisição POST é enviada para o Mercado Livre:
   - `grant_type`: `refresh_token`
   - `refresh_token`: O token recuperado.
   - `client_id` e `client_secret`.
3. O Mercado Livre retorna um **novo conjunto** de `access_token` e `refresh_token`.
4. Os novos tokens são encriptados e atualizados na tabela `ml_tokens`, junto com a nova data de expiração.
5. O novo `access_token` é retornado para ser usado na requisição original.

---

## Resumo Técnico

- **Tabela no Banco:** `ml_tokens`
- **Controller de Callback:** `AuthController.handleMLCallback` em `api/src/controllers/authController.ts`
- **Serviço de Refresh:** `MLTokenService` em `api/src/services/mlTokenService.ts`
- **Segurança:** `encrypt`/`decrypt` em `api/src/utils/crypto.ts`
