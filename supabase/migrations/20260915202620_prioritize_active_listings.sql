alter table public.ml_listings
add column if not exists display_status_priority smallint
generated always as (
  case
    when status = 'active' then 0
    when status in ('inactive', 'closed', 'deleted') then 2
    else 1
  end
) stored;

create index if not exists idx_ml_listings_owner_display_order
on public.ml_listings (owner_id, display_status_priority, last_synced_at desc, item_id);
