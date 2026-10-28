-- Seguidores por dia (o painel grava a cada leitura) para calcular ganho/perda quando a Meta não entrega.
create table if not exists public.marketing_instagram_followers (
  profile_id text not null,
  day date not null,
  followers integer not null,
  fetched_at timestamptz not null default now(),
  primary key (profile_id, day)
);
alter table public.marketing_instagram_followers enable row level security;
