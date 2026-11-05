-- Base de Conhecimento do operacional (/base-de-conhecimento).
-- Leitura: time interno (admin, funcionário, acessos). Cadastro: admin e quem tem o acesso extra "processos".
-- Tudo passa pelo backend (service_role): sem acesso direto de anon/authenticated.

-- Acesso extra novo: "processos" (quem cadastra e publica os passo a passos).
alter table public.user_roles drop constraint if exists user_roles_extra_access_valid;
alter table public.user_roles add constraint user_roles_extra_access_valid
    check (extra_access <@ array['marketing', 'comercial', 'meta', 'processos']::text[]);

create table if not exists public.kb_categories (
    id uuid primary key default gen_random_uuid(),
    name text not null unique check (length(trim(name)) between 1 and 60),
    position int not null default 0,
    created_at timestamptz not null default now()
);

-- Um processo guarda o rascunho (o que o editor vê) e a versão publicada (o que o time vê), inteiros em JSON:
-- {title, summary, categoryId, executor, minutes, trailPosition, prerequisites[], warning,
--  steps: [{id, title, body, tip, mistake, media: [{kind: "image"|"video", path|url, caption}]}]}
create table if not exists public.kb_processes (
    id uuid primary key default gen_random_uuid(),
    slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    category_id uuid references public.kb_categories(id) on delete set null,
    draft jsonb not null,
    published jsonb,
    version int not null default 0,
    trail_position int,                    -- posição na trilha "Chegou agora?" (da versão publicada); null = fora
    published_at timestamptz,
    published_by uuid,
    published_by_name text,
    archived boolean not null default false,
    created_by uuid,
    created_at timestamptz not null default now(),
    updated_by uuid,
    updated_by_name text,
    updated_at timestamptz not null default now()
);
create index if not exists kb_processes_category_idx on public.kb_processes (category_id) where not archived;

create table if not exists public.kb_versions (
    id uuid primary key default gen_random_uuid(),
    process_id uuid not null references public.kb_processes(id) on delete cascade,
    version int not null,
    content jsonb not null,
    note text,
    published_by uuid,
    published_by_name text,
    published_at timestamptz not null default now(),
    unique (process_id, version)
);

-- Progresso de cada colaborador: ids dos passos marcados como feitos.
create table if not exists public.kb_progress (
    user_id uuid not null,
    process_id uuid not null references public.kb_processes(id) on delete cascade,
    done_steps text[] not null default '{}',
    updated_at timestamptz not null default now(),
    primary key (user_id, process_id)
);

-- Dúvidas num passo, sugestões de correção e pedidos de processo novo (process_id null).
create table if not exists public.kb_questions (
    id uuid primary key default gen_random_uuid(),
    process_id uuid references public.kb_processes(id) on delete cascade,
    step_id text,
    kind text not null default 'duvida' check (kind in ('duvida', 'correcao', 'pedido')),
    user_id uuid,
    user_name text,
    text text not null check (length(trim(text)) between 1 and 2000),
    answer text,
    answered_by_name text,
    answered_at timestamptz,
    created_at timestamptz not null default now()
);
create index if not exists kb_questions_open_idx on public.kb_questions (created_at desc) where answered_at is null;

alter table public.kb_categories enable row level security;
alter table public.kb_processes enable row level security;
alter table public.kb_versions enable row level security;
alter table public.kb_progress enable row level security;
alter table public.kb_questions enable row level security;
revoke all on table public.kb_categories, public.kb_processes, public.kb_versions, public.kb_progress, public.kb_questions from anon, authenticated;

-- Prints dos passos: bucket privado, servido por URL assinada pelo backend.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('base-conhecimento', 'base-conhecimento', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

insert into public.kb_categories (name, position) values
    ('Começando aqui', 0), ('Anúncios', 1), ('Imagens e Clips', 2), ('Precificação', 3), ('Promoções', 4),
    ('Publicidade (Ads)', 5), ('Full e Flex', 6), ('Pesquisa de mercado', 7), ('ClickUp', 8)
on conflict (name) do nothing;
