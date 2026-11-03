-- Meta de atraso do operacional (aba Meta) + "Aprovar Tarefas" (Gestão operacional).
-- Cada mudança de vencimento que chega pelo webhook do ClickUp fica registrada com a data anterior e a nova.
-- Só entra na fila de aprovação (needs_review) o ADIAMENTO feito depois que o vencimento anterior já tinha passado.
create table if not exists public.clickup_due_date_changes (
    id bigint generated always as identity primary key,
    task_id text not null,
    previous_due bigint,                 -- vencimento anterior (ms, como o ClickUp manda); null = tarefa não tinha vencimento
    new_due bigint,                      -- vencimento novo (ms); null = vencimento removido
    changed_at timestamptz not null,     -- quando a mudança foi feita no ClickUp
    changed_by_id text,
    changed_by_name text,
    needs_review boolean not null default false,
    status text not null default 'livre' check (status in ('livre', 'pendente', 'contabilizar', 'nao_contabilizar')),
    official_due bigint,                 -- "não contabilizar": nova data oficial da meta (ms; vale até o fim desse dia em São Paulo)
    decided_by text,
    decided_at timestamptz,
    created_at timestamptz not null default now(),
    constraint clickup_due_date_changes_review check ((needs_review and status <> 'livre') or (not needs_review and status = 'livre')),
    constraint clickup_due_date_changes_official check (status <> 'nao_contabilizar' or official_due is not null),
    -- O ClickUp pode entregar o mesmo webhook mais de uma vez: a mesma mudança só entra uma vez.
    constraint clickup_due_date_changes_unique unique nulls not distinct (task_id, previous_due, new_due, changed_at)
);
create index if not exists clickup_due_date_changes_task_idx on public.clickup_due_date_changes (task_id, changed_at);
create index if not exists clickup_due_date_changes_pending_idx on public.clickup_due_date_changes (changed_at desc) where status = 'pendente';

alter table public.clickup_due_date_changes enable row level security;
revoke all on table public.clickup_due_date_changes from anon, authenticated;

-- Time operacional que entra na meta de atraso (Configurações › Meta). Lista de membros do ClickUp:
-- [{"id": "118135361", "name": "Luan Carvalho", "email": "..."}]. O e-mail liga o membro ao login do painel.
insert into public.crm_config (key, value) values ('goal_operational_team', '[]'::jsonb)
on conflict (key) do nothing;
