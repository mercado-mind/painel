system_logs
create table public.system_logs (
  id uuid not null default gen_random_uuid (),
  level text not null,
  message text not null,
  stack_trace text null,
  context jsonb null default '{}'::jsonb,
  created_at timestamp with time zone null default timezone ('utc'::text, now()),
  constraint system_logs_pkey primary key (id)
) TABLESPACE pg_default;

[
  {
    "policyname": "Apenas admins podem gerenciar logs do sistema",
    "permissive": "PERMISSIVE",
    "roles": "{public}",
    "cmd": "ALL",
    "has_using": true,
    "using_expression": "(EXISTS ( SELECT 1\n   FROM user_roles\n  WHERE ((user_roles.user_id = auth.uid()) AND (user_roles.role = 'admin'::text))))",
    "has_with_check": false,
    "with_check_expression": null
  }
]


system_announcements
create table public.system_announcements (
  id uuid not null default gen_random_uuid (),
  title text not null,
  message text not null,
  target_role text not null default 'all'::text,
  exclude_saas boolean null default false,
  is_active boolean null default true,
  created_at timestamp with time zone null default timezone ('utc'::text, now()),
  expires_at timestamp with time zone null,
  created_by uuid null,
  constraint system_announcements_pkey primary key (id),
  constraint system_announcements_created_by_fkey foreign KEY (created_by) references auth.users (id)
) TABLESPACE pg_default;

[
  {
    "policyname": "Apenas admins podem gerenciar avisos",
    "permissive": "PERMISSIVE",
    "roles": "{public}",
    "cmd": "ALL",
    "has_using": true,
    "using_expression": "(EXISTS ( SELECT 1\n   FROM user_roles\n  WHERE ((user_roles.user_id = auth.uid()) AND (user_roles.role = 'admin'::text))))",
    "has_with_check": false,
    "with_check_expression": null
  },
  {
    "policyname": "Qualquer usuario autenticado pode ver avisos",
    "permissive": "PERMISSIVE",
    "roles": "{public}",
    "cmd": "SELECT",
    "has_using": true,
    "using_expression": "(auth.role() = 'authenticated'::text)",
    "has_with_check": false,
    "with_check_expression": null
  }
]


support_ticket
create table public.support_tickets (
  id uuid not null default gen_random_uuid (),
  user_id uuid not null,
  task_id text not null,
  title text not null,
  description text null,
  status text not null default 'open'::text,
  clickup_url text null,
  created_at timestamp with time zone null default now(),
  updated_at timestamp with time zone null default now(),
  constraint support_tickets_pkey primary key (id),
  constraint support_tickets_task_id_key unique (task_id),
  constraint support_tickets_user_id_fkey foreign KEY (user_id) references auth.users (id) on delete CASCADE
) TABLESPACE pg_default;

create trigger update_support_tickets_updated_at BEFORE
update on support_tickets for EACH row
execute FUNCTION update_updated_at_column ();

[
  {
    "policyname": "Admins can manage tickets",
    "permissive": "PERMISSIVE",
    "roles": "{authenticated}",
    "cmd": "ALL",
    "has_using": true,
    "using_expression": "has_role(auth.uid(), 'admin'::app_role)",
    "has_with_check": true,
    "with_check_expression": "has_role(auth.uid(), 'admin'::app_role)"
  },
  {
    "policyname": "Users can create their own tickets",
    "permissive": "PERMISSIVE",
    "roles": "{authenticated}",
    "cmd": "INSERT",
    "has_using": false,
    "using_expression": null,
    "has_with_check": true,
    "with_check_expression": "(auth.uid() = user_id)"
  },
  {
    "policyname": "Users can view their own tickets",
    "permissive": "PERMISSIVE",
    "roles": "{authenticated}",
    "cmd": "SELECT",
    "has_using": true,
    "using_expression": "(auth.uid() = user_id)",
    "has_with_check": false,
    "with_check_expression": null
  }
]

ml_listings
create table public.ml_listings (
  id uuid not null default gen_random_uuid (),
  owner_id uuid not null,
  item_id text not null,
  title text null,
  price numeric null,
  available_quantity integer null,
  status text null,
  permalink text null,
  thumbnail text null,
  catalog_listing boolean null default false,
  date_created timestamp with time zone null,
  last_synced_at timestamp with time zone null default now(),
  sku text null,
  original_price numeric null,
  logistic_type text null,
  constraint ml_listings_pkey primary key (id),
  constraint ml_listings_item_owner_unique unique (item_id, owner_id)
) TABLESPACE pg_default;

[
  {
    "policyname": "Users can delete their own listings cache",
    "permissive": "PERMISSIVE",
    "roles": "{public}",
    "cmd": "DELETE",
    "has_using": true,
    "using_expression": "(auth.uid() = owner_id)",
    "has_with_check": false,
    "with_check_expression": null
  },
  {
    "policyname": "Users can insert their own listings cache",
    "permissive": "PERMISSIVE",
    "roles": "{public}",
    "cmd": "INSERT",
    "has_using": false,
    "using_expression": null,
    "has_with_check": true,
    "with_check_expression": "(auth.uid() = owner_id)"
  },
  {
    "policyname": "Users can update their own listings cache",
    "permissive": "PERMISSIVE",
    "roles": "{public}",
    "cmd": "UPDATE",
    "has_using": true,
    "using_expression": "(auth.uid() = owner_id)",
    "has_with_check": false,
    "with_check_expression": null
  },
  {
    "policyname": "Users can view their own listings cache",
    "permissive": "PERMISSIVE",
    "roles": "{public}",
    "cmd": "SELECT",
    "has_using": true,
    "using_expression": "(auth.uid() = owner_id)",
    "has_with_check": false,
    "with_check_expression": null
  }
]


ml_item_health_cache
create table public.ml_item_health_cache (
  id uuid not null default gen_random_uuid (),
  item_id text not null,
  owner_id uuid not null,
  health_score numeric null,
  health_level text null,
  health_pending_titles jsonb null default '[]'::jsonb,
  experience_color text null,
  experience_value numeric null,
  experience_summary text null,
  last_updated timestamp with time zone null default now(),
  constraint ml_item_health_cache_pkey primary key (id),
  constraint ml_item_health_cache_item_owner_key unique (item_id, owner_id)
) TABLESPACE pg_default;