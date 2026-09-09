alter table public.clickup_tasks
    add column if not exists ads_quantity integer not null default 0 check (ads_quantity >= 0),
    add column if not exists research_quantity integer not null default 0 check (research_quantity >= 0),
    add column if not exists is_completed boolean not null default false,
    add column if not exists assignee_ids text[] not null default '{}'::text[];

update public.clickup_tasks
set
    ads_quantity = case
        when parent_id is null
         and lower(trim(translate(coalesce(list_name, task_data #>> '{list,name}', ''),
             'ÁÀÃÂÄÉÈÊËÍÌÎÏÓÒÕÔÖÚÙÛÜÇáàãâäéèêëíìîïóòõôöúùûüç',
             'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc'))) = 'demanda anuncio'
        then 3 else 0 end,
    research_quantity = case
        when parent_id is null and is_market_research then coalesce((
            select case
                when coalesce(field->>'value', '') ~ '^\s*\d+\s*$' then (field->>'value')::integer
                else 0
            end
            from jsonb_array_elements(coalesce(task_data->'custom_fields', '[]'::jsonb)) field
            where field->>'name' = 'Qntd de produto'
            limit 1
        ), 0)
        else 0 end,
    is_completed = date_done is not null
        or status_type = 'closed'
        or lower(coalesce(status, '')) in ('complete', 'completed', 'closed', 'concluido', 'concluÃ­do'),
    assignee_ids = coalesce(array(
        select coalesce(member->>'id', case
            when lower(coalesce(member->>'email', '')) = 'henrique@mercadomind.com.br' then '118123786'
            when lower(coalesce(member->>'email', '')) = 'vitor.rocha@mercadomind.com.br' then '118082437'
            when lower(coalesce(member->>'email', '')) = 'caua.santos@mercadomind.com.br' then '106049124'
            when lower(coalesce(member->>'email', '')) = 'kaue@mercadomind.com.br' then '106048501'
            when lower(coalesce(member->>'email', '')) = 'adm@mercadomind.com.br' then '106047005'
        end)
        from jsonb_array_elements(coalesce(task_data->'assignees', '[]'::jsonb)) member
        where coalesce(member->>'id', member->>'email') is not null
    ), '{}'::text[]);

create index if not exists clickup_tasks_delivery_cycle_idx
    on public.clickup_tasks (list_id, due_date)
    include (ads_quantity, research_quantity, is_completed)
    where parent_id is null and deleted_at is null and due_date is not null;

create index if not exists clickup_tasks_assignee_ids_idx
    on public.clickup_tasks using gin (assignee_ids)
    where parent_id is null and deleted_at is null;

create table if not exists public.clickup_task_assignment_settings (
    setting_key text primary key,
    assignee_ids text[] not null default '{}'::text[],
    updated_by uuid references auth.users(id) on delete set null,
    updated_at timestamptz not null default now(),
    constraint clickup_task_assignment_settings_key_check check (setting_key in (
        'ad_parent', 'ad_image', 'ad_creation', 'general', 'market_research'
    ))
);

insert into public.clickup_task_assignment_settings (setting_key, assignee_ids)
values
    ('ad_parent', array['106048501', '106049124']),
    ('ad_image', array['106048501', '106049124']),
    ('ad_creation', array['106049124']),
    ('general', array['106049124']),
    ('market_research', array['106049124'])
on conflict (setting_key) do nothing;

alter table public.clickup_task_assignment_settings enable row level security;
revoke all on table public.clickup_task_assignment_settings from anon, authenticated;
grant all on table public.clickup_task_assignment_settings to service_role;

comment on column public.clickup_tasks.ads_quantity is
    'Quantidade de anuncios representada pela tarefa-pai; atualizada idempotentemente pelo webhook.';
comment on column public.clickup_tasks.research_quantity is
    'Quantidade de produtos de pesquisa representada pela tarefa-pai; atualizada idempotentemente pelo webhook.';
comment on column public.clickup_tasks.is_completed is
    'Estado de conclusao normalizado para consultas operacionais sem leitura do payload JSON.';
comment on column public.clickup_tasks.assignee_ids is
    'IDs normalizados dos responsaveis para filtros operacionais indexados.';
comment on table public.clickup_task_assignment_settings is
    'Configuracao backend-only dos responsaveis usados nas tarefas criadas pelo painel.';
