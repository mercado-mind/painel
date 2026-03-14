ml_tokens - dev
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
  health_threshold numeric null default 60,
  experience_threshold numeric null default 100,
  is_robot_active boolean null default true,
  low_stock_threshold numeric null default 5,
  sync_status text null default 'idle'::text,
  sync_progress numeric null default 0,
  constraint ml_tokens_pkey primary key (id)
) TABLESPACE pg_default;

ml_tokens - prod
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

user_role - prod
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

user_role - dev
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

ml_robot_task - dev
create table public.ml_robot_tasks (
  id uuid not null default gen_random_uuid (),
  owner_id uuid not null,
  ml_user_id text not null,
  mlb_id text not null,
  error_type text not null,
  clickup_task_id text not null,
  last_status text null,
  created_at timestamp with time zone null default now(),
  updated_at timestamp with time zone null default now(),
  constraint ml_robot_tasks_pkey primary key (id)
) TABLESPACE pg_default;

create index IF not exists idx_ml_robot_tasks_updated_at on public.ml_robot_tasks using btree (updated_at) TABLESPACE pg_default;

create unique INDEX IF not exists idx_unique_mlb_error on public.ml_robot_tasks using btree (mlb_id, error_type) TABLESPACE pg_default;

ml_robot_task - prod
create table public.ml_robot_tasks (
  id uuid not null default gen_random_uuid (),
  owner_id uuid not null,
  ml_user_id text not null,
  mlb_id text not null,
  error_type text not null,
  clickup_task_id text not null,
  last_status text null,
  created_at timestamp with time zone null default now(),
  updated_at timestamp with time zone null default now(),
  constraint ml_robot_tasks_pkey primary key (id)
) TABLESPACE pg_default;

create unique INDEX IF not exists idx_unique_mlb_error on public.ml_robot_tasks using btree (mlb_id, error_type) TABLESPACE pg_default;

create index IF not exists idx_ml_robot_tasks_updated_at on public.ml_robot_tasks using btree (updated_at) TABLESPACE pg_default;

item_pricing - prod
create table public.item_pricing (
  id uuid not null default gen_random_uuid (),
  item_id text null,
  owner_id uuid null default auth.uid (),
  cost_price numeric null,
  final_price numeric null,
  created_at timestamp with time zone null default now(),
  updated_at timestamp with time zone null default now(),
  ml_fee numeric null,
  tax_amount numeric null,
  profit numeric null,
  profit_margin numeric null,
  shipping_cost numeric null,
  constraint item_pricing_pkey primary key (id),
  constraint item_pricing_item_owner_unique unique (item_id, owner_id)
) TABLESPACE pg_default;

item_pricing - dev
create table public.item_pricing (
  id uuid not null default gen_random_uuid (),
  item_id text null,
  owner_id uuid null default auth.uid (),
  cost_price numeric null,
  final_price numeric null,
  created_at timestamp with time zone null default now(),
  updated_at timestamp with time zone null default now(),
  ml_fee numeric null,
  tax_amount numeric null,
  profit numeric null,
  profit_margin numeric null,
  shipping_cost numeric null,
  category_id text null,
  listing_type_id text null,
  title text null,
  extra_cost numeric null default 0,
  constraint item_pricing_pkey primary key (id),
  constraint item_pricing_item_owner_unique unique (item_id, owner_id)
) TABLESPACE pg_default;

ml_robot_alerts - dev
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

ml_robot_alerts - prod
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


