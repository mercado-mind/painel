-- Memória das mensagens do grupo de WhatsApp de cada cliente (só leitura, lidas pela Evolution). A ficha passa a ser incremental.
create table if not exists public.pub_grupo_mensagens (
    owner_id uuid not null,
    msg_id text not null,
    grupo_jid text,
    autor text,
    texto text,
    em timestamptz not null,
    do_gestor boolean not null default false,
    guardada_em timestamptz not null default now(),
    primary key (owner_id, msg_id)
);
create index if not exists pub_grupo_mensagens_owner_em on public.pub_grupo_mensagens (owner_id, em desc);
alter table public.pub_grupo_mensagens enable row level security;
