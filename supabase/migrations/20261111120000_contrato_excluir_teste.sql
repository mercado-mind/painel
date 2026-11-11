-- Excluir contrato de teste (Jurídico › Contratos). O bloqueio geral continua: contrato não se exclui.
-- Exceção única, conferida aqui no banco: contrato CANCELADO, sem parcela, recibo, lançamento ou vínculo
-- financeiro legado, e que não foi renovado por outro contrato. Só pela função abaixo (service_role).

create or replace function public.contracts_block_delete()
returns trigger language plpgsql as $$
begin
    if coalesce(current_setting('app.allow_contract_delete', true), '') = 'on' then
        return old;
    end if;
    raise exception 'Contrato não pode ser excluído; cancele com data e motivo.';
end $$;

create or replace function public.delete_test_contract(p_id bigint, p_actor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record;
begin
    select id, store_name, status into c from contracts where id = p_id for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'Contrato não encontrado.'); end if;
    if c.status <> 'cancelado' then
        return jsonb_build_object('ok', false, 'error', 'Só dá para excluir contrato cancelado. Cancele primeiro.');
    end if;
    if exists (select 1 from fin_installments where contract_id = p_id)
       or exists (select 1 from contract_receipts where contract_id = p_id)
       or exists (select 1 from fin_entries where contract_id = p_id)
       or exists (select 1 from fin_legacy_contracts where contract_id = p_id) then
        return jsonb_build_object('ok', false, 'error', 'Este contrato tem recebimentos ou lançamentos no financeiro e não pode ser excluído.');
    end if;
    if exists (select 1 from contracts where previous_contract_id = p_id) then
        return jsonb_build_object('ok', false, 'error', 'Este contrato foi renovado por outro contrato e não pode ser excluído.');
    end if;
    update client_onboarding_links set contract_id = null where contract_id = p_id;
    perform set_config('app.allow_contract_delete', 'on', true);
    delete from contracts where id = p_id;
    perform set_config('app.allow_contract_delete', 'off', true);
    insert into system_logs (id, level, message, context, created_at)
    values (gen_random_uuid(), 'warn', 'Contrato excluído (teste)',
            jsonb_build_object('contract_id', p_id, 'store_name', c.store_name, 'deleted_by', p_actor), now());
    return jsonb_build_object('ok', true, 'id', p_id, 'storeName', c.store_name);
end $$;

revoke all on function public.delete_test_contract(bigint, text) from public, anon, authenticated;
grant execute on function public.delete_test_contract(bigint, text) to service_role;
