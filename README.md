# Automação comentário → direct do @kaue.fontana

Endpoint: `/api/ig` (webhook do Instagram). Segredos só nas variáveis do Vercel. Versão anterior: `../_automacao-instagram.bak-2026-11-01/`.

- Testes, sem rede: `node --test teste/ig.test.js`
- Modos: sem `MODO_TODOS` = sombra (comentário comum só é contado; código e material funcionam). `MODO_TODOS=ativo` liga a resposta a todos. `IG_DESLIGADO=1` para tudo.
- Variável nova no Vercel só vale depois de novo deploy, inclusive a de desligar.
- Código e materiais ficam na branch `automacao-instagram` do repositório mercado-mind/painel (02/12; antes ficavam só no Mac).
- Publicar: deploy do Vercel a partir dessa branch (create_deployment com gitSource). Os PDFs ficam em `m/` e abrem em https://ig-automacao-kaue.vercel.app/m/<arquivo>.pdf.
- Direct (02/12): sem grupo grátis. R$ 30 mil ou mais → diagnóstico; os demais → material pela página (deixam o WhatsApp e entram na trilha do painel). Convite de 30 min desligado (CONVITE_LIGADO=1 religa).
- Formulário (02/12): confere o WhatsApp no painel (/api/comercial-webhook/ig/whatsapp); se o painel não responder, o lead passa.
- Reversão: promover o deploy anterior no Vercel.
- Contadores: `/api/status` (exige `STATUS_TOKEN`) ou o Browser do banco `redis-automacao-instagram` no Vercel.

## Estado (01/11/2026)
Modo ativo ligado por decisão do Kaue: todo mundo recebe, e o Henrique lê o direct.

## Pendente
- Aviso ao Henrique no botão "Vendo" e aviso persistente quando o disjuntor abrir.
- Token: renovação automática toda segunda pelo `/api/renovar-token`. O token renovado fica cifrado no Redis e tem prioridade sobre `IG_ACCESS_TOKEN`; trocar o token à mão exige apagar `ig:token` do Redis. Trocar `IG_APP_SECRET` faz voltar ao token da variável.
