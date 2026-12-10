create function public.edit_loan_repayment(
  p_id uuid,p_amount numeric,p_date date,p_account_id uuid,p_notes text,p_items jsonb default null
) returns void language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); movement public.transactions; loan public.loans;
  item record; known record; total bigint:=0;
begin
  if h is null or not (public.has_module_access('loans','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para editar abonos';
  end if;
  select * into movement from public.transactions where id=p_id and household_id=h and status='posted'
    and (created_by=auth.uid() or public.is_admin());
  if not found then raise exception 'Abono no disponible'; end if;
  select * into loan from public.loans where id=movement.loan_id and household_id=h for update;
  if not found or (loan.direction='lent' and movement.type<>'loan_repayment')
    or (loan.direction='borrowed' and movement.type<>'loan_out') then raise exception 'Abono no disponible'; end if;
  select * into movement from public.transactions where id=p_id and household_id=h and status='posted' for update;
  if not found then raise exception 'Abono no disponible'; end if;
  if p_items is not null then
    if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 100 then
      raise exception 'Revisa las partidas del abono';
    end if;
    for item in select loan_item_id,sum(amount_cents) as cents
      from jsonb_to_recordset(p_items) v(loan_item_id uuid,amount_cents bigint) group by loan_item_id
    loop
      select round(i.quantity*i.unit_cents)-coalesce((select sum(r.amount_cents)
        from public.loan_item_repayments r where r.loan_item_id=i.id and r.transaction_id<>p_id),0) as available,
        false as reference into known
      from public.loan_item_repayments line join public.loan_purchase_items i on i.id=line.loan_item_id
      where line.transaction_id=p_id and i.id=item.loan_item_id;
      if not found then
        select (v->>'pendingCents')::numeric+line.amount_cents as available,true as reference into known
        from public.loan_reference_item_payments line
        cross join lateral jsonb_array_elements(public.loan_reference_items(loan.id)) v
        where line.transaction_id=p_id and line.item_id=item.loan_item_id and v->>'id'=line.item_id::text;
      end if;
      if not found or item.cents is null or item.cents<=0 or item.cents>known.available then
        raise exception 'Revisa el importe pendiente de cada ítem';
      end if;
      if known.reference then
        update public.loan_reference_item_payments set amount_cents=item.cents where transaction_id=p_id and item_id=item.loan_item_id;
      else
        update public.loan_item_repayments set amount_cents=item.cents where transaction_id=p_id and loan_item_id=item.loan_item_id;
      end if;
      total:=total+item.cents;
    end loop;
    if total<>(select coalesce(sum(amount_cents),0) from public.loan_item_repayments where transaction_id=p_id)
      +(select coalesce(sum(amount_cents),0) from public.loan_reference_item_payments where transaction_id=p_id) then
      raise exception 'Incluye todos los ítems del abono';
    end if;
    p_amount:=total/100.0;
    perform set_config('casa_finanzas.edit_item_payment',p_id::text,true);
  end if;
  if p_date is null or p_date<loan.date or not isfinite(p_date) or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then
    raise exception 'Revisa la fecha y el importe del abono';
  end if;
  if not exists(select 1 from public.accounts a where a.id=p_account_id and a.household_id=h
    and a.type<>'credit_card' and (not a.is_archived or a.id=movement.account_id)) then raise exception 'Cuenta no disponible'; end if;
  update public.transactions set amount=p_amount,date=p_date,account_id=p_account_id,notes=nullif(trim(p_notes),'')
    where id=p_id and household_id=h;
  perform set_config('casa_finanzas.edit_item_payment','',true);
end $$;
revoke all on function public.edit_loan_repayment(uuid,numeric,date,uuid,text,jsonb) from public,anon;
grant execute on function public.edit_loan_repayment(uuid,numeric,date,uuid,text,jsonb) to authenticated;

create or replace function public.guard_itemized_transactions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.type = 'loan_out' and exists (select 1 from public.loan_purchase_items where loan_id = old.loan_id) then
      raise exception 'La salida pertenece a un préstamo con compras vinculadas';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and new.type = 'loan_out'
    and (new.amount, new.status, new.account_id) is distinct from (old.amount, old.status, old.account_id)
    and exists (select 1 from public.loan_purchase_items where loan_id = old.loan_id) then
    raise exception 'El monto, origen y estado de esta salida provienen de las compras vinculadas';
  end if;
  if tg_op = 'UPDATE' and (
    (new.purchase_items, new.type, new.status, new.account_id) is distinct from
    (old.purchase_items, old.type, old.status, old.account_id)
  ) and exists (select 1 from public.loan_purchase_items where purchase_id = old.id) then
    raise exception 'Quita primero los vínculos del préstamo para cambiar los ítems o la cuenta de compra';
  end if;
  if tg_op = 'UPDATE' and new.amount is distinct from old.amount and new.type = 'expense'
    and new.amount * 100 < (select coalesce(sum((item->>'unitCents')::numeric * (item->>'quantity')::numeric), 0)
      from jsonb_array_elements(new.purchase_items) item) then
    raise exception 'El monto no puede ser menor que el total de ítems';
  end if;
  if new.type = 'loan_repayment'  and exists (select 1 from public.loan_purchase_items where loan_id = new.loan_id) then
    if tg_op = 'INSERT' and current_setting('casa_finanzas.loan_item_repayment', true) is distinct from new.loan_id::text then
      raise exception 'Selecciona los ítems para registrar el abono';
    end if;
    if tg_op = 'UPDATE' and not (new.status=old.status and current_setting('casa_finanzas.edit_item_payment',true) is not distinct from old.id::text) and (new.amount, new.status) is distinct from (old.amount, old.status) then
      raise exception 'Registra un nuevo abono para corregir sus importes por ítem';
    end if;
  end if;
  return new;
end $$;

create or replace function public.guard_reference_item_payment() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.loan_reference_item_payments a where a.transaction_id=old.id)
    and not ((new.status,new.type,new.loan_id) is not distinct from (old.status,old.type,old.loan_id) and current_setting('casa_finanzas.edit_item_payment',true) is not distinct from old.id::text) and (new.amount,new.status,new.type,new.loan_id) is distinct from (old.amount,old.status,old.type,old.loan_id) then
    raise exception 'Corrige el abono desde el préstamo para conservar su desglose';
  end if;
  return new;
end $$;
