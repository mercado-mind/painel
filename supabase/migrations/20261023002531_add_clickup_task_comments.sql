-- Comentários das tarefas do ClickUp (aditivo; não altera tabelas existentes).
-- Leitura sob demanda: a primeira abertura do detalhe busca na API do ClickUp e
-- grava aqui; as próximas leem só do banco. O webhook (taskCommentPosted /
-- taskCommentUpdated) mantém atualizado. Acesso apenas pelo backend (service role).

create table if not exists public.clickup_task_comments (
    comment_id text primary key,
    task_id text not null,
    author_id text,
    author_name text,
    comment_text text not null default '',
    comment_data jsonb,
    date_created bigint,
    date_updated bigint,
    resolved boolean,
    deleted_at timestamptz,
    synced_at timestamptz not null default now()
);

create index if not exists clickup_task_comments_task_id_idx
    on public.clickup_task_comments (task_id);
create index if not exists clickup_task_comments_date_created_idx
    on public.clickup_task_comments (date_created desc);

create table if not exists public.clickup_task_comment_sync (
    task_id text primary key,
    last_fetched_at timestamptz,
    comment_count integer not null default 0 check (comment_count >= 0),
    last_comment_at bigint,
    updated_at timestamptz not null default now()
);

alter table public.clickup_task_comments enable row level security;
alter table public.clickup_task_comment_sync enable row level security;

revoke all on table public.clickup_task_comments from anon, authenticated;
revoke all on table public.clickup_task_comment_sync from anon, authenticated;

comment on table public.clickup_task_comments is
    'Backend-only read model of ClickUp task comments. ClickUp remains the write source.';
comment on table public.clickup_task_comment_sync is
    'Backend-only per-task control of ClickUp comment fetches (avoids calling the API again for tasks already checked, including tasks with zero comments).';
