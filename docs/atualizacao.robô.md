Precisamos criar uma logica, ele precisará consultar a tabela user_role, pois ele não deve criar tarefas para o role = cliente_asaas, somente um alerts.

E precisamos colocar um botão de concluido no proprio front, para que o alert se concluido pelo usuario sumir do painel, e ele permanecerá na mesma logica da soneca dos 7 dias.

Ou seja, se tiver sido concluido pelo clique do painel, e for menos que 7 dias, ele pula, agora se for mais que 7 dias, e não foi resolvido dentro do mercado livre, informa novamente. agora se não foi concluido pelo front e nem pelo mercado livre, ele não cria um novo alert, permanece em estado de soneca, assim como é feito nas tarefas atuais. 

E ja vamos corrigir uma logica dentro do robô, ele só cria tarefa no clickup se o usuario for do plano = Gestão

E o usuario deve ser ativo, ou seja, is_active = true

Essa é a estrutura da tabela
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


Essa é a estrutura da tabela user_role
create table public.user_roles (
  id uuid not null default gen_random_uuid (),
  user_id uuid null default gen_random_uuid (),
  role text null,
  created_at timestamp with time zone null,
  linked_owner_id text null,
  user_name text null,
  is_active boolean null default true,
  market_research_extra_access boolean null default false,
  last_status_change_at timestamp with time zone null default now(),
  phone text null,
  constraint user_roles_pkey primary key (id),
  constraint user_roles_user_id_key unique (user_id)
) TABLESPACE pg_default;

create table public.ml_tokens (
  id uuid not null default gen_random_uuid (),
  access_token text null,
  refresh_token text null,
  expires_at timestamp with time zone null default (now() AT TIME ZONE 'utc'::text),
  created_at timestamp with time zone null default (now() AT TIME ZONE 'utc'::text),
  updated_at timestamp with time zone null default (now() AT TIME ZONE 'utc'::text),
  owner_id uuid null default auth.uid (),
  ml_user_id text null,
  ml_user_data jsonb null,
  client_name text null,
  tax_rate numeric null,
  reunioes numeric null,
  anuncios numeric null,
  pesquisa_mercado numeric null,
  plano text null,
  list_id text null,
  data_inicio date null,
  data_conclusao date null,
  format_contrat text null,
  constraint ml_tokens_pkey primary key (id)
) TABLESPACE pg_default;