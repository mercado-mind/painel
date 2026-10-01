-- Allow independent weekly, lightweight and manual audit executions.
-- Existing daily-run rows keep their generated run_id and legacy_daily type.

alter table public.ml_robot_daily_runs
    drop constraint if exists ml_robot_daily_runs_pkey;

alter table public.ml_robot_daily_runs
    add constraint ml_robot_daily_runs_pkey primary key (run_id);

alter table public.ml_robot_daily_runs
    drop constraint if exists ml_robot_daily_runs_run_type_check;

alter table public.ml_robot_daily_runs
    add constraint ml_robot_daily_runs_run_type_check
    check (run_type in ('legacy_daily', 'weekly', 'new_items', 'manual'));

create unique index if not exists ml_robot_scheduled_run_unique_idx
    on public.ml_robot_daily_runs (run_date, run_type)
    where run_type <> 'manual';

create index if not exists ml_robot_daily_runs_date_idx
    on public.ml_robot_daily_runs (run_date desc, started_at desc);

create or replace function public.claim_ml_audit_round(
    p_run_id uuid,
    p_owner_id uuid,
    p_limit integer,
    p_mode text,
    p_now timestamptz default now()
)
returns table (
    id uuid,
    owner_id uuid,
    item_id text,
    health_last_checked_at timestamptz,
    health_check_attempts integer
)
language sql
security invoker
set search_path = ''
as $$
    with candidates as (
        select listing.id
        from public.ml_listings as listing
        where listing.owner_id = p_owner_id
          and listing.status = 'active'
          and listing.last_audit_run_id is distinct from p_run_id
          and (
              p_mode <> 'new_items'
              or listing.health_last_checked_at is null
              or listing.next_health_check_at <= p_now
          )
        order by listing.health_last_checked_at asc nulls first, listing.item_id asc
        limit least(greatest(p_limit, 1), 500)
        for update skip locked
    )
    update public.ml_listings as listing
    set last_audit_run_id = p_run_id,
        health_check_status = 'processing',
        health_check_error = null
    from candidates
    where listing.id = candidates.id
    returning listing.id,
              listing.owner_id,
              listing.item_id,
              listing.health_last_checked_at,
              listing.health_check_attempts;
$$;

revoke all on function public.claim_ml_audit_round(uuid, uuid, integer, text, timestamptz)
    from public, anon, authenticated;
grant execute on function public.claim_ml_audit_round(uuid, uuid, integer, text, timestamptz)
    to service_role;

create or replace function public.claim_clickup_outbox_commands(
    p_limit integer,
    p_now timestamptz default now()
)
returns setof public.clickup_command_outbox
language sql
security invoker
set search_path = ''
as $$
    with candidates as (
        select command.id
        from public.clickup_command_outbox as command
        where command.status in ('pending', 'retry')
          and command.next_attempt_at <= p_now
        order by command.next_attempt_at asc, command.created_at asc
        limit least(greatest(p_limit, 1), 20)
        for update skip locked
    )
    update public.clickup_command_outbox as command
    set status = 'processing',
        updated_at = p_now
    from candidates
    where command.id = candidates.id
    returning command.*;
$$;

revoke all on function public.claim_clickup_outbox_commands(integer, timestamptz)
    from public, anon, authenticated;
grant execute on function public.claim_clickup_outbox_commands(integer, timestamptz)
    to service_role;
