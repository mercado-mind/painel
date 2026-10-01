create or replace function public.claim_clickup_pilot_outbox_command(
    p_owner_id uuid,
    p_now timestamptz default now()
)
returns setof public.clickup_command_outbox
language sql
security invoker
set search_path = ''
as $$
    with candidate as (
        select command.id
        from public.clickup_command_outbox as command
        where command.command_type = 'UPSERT_AUDIT_TASK'
          and command.owner_id = p_owner_id
          and command.status in ('pending', 'retry')
          and command.next_attempt_at <= p_now
        order by command.next_attempt_at asc, command.created_at asc
        limit 1
        for update skip locked
    )
    update public.clickup_command_outbox as command
    set status = 'processing', updated_at = p_now
    from candidate
    where command.id = candidate.id
    returning command.*;
$$;

revoke all on function public.claim_clickup_pilot_outbox_command(uuid, timestamptz)
    from public, anon, authenticated;
grant execute on function public.claim_clickup_pilot_outbox_command(uuid, timestamptz)
    to service_role;
