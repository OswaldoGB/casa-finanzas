create function public.staged_purchase_due_on(p_track_id uuid)
returns date language sql stable security definer set search_path = '' as $$
  select coalesce(s.due_on, cycle.due_on)
  from public.card_purchase_tracks t
  join public.transactions x on x.id = t.transaction_id and x.household_id = t.household_id
  join public.accounts a on a.id = t.card_id and a.household_id = t.household_id
  left join lateral public.purchase_card_cycle(
    x.date, a.statement_closing_day, a.payment_due_day, t.assigned_closes_on
  ) cycle on true
  left join public.card_statements s on s.card_id = t.card_id and s.closes_on = cycle.closes_on
  where t.id = p_track_id and t.household_id = public.current_household_id()
    and (public.has_module_access('accounts','view') or public.has_module_access('dashboard','view'));
$$;

revoke all on function public.staged_purchase_due_on(uuid) from public, anon;
grant execute on function public.staged_purchase_due_on(uuid) to authenticated;

create function public.check_staged_purchase_plan_deadline()
returns trigger language plpgsql set search_path = '' as $$
declare deadline date;
begin
  deadline := public.staged_purchase_due_on(new.track_id);
  if deadline is null then raise exception 'Configura el corte y el día de pago de la tarjeta'; end if;
  if new.planned_on > deadline then raise exception 'La cuota debe quedar dentro de la fecha de pago del corte'; end if;
  return new;
end $$;

create trigger staged_purchase_plan_deadline
before insert or update of track_id, planned_on on public.staged_purchase_plans
for each row execute function public.check_staged_purchase_plan_deadline();

create function public.staged_purchase_totals_on(p_today date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h uuid := public.current_household_id();
begin
  if h is null or not public.has_module_access('dashboard','view') then
    raise exception 'Sin acceso a Inicio';
  end if;
  return (
    select coalesce(jsonb_object_agg(card_id, amount), '{}'::jsonb)
    from (
      select t.card_id, sum(greatest(0, x.amount - coalesce((
        select sum(p.amount) from public.card_purchase_track_payments p
        where p.track_id = t.id and p.household_id = h
      ), 0))) amount
      from public.card_purchase_tracks t
      join public.transactions x on x.id = t.transaction_id and x.household_id = t.household_id
      join public.accounts a on a.id = t.card_id and a.household_id = t.household_id
      left join lateral public.purchase_card_cycle(
        x.date, a.statement_closing_day, a.payment_due_day, t.assigned_closes_on
      ) cycle on true
      where t.household_id = h and t.staged and x.type = 'expense'
        and x.status = 'posted' and x.account_id = t.card_id and x.date <= p_today
        and p_today < public.staged_purchase_due_on(t.id)
        and not public.card_cut_settled(t.card_id, cycle.closes_on)
      group by t.card_id
    ) pending where amount > 0
  );
end $$;

revoke all on function public.staged_purchase_totals_on(date) from public, anon;
create or replace function public.staged_purchase_totals()
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.staged_purchase_totals_on(
    (now() at time zone coalesce((select timezone from public.households
      where id = public.current_household_id()), 'America/El_Salvador'))::date
  );
$$;

create function public.save_staged_purchase_schedule(
  p_track_id uuid, p_account_id uuid, p_installments jsonb
) returns void language plpgsql security invoker set search_path = '' as $$
declare installment record;
begin
  if jsonb_typeof(p_installments) is distinct from 'array' then
    raise exception 'Calendario inválido';
  end if;
  if jsonb_array_length(p_installments) not between 2 and 36 then
    raise exception 'Elige entre 2 y 36 cuotas';
  end if;
  for installment in
    select * from jsonb_to_recordset(p_installments) as x(id uuid, date date, amount numeric)
  loop
    if installment.amount is null then raise exception 'Importe inválido'; end if;
    perform public.save_staged_purchase_plan(
      installment.id, p_track_id, p_account_id, installment.date, installment.amount
    );
  end loop;
end $$;

revoke all on function public.save_staged_purchase_schedule(uuid,uuid,jsonb) from public, anon;
grant execute on function public.save_staged_purchase_schedule(uuid,uuid,jsonb) to authenticated;
