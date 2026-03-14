## Corrigir marcar como conluido - ✅ CORRIGIDO

Vamos corrigir o "Marcar como concluido" no alerta do robô, atualmente esta retornando erro de cors.

A tabela é: 
create table public.ml_robot_alerts (
  id uuid not null default gen_random_uuid (),
  owner_id uuid not null,
  mlb_id text null,
  title text not null,
  message text not null,
  type text not null default 'warning'::text,
  is_read boolean null default false,
  created_at timestamp with time zone null default now(),
  constraint ml_robot_alerts_pkey primary key (id)
) TABLESPACE pg_default;


## Limpeza do console - ✅ CORRIGIDO

Verifiquei que o console do f12 esta retornando mensagens, e eu não quero que isso aconteça, por isso vamos limpar todo console.log.
Deixando somente o log do backend. 

## Remover log do layout ✅ CORRIGIDO
Ficou faltando ainda esse log: 
[Layout] Redirection check: 

## Estoque ✅ CORRIGIDO

O produto não esta retornando no front da visão geral como alerta de estoque baixo, mesmo ele estando com estoque baixo. 

## Botão de conectar quando não esta conectado ✅ CORRIGIDO

Em anúncios, ao invés de aparecer o botão de sincronizar quando não esta conectado, deverá aparecer o botão de conectar conta do ML, e direcionar para o modal de conectar conta do ML.

Vamos fazer essa edição somente para cliente e cliente_saas.
Funcionario e admin não terão esse botão.

## Limite de chamadas para ação

Vamos ter que bloquear varias tentativas de chamadas API.

- Login
- Cadastro
- Esqueci minha senha
- Reset de senha
- Conectar conta ML
- Recarregar do painel
- Sincronizar dos anúncios
