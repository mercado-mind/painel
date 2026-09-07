create index if not exists market_research_clickup_task_timestamp_idx
    on public.market_research (clickup_task_id, timestamp desc);

create index if not exists clickup_tasks_market_research_list_created_idx
    on public.clickup_tasks (list_id, date_created desc)
    where deleted_at is null and parent_id is null and is_market_research = true;

grant select on table public.client_onboarding_links to authenticated;

drop policy if exists "Staff can read onboarding link status" on public.client_onboarding_links;
create policy "Staff can read onboarding link status"
    on public.client_onboarding_links
    for select
    to authenticated
    using (
        exists (
            select 1
            from public.user_roles
            where user_roles.user_id = auth.uid()
              and user_roles.role in ('admin', 'funcionario')
        )
    );

do $$
begin
    if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'client_onboarding_links'
    ) then
        alter publication supabase_realtime add table public.client_onboarding_links;
    end if;
end $$;
