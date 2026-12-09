alter table public.card_purchase_tracks add column assigned_closes_on date;

create function public.set_staged_purchase_cut(p_track_id uuid,p_closes_on date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (public.has_module_access('accounts','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para ajustar el corte';
  end if;
  update public.card_purchase_tracks tr set assigned_closes_on=p_closes_on
  from public.transactions t
  where tr.id=p_track_id and tr.household_id=public.current_household_id() and tr.staged
    and t.id=tr.transaction_id and t.account_id=tr.card_id and t.type='expense' and t.status='posted'
    and (p_closes_on is null or p_closes_on>=t.date and isfinite(p_closes_on));
  if not found then raise exception 'Revisa la compra y la fecha del corte'; end if;
end
$$;
revoke all on function public.set_staged_purchase_cut(uuid,date) from public;
grant execute on function public.set_staged_purchase_cut(uuid,date) to authenticated;

create function public.purchase_card_cycle(p_date date,p_closing_day integer,p_payment_day integer,p_assigned_close date)
returns table(closes_on date,due_on date)
language sql immutable set search_path = '' as $$
  with m as (select date_trunc('month',p_date::timestamp)::date as start_month),
  cutoff as (
    select least(start_month+p_closing_day-1,(start_month+interval '1 month - 1 day')::date) as first_close,
      least((start_month+interval '1 month')::date+p_closing_day-1,(start_month+interval '2 months - 1 day')::date) as next_close
    from m
  ), chosen as (
    select coalesce(p_assigned_close,case when p_date<=first_close then first_close else next_close end) as close
    from cutoff
    where p_date is not null and p_closing_day is not null and p_payment_day is not null
  ), payment as (
    select close,date_trunc('month',close::timestamp)::date as start_month from chosen
  )
  select close,case when least(start_month+p_payment_day-1,(start_month+interval '1 month - 1 day')::date)>close
    then least(start_month+p_payment_day-1,(start_month+interval '1 month - 1 day')::date)
    else least((start_month+interval '1 month')::date+p_payment_day-1,(start_month+interval '2 months - 1 day')::date)
  end from payment
$$;
revoke all on function public.purchase_card_cycle(date,integer,integer,date) from public;

create function public.card_cut_settled(p_card uuid,p_close date)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.card_statements s
    where s.card_id=p_card and s.closes_on=p_close and s.bank_cash_due<=coalesce((
      select sum(a.amount) from public.card_statement_allocations a where a.statement_id=s.id
    ),0))
$$;
revoke all on function public.card_cut_settled(uuid,date) from public;

alter table public.card_purchase_tracks add column staged boolean not null default false;

create function public.set_card_purchase_staged(p_transaction_id uuid, p_staged boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare track uuid; h uuid := public.current_household_id();
begin
  if h is null or not (public.has_module_access('accounts','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para administrar compras staged';
  end if;
  if p_staged then
    track := public.track_card_purchase(p_transaction_id);
  else
    select id into track from public.card_purchase_tracks where transaction_id = p_transaction_id and household_id = h;
  end if;
  if track is not null then
    update public.card_purchase_tracks set staged = p_staged where id = track and household_id = h;
  end if;
  return track;
end $$;

create function public.staged_purchase_totals() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare h uuid := public.current_household_id();
begin
  if h is null or not public.has_module_access('dashboard','view') then
    raise exception 'Sin acceso a Inicio';
  end if;
  return (
    with pending as (
      select t.card_id, greatest(0, x.amount - coalesce((
        select sum(p.amount) from public.card_purchase_track_payments p
        where p.track_id = t.id and p.household_id = h
      ),0)) amount
      from public.card_purchase_tracks t join public.transactions x
        on x.id = t.transaction_id and x.household_id = t.household_id
      join public.accounts a on a.id=t.card_id and a.household_id=t.household_id
      left join lateral public.purchase_card_cycle(
        x.date,a.statement_closing_day,a.payment_due_day,t.assigned_closes_on
      ) cycle on true
      where t.household_id = h and t.staged and x.type = 'expense' and x.status = 'posted'
        and x.account_id = t.card_id
        and not public.card_cut_settled(t.card_id,cycle.closes_on)
    ), per_card as (
      select card_id, sum(amount) amount from pending group by card_id having sum(amount) > 0
    )
    select coalesce(jsonb_object_agg(card_id,amount),'{}'::jsonb) from per_card
  );
end $$;

create function public.assign_existing_card_payment_to_purchase(
  p_track_id uuid,p_payment_id uuid,p_amount numeric
) returns void language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id(); track public.card_purchase_tracks; payment public.card_payments;
  purchase_total numeric; payment_total numeric; applied_to_purchase numeric; applied_from_payment numeric;
begin
  if h is null or not (public.has_module_access('accounts','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para asignar pagos';
  end if;
  if p_amount is null or p_amount <= 0 or round(p_amount,2) <> p_amount then raise exception 'Monto inválido'; end if;
  select * into track from public.card_purchase_tracks where id = p_track_id and household_id = h for update;
  if not found then raise exception 'Compra no disponible'; end if;
  select * into payment from public.card_payments where id = p_payment_id and household_id = h
    and card_id = track.card_id for update;
  if not found then raise exception 'Pago no disponible para esta tarjeta'; end if;
  select amount into purchase_total from public.transactions where id = track.transaction_id and household_id = h
    and type = 'expense' and status = 'posted' and account_id = track.card_id and date <= payment.date for share;
  if not found then raise exception 'El pago debe ser posterior o del mismo día que la compra'; end if;
  if exists (select 1 from public.card_purchase_track_payments where track_id = p_track_id
    and card_payment_id = p_payment_id and amount = p_amount) then return; end if;
  select coalesce(sum(amount),0) into payment_total from public.transactions where card_payment_id = payment.id and status = 'posted';
  select coalesce(sum(amount),0) into applied_to_purchase from public.card_purchase_track_payments where track_id = track.id and card_payment_id <> payment.id;
  select coalesce(sum(amount),0) into applied_from_payment from public.card_purchase_track_payments where card_payment_id = payment.id and track_id <> track.id;
  if p_amount + applied_to_purchase > purchase_total then raise exception 'El abono supera el pendiente de la compra'; end if;
  if p_amount + applied_from_payment > payment_total then raise exception 'El pago no tiene suficiente importe por asignar'; end if;
  insert into public.card_purchase_track_payments(track_id,household_id,card_payment_id,amount)
  values(track.id,h,payment.id,p_amount) on conflict (track_id,card_payment_id) do update set amount = excluded.amount;
end $$;

revoke all on function public.set_card_purchase_staged(uuid,boolean), public.staged_purchase_totals(),
  public.assign_existing_card_payment_to_purchase(uuid,uuid,numeric) from public, anon;
grant execute on function public.set_card_purchase_staged(uuid,boolean), public.staged_purchase_totals(),
  public.assign_existing_card_payment_to_purchase(uuid,uuid,numeric) to authenticated;

create table public.staged_purchase_plans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  track_id uuid not null,
  account_id uuid not null,
  planned_on date not null,
  amount numeric(14,2) not null check (amount > 0),
  foreign key (track_id,household_id) references public.card_purchase_tracks(id,household_id) on delete cascade,
  foreign key (account_id,household_id) references public.accounts(id,household_id)
);
create index staged_purchase_plans_track_idx on public.staged_purchase_plans(track_id);
alter table public.staged_purchase_plans enable row level security;
create policy staged_purchase_plans_read on public.staged_purchase_plans for select to authenticated
  using (household_id = (select public.current_household_id()) and (select public.has_module_access('accounts','view')));
grant select on public.staged_purchase_plans to authenticated;

create function public.save_staged_purchase_plan(
  p_id uuid,p_track_id uuid,p_account_id uuid,p_planned_on date,p_amount numeric
) returns uuid language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id(); track public.card_purchase_tracks; total numeric; assigned numeric; budgeted numeric;
begin
  if h is null or not (public.has_module_access('accounts','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para programar abonos'; end if;
  if p_id is null then raise exception 'Abono inválido'; end if;
  select * into track from public.card_purchase_tracks where id = p_track_id and household_id = h for update;
  if not found then raise exception 'Compra no disponible'; end if;
  if exists(select 1 from public.card_purchase_track_payments where track_id = track.id and card_payment_id = p_id) then
    raise exception 'Este abono ya fue confirmado';
  end if;
  if p_amount is null then
    delete from public.staged_purchase_plans where id = p_id and track_id = track.id and household_id = h;
    return p_id;
  end if;
  if not track.staged or p_amount <= 0 or round(p_amount,2) <> p_amount or p_planned_on is null then
    raise exception 'Revisa el importe y la fecha del abono';
  end if;
  if not exists(select 1 from public.accounts where id = p_account_id and household_id = h
    and not is_archived and type in ('cash','checking','savings')) then raise exception 'Elige una cuenta de efectivo o banco'; end if;
  select amount into total from public.transactions where id = track.transaction_id and household_id = h
    and account_id=track.card_id and type='expense' and status='posted' and date<=p_planned_on;
  if not found then raise exception 'La fecha debe ser posterior o igual a la compra'; end if;
  select coalesce(sum(amount),0) into assigned from public.card_purchase_track_payments where track_id = track.id;
  select coalesce(sum(p.amount),0) into budgeted from public.staged_purchase_plans p
    where p.track_id = track.id and p.id <> p_id
      and not exists(select 1 from public.card_purchase_track_payments a where a.track_id = track.id and a.card_payment_id = p.id);
  if p_amount + assigned + budgeted > total then raise exception 'Lo programado supera el saldo pendiente de la compra'; end if;
  insert into public.staged_purchase_plans(id,household_id,track_id,account_id,planned_on,amount)
  values(p_id,h,track.id,p_account_id,p_planned_on,p_amount)
  on conflict(id) do update set account_id=excluded.account_id,planned_on=excluded.planned_on,amount=excluded.amount
    where public.staged_purchase_plans.track_id=track.id and public.staged_purchase_plans.household_id=h;
  if not found then raise exception 'Abono no disponible'; end if;
  return p_id;
end $$;

create function public.confirm_staged_purchase_plan(p_id uuid,p_paid_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id(); plan public.staged_purchase_plans; track public.card_purchase_tracks;
begin
  if h is null or not (public.has_module_access('accounts','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para confirmar abonos'; end if;
  select * into track from public.card_purchase_tracks t where t.household_id=h and t.id =
    (select track_id from public.staged_purchase_plans where id=p_id and household_id=h) for update;
  if not found or not track.staged then raise exception 'Compra staged no disponible'; end if;
  select * into plan from public.staged_purchase_plans where id=p_id and household_id=h and track_id=track.id for update;
  if not found then raise exception 'Abono programado no disponible'; end if;
  if not exists(select 1 from public.transactions where id=track.transaction_id and date<=p_paid_on) then
    raise exception 'La fecha del pago no puede ser anterior a la compra';
  end if;
  return public.pay_tracked_purchase(plan.id,track.id,p_paid_on,plan.account_id,plan.amount);
end $$;

revoke all on function public.save_staged_purchase_plan(uuid,uuid,uuid,date,numeric),
  public.confirm_staged_purchase_plan(uuid,date) from public, anon;
grant execute on function public.save_staged_purchase_plan(uuid,uuid,uuid,date,numeric),
  public.confirm_staged_purchase_plan(uuid,date) to authenticated;

create function public.project_staged_purchase_plans() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare h uuid := public.current_household_id();
begin
  if h is null or not public.has_module_access('projections','view') then raise exception 'Sin acceso a Proyecciones'; end if;
  return (
    with candidates as (
      select p.id,p.planned_on,p.amount,t.id track_id,t.card_id,a.name card_name,
        coalesce(s.due_on,cycle.due_on) due_on,
        greatest(0,x.amount-coalesce((select sum(l.amount) from public.card_purchase_track_payments l where l.track_id=t.id),0)) remaining
      from public.staged_purchase_plans p
      join public.card_purchase_tracks t on t.id=p.track_id and t.household_id=p.household_id
      join public.transactions x on x.id=t.transaction_id and x.household_id=t.household_id
      join public.accounts a on a.id=t.card_id and a.household_id=t.household_id
      join public.accounts source on source.id=p.account_id and source.household_id=p.household_id
      left join lateral public.purchase_card_cycle(
        x.date,a.statement_closing_day,a.payment_due_day,t.assigned_closes_on
      ) cycle on true
      left join public.card_statements s on s.card_id=t.card_id and s.closes_on=cycle.closes_on
      where p.household_id=h and t.staged and not a.is_archived and not source.is_archived
        and x.type='expense' and x.status='posted' and x.account_id=t.card_id
        and not public.card_cut_settled(t.card_id,cycle.closes_on)
        and not exists(select 1 from public.card_purchase_track_payments l where l.track_id=t.id and l.card_payment_id=p.id)
    ), amounts as (
      select c.*, least(c.amount,greatest(0,c.remaining-coalesce(sum(c.amount) over
        (partition by c.track_id order by c.planned_on,c.id rows between unbounded preceding and 1 preceding),0))) projected
      from candidates c
    )
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'date',planned_on,'amount',projected,'card',card_id,'name',card_name,'due',due_on)
      order by planned_on,id) filter(where projected>0),'[]'::jsonb) from amounts
  );
end $$;
revoke all on function public.project_staged_purchase_plans() from public, anon;
grant execute on function public.project_staged_purchase_plans() to authenticated;

alter table public.transactions add column staged_at_creation boolean not null default false;
create function public.stage_new_card_expense() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.staged_at_creation then
    perform public.set_card_purchase_staged(new.id,true);
  end if;
  return new;
end $$;
create trigger transactions_stage_at_creation after insert on public.transactions
  for each row when (new.staged_at_creation) execute function public.stage_new_card_expense();
