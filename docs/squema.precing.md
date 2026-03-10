```sql
create table public.item_pricing (
  id uuid not null default gen_random_uuid (),
  item_id text null,
  owner_id uuid null default auth.uid (),
  cost_price numeric null,
  final_price numeric null,
  created_at timestamp with time zone null default now(),
  updated_at timestamp with time zone null default now(),
  ml_fee numeric null,
  tax_amount numeric null,
  profit numeric null,
  profit_margin numeric null,
  shipping_cost numeric null,
  category_id text null,
  listing_type_id text null,
  title text null,
  extra_cost numeric null default 0,
  constraint item_pricing_pkey primary key (id),
  constraint item_pricing_item_owner_unique unique (item_id, owner_id)
) TABLESPACE pg_default;