-- PRJ-TI-008 — Central de Marketing do @kaue.fontana: ClickUp -> Supabase (fase A).
-- NÃO APLICAR sem aprovação do Kaue. Aplicar primeiro em homologação.
-- Somente aditiva: cria tabelas novas com prefixo central_ e o bucket privado central-midias.
-- Acesso só pelo backend (service_role), no padrão de 20261028135815_marketing_persistent_storage.sql.

-- ---------- posts (substitui a lista 901318391679 "Gestor fontana") ----------
create table public.central_posts (
  id uuid primary key default gen_random_uuid(),
  clickup_id text unique,                     -- id legado do ClickUp (chave do upsert da importação)
  perfil text not null default 'kaue.fontana',
  nome text not null,                         -- "@kaue.fontana — DD/MM — Formato — tema (HHh)"
  status text not null default 'revisão' check (status in ('revisão','aprovado','postado','stand-by','fechado')),
  tags text[] not null default '{}',
  due_at timestamptz,
  descricao text not null default '',
  descricao_md text not null default '',
  ig_media_id text unique,                    -- trava de publicação dupla (publicador)
  url_legado text,
  criado_por text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  versao integer not null default 1 check (versao > 0)
);
create index central_posts_due_idx on public.central_posts(due_at, id);
create index central_posts_status_due_idx on public.central_posts(status, due_at);
create index central_posts_tags_idx on public.central_posts using gin(tags);

-- ---------- mídias (anexos, na ordem dos slides) ----------
create table public.central_midias (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.central_posts(id) on delete cascade,
  clickup_attachment_id text unique,
  ordem integer not null default 0,
  titulo text not null default '',
  extensao text not null default '',
  tipo text not null check (tipo in ('imagem','video','pdf','outro')),
  storage_path text not null unique,          -- caminho dentro do bucket central-midias
  tamanho bigint,
  largura integer,
  altura integer,
  duracao_s numeric,
  criado_em timestamptz not null default now()
);
create index central_midias_post_idx on public.central_midias(post_id, ordem);

-- ---------- comentários (pedidos de correção e histórico; base dos AJ-nnn) ----------
create table public.central_comentarios (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.central_posts(id) on delete cascade,
  clickup_comment_id text unique,
  autor text not null default '',
  tipo text not null default 'pedido' check (tipo in ('pedido','resposta','sistema')),
  texto text not null,
  criado_em timestamptz not null default now(),
  resolvido_em timestamptz
);
create index central_comentarios_post_idx on public.central_comentarios(post_id, criado_em);

-- ---------- eventos do sistema (substitui a lista "Central — Sistema" 1400480000009940) ----------
-- rodadas, caixinha do dia, revisões/sugestões com IA, banco de fotos, resumo do dia e radar.
create table public.central_eventos (
  id uuid primary key default gen_random_uuid(),
  clickup_id text unique,
  tipo text not null check (tipo in ('rodada','caixinha','sugestao','fotos','resumo','radar','outro')),
  nome text not null,
  status text not null default '',
  tags text[] not null default '{}',
  descricao text not null default '',
  descricao_md text not null default '',
  dia date,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  criado_por text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  versao integer not null default 1 check (versao > 0)
);
create index central_eventos_tipo_idx on public.central_eventos(tipo, criado_em desc);
create index central_eventos_tags_idx on public.central_eventos using gin(tags);
create index central_eventos_dia_idx on public.central_eventos(tipo, dia) where dia is not null;

-- ---------- auditoria (quem mudou o quê) ----------
create table public.central_auditoria (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro_id uuid not null,
  acao text not null check (acao in ('insert','update','delete')),
  quem text,
  antes jsonb,
  depois jsonb,
  em timestamptz not null default now()
);
create index central_auditoria_registro_idx on public.central_auditoria(tabela, registro_id, em desc);

-- ---------- atualizado_em + versao (concorrência otimista: update ... where versao = :lida) ----------
create function public.central_touch() returns trigger
language plpgsql security invoker set search_path = public, pg_catalog as $$
begin
  new.atualizado_em := now();
  new.versao := old.versao + 1;
  return new;
end $$;
create trigger central_posts_touch before update on public.central_posts for each row execute function public.central_touch();
create trigger central_eventos_touch before update on public.central_eventos for each row execute function public.central_touch();

-- ---------- RLS: só backend ----------
alter table public.central_posts enable row level security;
alter table public.central_midias enable row level security;
alter table public.central_comentarios enable row level security;
alter table public.central_eventos enable row level security;
alter table public.central_auditoria enable row level security;
revoke all on public.central_posts, public.central_midias, public.central_comentarios, public.central_eventos, public.central_auditoria from public, anon, authenticated;
grant select, insert, update, delete on public.central_posts, public.central_midias, public.central_comentarios, public.central_eventos to service_role;
grant select, insert on public.central_auditoria to service_role;
create policy central_posts_backend_only on public.central_posts for all to service_role using (true) with check (true);
create policy central_midias_backend_only on public.central_midias for all to service_role using (true) with check (true);
create policy central_comentarios_backend_only on public.central_comentarios for all to service_role using (true) with check (true);
create policy central_eventos_backend_only on public.central_eventos for all to service_role using (true) with check (true);
create policy central_auditoria_backend_only on public.central_auditoria for all to service_role using (true) with check (true);
revoke all on function public.central_touch() from public, anon, authenticated;

-- ---------- bucket privado de mídias (sem policy para anon/authenticated: só service_role e URL assinada) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('central-midias', 'central-midias', false, 524288000,
        array['image/png','image/jpeg','image/webp','video/mp4','video/quicktime','application/pdf'])
on conflict (id) do nothing;
