-- Gestão de usuários › acessos extras: além das abas do cargo, o admin libera Marketing, Comercial e/ou Meta por usuário.
alter table public.user_roles add column if not exists extra_access text[] not null default '{}';
alter table public.user_roles drop constraint if exists user_roles_extra_access_valid;
alter table public.user_roles add constraint user_roles_extra_access_valid check (extra_access <@ array['marketing', 'comercial', 'meta']::text[]);
-- Quem foi criado como "meta_operacional" (versão anterior desta tela) vira funcionário com acesso à Meta.
update public.user_roles set role = 'funcionario', extra_access = array['meta']::text[] where role = 'meta_operacional';
