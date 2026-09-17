alter table public.clickup_command_outbox
    drop constraint if exists clickup_command_outbox_status_check;

alter table public.clickup_command_outbox
    add constraint clickup_command_outbox_status_check
    check (status in ('pending', 'processing', 'delivered', 'simulated', 'retry', 'dead'));

update public.clickup_command_outbox
set status = 'simulated',
    delivered_at = null,
    updated_at = now()
where command_type = 'PREVIEW_AUDIT_TASK'
  and status = 'delivered'
  and payload->'simulation'->>'clickupRequestSent' = 'false';
