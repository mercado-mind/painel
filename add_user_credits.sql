-- 1. Criação/Ajuste da Tabela
create table if not exists public.user_credits (
  id uuid not null default gen_random_uuid (),
  user_id uuid not null,
  credit_type text not null default 'estudio_pro',
  free_balance numeric not null default 0, -- Saldo que reseta todo mês
  paid_balance numeric not null default 0, -- Saldo que o usuário compra
  last_refill_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  constraint user_credits_pkey primary key (id),
  constraint user_credits_user_id_key unique (user_id, credit_type),
  constraint user_credits_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade
);

-- 2. Função para o Novo Usuário (1000 créditos grátis)
create or replace function public.handle_new_user_credits()
returns trigger as $$
begin
  insert into public.user_credits (user_id, credit_type, free_balance, paid_balance)
  values (new.id, 'estudio_pro', 1000, 0);
  return new;
end;
$$ language plpgsql security definer;

-- 3. Trigger de criação automática
-- Nota: Usamos 'drop trigger if exists' para evitar erro se rodar de novo
drop trigger if exists on_auth_user_created_credits on auth.users;
create trigger on_auth_user_created_credits
  after insert on auth.users
  for each row execute procedure public.handle_new_user_credits();

-- 4. Função de Renovação Mensal (Para ser chamada via API/Cron)
create or replace function public.reset_monthly_credits()
returns void as $$
begin
  update public.user_credits
  set 
    free_balance = 1000,
    last_refill_at = now()
  where credit_type = 'estudio_pro';
end;
$$ language plpgsql security definer;
-- 5. Trigger para atualizar o campo updated_at
drop trigger if exists update_user_credits_updated_at on public.user_credits;
create trigger update_user_credits_updated_at
  before update on public.user_credits
  for each row execute function update_updated_at_column();
