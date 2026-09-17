-- Atomic claim dedicated to development-only ClickUp delivery simulations.
-- It cannot claim real outbox commands.
create or replace function public.claim_clickup_preview_outbox_commands(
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
        where command.command_type = 'PREVIEW_AUDIT_TASK'
          and command.status in ('pending', 'retry')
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

revoke all on function public.claim_clickup_preview_outbox_commands(integer, timestamptz)
    from public, anon, authenticated;
grant execute on function public.claim_clickup_preview_outbox_commands(integer, timestamptz)
    to service_role;
