create table public.loan_purchase_references (
  loan_id uuid not null,
  purchase_id uuid not null,
  household_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  closes_on date,
  primary key (loan_id, purchase_id),
  foreign key (loan_id, household_id) references public.loans(id, household_id) on delete cascade,
  foreign key (purchase_id, household_id) references public.transactions(id, household_id) on delete cascade
);
create index loan_purchase_references_purchase_idx on public.loan_purchase_references(purchase_id);
alter table public.loan_purchase_references enable row level security;
create policy loan_purchase_references_read on public.loan_purchase_references for select to authenticated
  using (household_id = (select public.current_household_id())
    and (select public.has_module_access('loans', 'view'))
    and (select public.has_module_access('transactions', 'view')));
grant select on public.loan_purchase_references to authenticated;

create table public.loan_purchase_reference_items (
  loan_id uuid not null,
  purchase_id uuid not null,
  item_id uuid not null,
  quantity numeric(10,3) not null check (quantity>0),
  primary key(loan_id,purchase_id,item_id),
  foreign key(loan_id,purchase_id) references public.loan_purchase_references(loan_id,purchase_id) on delete cascade
);
create index loan_purchase_reference_items_purchase_idx on public.loan_purchase_reference_items(purchase_id,item_id);
alter table public.loan_purchase_reference_items enable row level security;
create policy loan_purchase_reference_items_read on public.loan_purchase_reference_items for select to authenticated
  using (exists(select 1 from public.loan_purchase_references r
    where r.loan_id=loan_purchase_reference_items.loan_id and r.purchase_id=loan_purchase_reference_items.purchase_id));
grant select on public.loan_purchase_reference_items to authenticated;

create function public.allocated_loan_purchase_units(p_purchase_id uuid,p_item_id uuid,p_except_reference_loan uuid)
returns numeric language sql stable set search_path='' as $$
  select coalesce((select sum(i.quantity) from public.loan_purchase_items i
    where i.purchase_id=p_purchase_id and i.item_id=p_item_id),0)
  + coalesce((select sum(i.quantity) from public.loan_purchase_reference_items i
    where i.purchase_id=p_purchase_id and i.item_id=p_item_id and i.loan_id is distinct from p_except_reference_loan),0)
$$;
revoke all on function public.allocated_loan_purchase_units(uuid,uuid,uuid) from public;

create function public.save_loan_purchase_reference(
  p_loan_id uuid, p_purchase_id uuid, p_amount numeric, p_closes_on date default null, p_units jsonb default null
) returns void language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id(); principal numeric; purchase public.transactions; assigned numeric;
  expense_assigned numeric; line record; item jsonb; selected_amount numeric:=0;
begin
  if h is null or not (public.has_module_access('loans','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para vincular compras';
  end if;
  select amount into principal from public.loans where id = p_loan_id and household_id = h and direction = 'lent' for update;
  if not found then raise exception 'Préstamo no disponible'; end if;
  if p_amount is null and p_units is null then
    delete from public.loan_purchase_references where loan_id = p_loan_id and purchase_id = p_purchase_id and household_id = h;
    return;
  end if;
  select t.* into purchase from public.transactions t where t.id = p_purchase_id and t.household_id = h
    and t.type = 'expense' and t.status = 'posted' for update;
  if not found then raise exception 'Compra no disponible'; end if;
  if p_closes_on < purchase.date or not isfinite(p_closes_on) then raise exception 'Revisa la fecha de corte de la compra'; end if;
  if exists (select 1 from public.loan_purchase_items where loan_id=p_loan_id and purchase_id=p_purchase_id) then
    raise exception 'Esta compra ya está vinculada con ítems al préstamo';
  end if;
  if jsonb_array_length(purchase.purchase_items)>0 then
    if p_units is null or jsonb_typeof(p_units)<>'array' or jsonb_array_length(p_units) not between 1 and 100 then
      raise exception 'Selecciona cuántas unidades corresponden al préstamo';
    end if;
    for line in select item_id,sum(quantity) quantity from jsonb_to_recordset(p_units) i(item_id uuid,quantity numeric) group by item_id
    loop
      select value into item from jsonb_array_elements(purchase.purchase_items) where value->>'id'=line.item_id::text;
      if not found or line.quantity is null or line.quantity<=0 or round(line.quantity,3)<>line.quantity or (item->>'unitCents')::numeric<=0 then
        raise exception 'Ítem o cantidad inválidos';
      end if;
      if line.quantity + public.allocated_loan_purchase_units(p_purchase_id,line.item_id,p_loan_id) > (item->>'quantity')::numeric then
        raise exception 'La cantidad supera las unidades disponibles en %', item->>'name';
      end if;
      selected_amount:=selected_amount+round(line.quantity*(item->>'unitCents')::numeric)/100;
    end loop;
    p_amount:=selected_amount;
  elsif p_units is not null then
    raise exception 'La compra no tiene ítems';
  end if;
  if p_amount is null or p_amount <= 0 or round(p_amount,2) <> p_amount or p_amount > purchase.amount then
    raise exception 'El monto debe ser positivo y no puede superar la compra';
  end if;
  select coalesce(sum(amount),0) into assigned from public.loan_purchase_references
    where loan_id = p_loan_id and purchase_id <> p_purchase_id;
  select assigned+coalesce(sum(round(quantity*unit_cents)),0)/100 into assigned
    from public.loan_purchase_items where loan_id=p_loan_id;
  if assigned + p_amount > principal then raise exception 'El total vinculado supera el importe del préstamo'; end if;
  select coalesce(sum(amount),0) into expense_assigned from public.loan_purchase_references
    where purchase_id=p_purchase_id and loan_id<>p_loan_id;
  select expense_assigned+coalesce(sum(round(quantity*unit_cents)),0)/100 into expense_assigned
    from public.loan_purchase_items where purchase_id=p_purchase_id;
  if expense_assigned+p_amount>purchase.amount then raise exception 'El total vinculado supera el importe de la compra'; end if;
  insert into public.loan_purchase_references(loan_id,purchase_id,household_id,amount,closes_on)
  values(p_loan_id,p_purchase_id,h,p_amount,p_closes_on)
  on conflict (loan_id,purchase_id) do update set amount = excluded.amount, closes_on = excluded.closes_on;
  delete from public.loan_purchase_reference_items where loan_id=p_loan_id and purchase_id=p_purchase_id;
  if p_units is not null then
    insert into public.loan_purchase_reference_items(loan_id,purchase_id,item_id,quantity)
      select p_loan_id,p_purchase_id,item_id,sum(quantity)
      from jsonb_to_recordset(p_units) i(item_id uuid,quantity numeric) group by item_id;
  end if;
end $$;
revoke all on function public.save_loan_purchase_reference(uuid,uuid,numeric,date,jsonb) from public, anon;
grant execute on function public.save_loan_purchase_reference(uuid,uuid,numeric,date,jsonb) to authenticated;

create function public.guard_loan_purchase_reference_update() returns trigger
language plpgsql security definer set search_path='' as $$
declare referenced numeric;
begin
  select sum(r.amount) into referenced from public.loan_purchase_references r where r.purchase_id=old.id;
  if referenced is null then return new; end if;
  if (new.type,new.status,new.account_id) is distinct from (old.type,old.status,old.account_id)
    or (new.purchase_items is distinct from old.purchase_items and exists (
      select 1 from public.loan_purchase_reference_items where purchase_id=old.id
    )) then raise exception 'Quita primero los vínculos de préstamo para cambiar la compra'; end if;
  if new.amount is distinct from old.amount and referenced+coalesce((
    select sum(round(quantity*unit_cents))/100 from public.loan_purchase_items where purchase_id=old.id
  ),0)>new.amount then raise exception 'El nuevo importe es menor que lo vinculado a préstamos'; end if;
  if new.date is distinct from old.date and exists (
    select 1 from public.loan_purchase_references where purchase_id=old.id and closes_on<new.date
  ) then raise exception 'Ajusta el corte antes de cambiar la fecha de esta compra'; end if;
  return new;
end $$;
revoke all on function public.guard_loan_purchase_reference_update() from public;
create trigger loan_purchase_reference_before_update before update of type,status,account_id,purchase_items,amount,date
  on public.transactions for each row execute function public.guard_loan_purchase_reference_update();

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
    allocated := public.allocated_loan_purchase_units(line.purchase_id,line.item_id,null);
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
