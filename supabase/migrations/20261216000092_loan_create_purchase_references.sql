create function public.loan_create_with_purchase_references(
  p_person_id uuid, p_date date, p_expected_payment_date date, p_notes text,
  p_items jsonb, p_amounts jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  h uuid := public.current_household_id();
  choice record;
  purchase public.transactions;
  source_account uuid;
  portion numeric;
  total numeric := 0;
  selected jsonb := '[]';
  loan_id uuid;
begin
  if h is null or not (public.has_module_access('loans','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para vincular compras';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_typeof(p_amounts) is distinct from 'array'
    or jsonb_array_length(p_amounts) = 0
    or jsonb_array_length(p_items) + jsonb_array_length(p_amounts) > 100 then
    raise exception 'Revisa las compras seleccionadas';
  end if;

  for choice in
    with units as (
      select purchase_id,item_id,sum(quantity) as quantity
      from jsonb_to_recordset(p_items) as i(purchase_id uuid,item_id uuid,quantity numeric)
      group by purchase_id,item_id
    ), purchases as (
      select purchase_id,jsonb_agg(jsonb_build_object('item_id',item_id,'quantity',quantity)) as items,
        null::numeric as amount,false as by_amount
      from units group by purchase_id
      union all
      select purchase_id,null,sum(amount),true
      from jsonb_to_recordset(p_amounts) as a(purchase_id uuid,amount numeric)
      group by purchase_id
    )
    select * from purchases order by purchase_id,by_amount
  loop
    select * into purchase from public.transactions
      where id=choice.purchase_id and household_id=h and type='expense' and status='posted'
      for update;
    if not found then raise exception 'Compra no disponible'; end if;
    if choice.by_amount then
      if jsonb_array_length(purchase.purchase_items)>0 then
        raise exception 'Selecciona unidades para las compras que tienen ítems';
      end if;
      portion := choice.amount;
    else
      select sum(round(i.quantity*(j.value->>'unitCents')::numeric))/100 into portion
        from jsonb_to_recordset(choice.items) i(item_id uuid,quantity numeric)
        join jsonb_array_elements(purchase.purchase_items) j(value) on j.value->>'id'=i.item_id::text;
    end if;
    if portion is null or portion<=0 or round(portion,2)<>portion or portion>purchase.amount then
      raise exception 'Revisa el importe asignado a cada compra';
    end if;
    if source_account is null and exists (
      select 1 from public.accounts a where a.id=purchase.account_id and a.household_id=h and not a.is_archived
    ) then
      source_account := purchase.account_id;
    end if;
    total := total+portion;
    selected := selected || jsonb_build_object('purchase_id',purchase.id,'amount',portion,'items',choice.items);
  end loop;

  loan_id := public.loan_create_for_person(p_person_id,'lent',total,p_date,p_expected_payment_date,p_notes,source_account,true);
  for choice in
    select * from jsonb_to_recordset(selected) as s(purchase_id uuid,amount numeric,items jsonb)
  loop
    perform public.save_loan_purchase_reference(loan_id,choice.purchase_id,choice.amount,null,choice.items);
  end loop;
  return loan_id;
end $$;

revoke all on function public.loan_create_with_purchase_references(uuid,date,date,text,jsonb,jsonb) from public, anon;
grant execute on function public.loan_create_with_purchase_references(uuid,date,date,text,jsonb,jsonb) to authenticated;
