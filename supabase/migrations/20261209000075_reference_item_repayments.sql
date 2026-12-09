alter table public.loan_purchase_reference_items add column id uuid not null default gen_random_uuid() unique;

create table public.loan_reference_item_payments (
  item_id uuid not null references public.loan_purchase_reference_items(id),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  amount_cents bigint not null check(amount_cents>0),
  primary key(item_id,transaction_id)
);
alter table public.loan_reference_item_payments enable row level security;

create function public.loan_reference_items(p_loan_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'purchaseId',i.purchase_id,'name',j.value->>'name',
    'quantity',i.quantity,'unitCents',(j.value->>'unitCents')::bigint,
    'pendingCents',greatest(0,round(i.quantity*(j.value->>'unitCents')::numeric)-coalesce(p.total,0)),
    'payments',coalesce(p.history,'[]'::jsonb))), '[]'::jsonb)
  from public.loan_purchase_reference_items i
  join public.transactions purchase on purchase.id=i.purchase_id
  cross join lateral jsonb_array_elements(purchase.purchase_items) j
  left join lateral (
    select sum(a.amount_cents) total,jsonb_agg(jsonb_build_object(
      'transactionId',t.id,'cents',a.amount_cents,'date',t.date,'createdAt',t.created_at)) history
    from public.loan_reference_item_payments a join public.transactions t on t.id=a.transaction_id
    where a.item_id=i.id and t.status='posted'
  ) p on true
  where i.loan_id=p_loan_id and j.value->>'id'=i.item_id::text
    and purchase.household_id=public.current_household_id()
    and public.has_module_access('loans','view') and public.has_module_access('transactions','view')
$$;

create function public.repay_loan_reference_items(p_loan_id uuid,p_date date,p_account_id uuid,p_items jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare line record; remaining numeric; total bigint:=0; result uuid;
begin
  if not (public.has_module_access('loans','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para registrar abonos';
  end if;
  perform 1 from public.loans where id=p_loan_id and household_id=public.current_household_id() for update;
  if not found then raise exception 'Préstamo no disponible'; end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Selecciona los ítems que vas a abonar';
  end if;
  for line in select loan_item_id,sum(amount_cents) amount
    from jsonb_to_recordset(p_items) as x(loan_item_id uuid,amount_cents bigint) group by loan_item_id
  loop
    select (value->>'pendingCents')::numeric into remaining
    from jsonb_array_elements(public.loan_reference_items(p_loan_id)) where value->>'id'=line.loan_item_id::text;
    if not found or line.amount is null or line.amount<=0 or line.amount>remaining then
      raise exception 'El abono supera lo pendiente de un ítem';
    end if;
    total:=total+line.amount;
  end loop;
  perform set_config('casa_finanzas.loan_item_repayment',p_loan_id::text,true);
  result:=public.loan_repay(p_loan_id,total/100.0,p_date,p_account_id);
  insert into public.loan_reference_item_payments(item_id,transaction_id,amount_cents)
    select loan_item_id,result,sum(amount_cents)
    from jsonb_to_recordset(p_items) as x(loan_item_id uuid,amount_cents bigint) group by loan_item_id;
  return result;
end $$;
revoke all on function public.loan_reference_items(uuid),public.repay_loan_reference_items(uuid,date,uuid,jsonb) from public,anon;
grant execute on function public.loan_reference_items(uuid),public.repay_loan_reference_items(uuid,date,uuid,jsonb) to authenticated;

create function public.guard_reference_item_payment() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.loan_reference_item_payments a where a.transaction_id=old.id)
    and (new.amount,new.status,new.type,new.loan_id) is distinct from (old.amount,old.status,old.type,old.loan_id) then
    raise exception 'Corrige el abono desde el préstamo para conservar su desglose';
  end if;
  return new;
end $$;
revoke all on function public.guard_reference_item_payment() from public;
create trigger reference_item_payment_before_update before update of amount,status,type,loan_id
  on public.transactions for each row execute function public.guard_reference_item_payment();
