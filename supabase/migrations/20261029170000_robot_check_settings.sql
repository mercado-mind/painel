-- Configuração do robô diário: o que ele consulta, se cria tarefa no ClickUp e os limites.
-- A linha ROBOT_MASTER é o botão geral "Robô ativo / desativado" (começa desligado).
create table if not exists public.robot_check_settings (
  key text primary key,
  label text not null,
  description text not null,
  ml_query text,
  enabled boolean not null default false,
  creates_task boolean not null default true,
  threshold jsonb,
  sort int not null default 100,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- O que o robô encontrou em cada rodada (para as contagens na tela).
create table if not exists public.robot_check_findings (
  run_day date not null,
  owner_id text not null,
  check_key text not null,
  item_id text not null,
  label text,
  detail text,
  created_at timestamptz not null default now(),
  primary key (run_day, owner_id, check_key, item_id)
);
create index if not exists robot_check_findings_day_idx on public.robot_check_findings(run_day, check_key);

alter table public.robot_check_settings enable row level security;
alter table public.robot_check_findings enable row level security;
revoke all on public.robot_check_settings, public.robot_check_findings from public, anon, authenticated;
grant select, insert, update, delete on public.robot_check_settings, public.robot_check_findings to service_role;
create policy robot_check_settings_backend_only on public.robot_check_settings for all to service_role using (true) with check (true);
create policy robot_check_findings_backend_only on public.robot_check_findings for all to service_role using (true) with check (true);

insert into public.robot_check_settings (key, label, description, ml_query, enabled, creates_task, threshold, sort) values
  ('ROBOT_MASTER', 'Robô ativo', 'Liga ou desliga o robô inteiro. Desligado, a rodada das 03h não consulta nada.', null, false, false, null, 0),
  ('FULL_INVENTORY_LOW_HEALTH', 'Full com saúde baixa', 'Anúncios ativos no Full com saúde abaixo do limite (estoque parado).', 'users/{id}/items/search?logistic_type=fulfillment + items?attributes=health', true, true, '{"health_below": 0.3}', 10),
  ('COMPETITION', 'Perdendo no catálogo', 'Anúncios de catálogo que não estão ganhando (status diferente de winning).', 'users/{id}/items/search?catalog_listing=true + items/{id}/price_to_win', true, true, null, 20),
  ('CATALOG_ELIGIBILITY', 'Elegível ao catálogo', 'Anúncios elegíveis ao catálogo que ainda não entraram.', 'users/{id}/items/search?tags=catalog_listing_eligible', true, true, null, 30),
  ('PRICE_PANEL_VS_ML', 'Preço painel × Mercado Livre', 'Preço atual no ML diferente do preço calculado no painel acima do limite.', 'item_pricing (painel) + items/{id}/prices', true, true, '{"diff_above": 3, "max_items": 100}', 40),
  ('PRICE_TO_WIN_GAP', 'Preço × preço para ganhar o catálogo', 'Nosso preço acima do preço que o ML indica para ganhar o catálogo.', 'items/{id}/price_to_win', true, true, '{"diff_above": 0}', 50),
  ('MODERATION', 'Moderações e pausados', 'Anúncios em revisão, pausados ou com foto de baixa qualidade, com o motivo da moderação.', 'users/{id}/items/search?status=under_review|paused + moderations/last_moderation', false, true, null, 60),
  ('INCORRECT_CATEGORY', 'Categoria divergente', 'Anúncios recentes cuja categoria difere da sugerida pelo ML.', 'items + domain_discovery', false, true, null, 70),
  ('PURCHASE_EXPERIENCE_ISSUE', 'Experiência de compra', 'Anúncios com nota de experiência de compra abaixo do limite da conta.', 'reputation/items/{id}/purchase_experience', false, true, null, 80),
  ('QUALITY_UP_PROMOTIONS', 'Qualidade: promoções', 'O ML recomenda ativar promoções no anúncio.', 'item/{id}/performance', false, true, null, 90),
  ('QUALITY_UP_PRICE', 'Qualidade: preço/atacado', 'O ML recomenda ajustar preço ou preço de atacado.', 'item/{id}/performance', false, true, null, 91),
  ('QUALITY_UP_PICTURES', 'Qualidade: imagens', 'O ML recomenda melhorar as fotos.', 'item/{id}/performance', false, true, null, 92),
  ('QUALITY_UP_TECHNICAL_SPECIFICATIONS_MAIN', 'Qualidade: ficha técnica', 'O ML recomenda completar a ficha técnica.', 'item/{id}/performance', false, true, null, 93),
  ('QUALITY_UP_GTIN', 'Qualidade: código universal (GTIN)', 'O ML recomenda informar o código universal do produto.', 'item/{id}/performance', false, true, null, 94)
on conflict (key) do nothing;
