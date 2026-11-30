-- Fracciones de un ítem en un préstamo: "compré 1 bolsa de comida del perro y mi
-- hermano paga la mitad" → 0.5 del ítem. La compra sigue con sus unidades; solo la
-- asignación acepta hasta 3 decimales. Cada porción se redondea al centavo
-- (round(cantidad × centavos)) igual en el total del préstamo y en lo pendiente.
alter table public.loan_purchase_items alter column quantity type numeric(10,3);

create or replace function public.loan_create_from_purchases(
  p_person_id uuid, p_date date, p_expected_payment_date date, p_notes text, p_items jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  h uuid := public.current_household_id();
  line record;
  purchase public.transactions;
  item jsonb;
  allocated numeric;
  account uuid;
  purchase_items_total numeric;
  total bigint := 0;
  selected jsonb := '[]'::jsonb;
  result uuid;
begin
  if h is null or not (public.has_module_access('loans','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para vincular compras';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Selecciona los ítems del préstamo';
  end if;
  for line in
    select purchase_id, item_id, sum(quantity) quantity
    from jsonb_to_recordset(p_items) as i(purchase_id uuid, item_id uuid, quantity numeric)
    group by purchase_id, item_id order by purchase_id, item_id
  loop
    select * into purchase from public.transactions
      where id = line.purchase_id and household_id = h and type = 'expense' and status = 'posted' for update;
    if not found then raise exception 'Compra no disponible'; end if;
    select sum((value->>'quantity')::numeric * (value->>'unitCents')::numeric)
      into purchase_items_total from jsonb_array_elements(purchase.purchase_items);
    if purchase_items_total > purchase.amount * 100 then
      raise exception 'El total de los ítems supera el monto de la compra';
    end if;
    select value into item from jsonb_array_elements(purchase.purchase_items) where value->>'id' = line.item_id::text;
    if not found or line.quantity is null or line.quantity <= 0 or line.quantity <> round(line.quantity, 3) or (item->>'unitCents')::bigint <= 0 then
      raise exception 'Ítem o cantidad inválidos';
    end if;
    select coalesce(sum(quantity), 0) into allocated from public.loan_purchase_items
      where purchase_id = line.purchase_id and item_id = line.item_id;
    if line.quantity + allocated > (item->>'quantity')::numeric then
      raise exception 'La cantidad supera las unidades disponibles en %', item->>'name';
    end if;
    account := coalesce(account, purchase.account_id);
    total := total + round(line.quantity * (item->>'unitCents')::bigint)::bigint;
    selected := selected || jsonb_build_object(
      'purchase_id', purchase.id, 'item_id', line.item_id, 'name', item->>'name',
      'quantity', line.quantity, 'unit_cents', item->'unitCents'
    );
  end loop;
  result := public.loan_create_for_person(p_person_id, 'lent', total / 100.0, p_date, p_expected_payment_date, p_notes, account, true);
  insert into public.loan_purchase_items(loan_id, purchase_id, item_id, name, quantity, unit_cents)
    select result, purchase_id, item_id, name, quantity, unit_cents
    from jsonb_to_recordset(selected) as i(purchase_id uuid, item_id uuid, name text, quantity numeric, unit_cents bigint);
  return result;
end $$;

create or replace function public.loan_repay_items(
  p_loan_id uuid, p_date date, p_account_id uuid, p_items jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  line record;
  available bigint;
  total bigint := 0;
  result uuid;
begin
  if not (public.has_module_access('loans','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para registrar abonos';
  end if;
  perform 1 from public.loans where id = p_loan_id and household_id = public.current_household_id() and direction = 'lent' for update;
  if not found then raise exception 'Préstamo no disponible'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Selecciona los ítems que vas a abonar';
  end if;
  for line in select loan_item_id, sum(amount_cents) amount_cents
      from jsonb_to_recordset(p_items) as i(loan_item_id uuid, amount_cents bigint) group by loan_item_id
  loop
    select round(i.quantity * i.unit_cents)::bigint - coalesce((select sum(r.amount_cents) from public.loan_item_repayments r where r.loan_item_id = i.id), 0)
      into available from public.loan_purchase_items i where i.id = line.loan_item_id and i.loan_id = p_loan_id;
    if not found or line.amount_cents is null or line.amount_cents <= 0 or line.amount_cents > available then
      raise exception 'El abono supera lo pendiente de un ítem o contiene un importe inválido';
    end if;
    total := total + line.amount_cents;
  end loop;
  perform set_config('casa_finanzas.loan_item_repayment', p_loan_id::text, true);
  result := public.loan_repay(p_loan_id, total / 100.0, p_date, p_account_id);
  insert into public.loan_item_repayments(loan_item_id, transaction_id, amount_cents)
    select loan_item_id, result, sum(amount_cents)
    from jsonb_to_recordset(p_items) as i(loan_item_id uuid, amount_cents bigint) group by loan_item_id;
  return result;
end $$;
