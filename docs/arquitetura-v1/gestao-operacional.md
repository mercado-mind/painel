# Gestão operacional (somente admin)

Aba "Gestão operacional" (Dashboard e Configurações). Acesso: `user_roles.role = 'admin'` com `user_roles.is_active = true`.
- Back: `/api/operational-capacity/*` passa por `authenticateUser` + `requireAdmin` (`server/src/middlewares/requireAdmin.ts`); qualquer outro role (cliente, cliente_saas, aluno_white_label, cliente_white_label, funcionario) ou admin inativo → 403.
- Front: rotas `/gestao-operacional/*` com `ProtectedRoute adminOnly` (redireciona); item do menu só para admin ativo.
- A fila e os comentários reutilizam `/api/clickup/operational-routine` e `/api/clickup/task-comments/*`, liberados para funcionário e admin.

## Regras de cálculo (`server/src/services/capacityRules.ts`)
- Tipo: campo "Tipo de entrega"; senão convenções (Demanda Anúncio → Criação de anúncio, subtarefa "…imagem" → Gerar imagem; tag "pesquisa de mercado"; "[Conversão]"; "[ROBÔ]"; "[PUBLICIDADE]"); senão Outro.
- Tipo sem tempo cadastrado → fora da conta ("tipo sem tempo"). Regra única: `minutesForType`.
- Itens: tarefas-pai abertas + subtarefas visíveis da fila (sem subtarefas do robô). Sem dobra (`countableItems`): pai com subtarefa com tipo → contam só as subtarefas; senão conta o pai.
- Vários responsáveis: tempo dividido igualmente (`splitAmongAssignees`).
- Carga da semana (pessoa) = Σ itens com vencimento até domingo (SP; atrasados entram) × tempo ÷ nº de responsáveis + trabalho fixo da função ÷ pessoas ativas da função. Sem vencimento / tipo sem tempo / sem responsável → "Fora da conta".
- Horas de entrega/semana = horas na semana × % para entrega. Ocupação = Σ comprometido ÷ Σ disponível.
- Mês (função): disponível = Σ horas de entrega/semana × (dias do mês ÷ 7); comprometido = itens criados nos últimos 30 dias × tempo do tipo (pela função do tipo) + fixo × (dias do mês ÷ 7); por cliente novo = comprometido ÷ clientes ativos; cabem = piso(folga ÷ por cliente novo). "Cabem mais N" = menor entre as funções com pessoas; gargalo = essa função.
- Trabalho fixo: minutos por cliente por semana × nº de clientes do escopo (todos os ativos, ou com Ads = investimento em Ads > 0 nos últimos 30 dias em `ml_client_commerce_daily`).

## Dados
Migração `supabase/migrations/20261025090000_add_operational_capacity.sql` (aditiva e idempotente). Sem as tabelas, a tela mostra "configure em Configurações" e não quebra.
