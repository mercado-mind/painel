# Gestão operacional (somente admin)

Aba "Gestão operacional" (Dashboard e Configurações). Acesso: `user_roles.role = 'admin'` com `user_roles.is_active = true`.
- Back: `/api/operational-capacity/*` passa por `authenticateUser` + `requireAdmin` (`server/src/middlewares/requireAdmin.ts`); qualquer outro role (cliente, cliente_saas, aluno_white_label, cliente_white_label, funcionario) ou admin inativo → 403.
- Front: rotas `/gestao-operacional/*` com `ProtectedRoute adminOnly` (redireciona); item do menu só para admin ativo.
- A fila e os comentários reutilizam `/api/clickup/operational-routine` e `/api/clickup/task-comments/*`, liberados para funcionário e admin.

## Regras de cálculo (`server/src/services/capacityRules.ts`)
- Tarefas da conta: listas das pastas dos clientes ativos + "listas internas" ligadas em Configurações (`ops_capacity_settings`, chave `extra_lists` = `{ lists: [{id, name}] }`; sem valor salvo, vem ligada "Publicidade – Agenda Semanal" 1400480000006579; mudanças no histórico). Valem para carga, Fora da conta, Volume no mês, Em aberto, mês por função e "Cabem mais N". Cliente de tarefa de lista interna: pelo nome ("[PUBLICIDADE] <Cliente>", sem maiúsculas/acentos; vale parênteses e começo do nome; empate → nenhum), senão "Lista interna" (`server/src/services/capacityExtraLists.ts`). "Por cliente novo" continua ÷ clientes ativos. Controle operacional e cards de entregas não mudam.
- Tipo: campo "Tipo de entrega" (o read model antigo guarda só {name, value=orderindex}; o orderindex é convertido em option_id pela lista VIVA de opções do campo, cache de 10 min + última lista boa; o sync novo já grava id e option_id); senão convenções (Demanda Anúncio → Criação de anúncio, subtarefa "…imagem" → Gerar imagem; tag "pesquisa de mercado"; "[Conversão]"; "[ROBÔ]"; "[PUBLICIDADE]"); senão Outro.
- Tipo sem tempo cadastrado → fora da conta ("tipo sem tempo"). Regra única: `minutesForType`.
- Itens: tarefas-pai abertas + subtarefas visíveis da fila (sem subtarefas do robô). Sem dobra (`countableItems`): pai com subtarefa com tipo → contam só as subtarefas; senão conta o pai.
- Vários responsáveis: tempo dividido igualmente (`splitAmongAssignees`).
- Período (`resolvePeriod`, fuso SP): Esta semana (padrão, domingo a sábado como no ClickUp + atrasados), Próxima semana (domingo a sábado seguinte), Últimos 7 dias (hoje e os 6 anteriores), Personalizado (datas escolhidas). Atrasados só em "Esta semana".
- Carga no período (pessoa) = Σ itens com vencimento no período × tempo ÷ nº de responsáveis + trabalho fixo da função (min/cliente/semana ÷ 5 × dias úteis do período) ÷ pessoas ativas da função.
- Disponível no período = horas na semana × % ÷ 5 × dias úteis (seg–sex) do período; semana cheia = horas semanais. A tabela por função é sempre mensal. Sem vencimento / tipo sem tempo / sem responsável → "Fora da conta" (card clicável lista as tarefas agrupadas pelo motivo).
- Horas de entrega/semana = horas na semana × % para entrega. Ocupação = Σ comprometido ÷ Σ disponível no período.
- Ocorrências no mês: tarefa criada nos últimos 30 dias = 1; tarefa recorrente (aberta, com "rajadas" de status — concluída e reaberta pelo ClickUp em segundos — em 3+ dias espaçados ≥ 5 dias nos últimos 60 dias) = nº de dias com rajada na janela + 1 se o ciclo aberto venceu na janela. Limitação: histórico do webhook desde 09/09/2026; recorrência mensal não é reconhecida. Na carga do período a recorrente conta pelo vencimento atual.
- Mês (função): disponível = Σ horas de entrega/semana × (dias úteis do mês, seg–sex, ÷ 5); comprometido = ocorrências dos últimos 30 dias × tempo do tipo (pela função do tipo) + fixo × (dias úteis do mês, seg–sex, ÷ 5); por cliente novo = comprometido ÷ clientes ativos; cabem = piso(folga ÷ por cliente novo). "Cabem mais N" = menor entre as funções com pessoas; gargalo = essa função.
- Trabalho fixo: minutos por cliente por semana × todos os clientes ativos (Gestão ou Publicidade). A coluna `scope` da tabela fica sempre `all_active`.

## Dados
Migração `supabase/migrations/20261025090000_add_operational_capacity.sql` (aditiva e idempotente). Sem as tabelas, a tela mostra "configure em Configurações" e não quebra.
