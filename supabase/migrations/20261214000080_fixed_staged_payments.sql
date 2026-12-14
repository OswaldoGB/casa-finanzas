alter table public.staged_purchase_plans add column fixed boolean not null default false;

create function public.save_staged_purchase_schedule_with_mode(
  p_track_id uuid, p_account_id uuid, p_installments jsonb, p_fixed boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare installment record;
begin
  if jsonb_typeof(p_installments) is distinct from 'array' then
    raise exception 'Calendario inválido';
  end if;
  if jsonb_array_length(p_installments) not between 1 and 36 then
    raise exception 'Elige entre 1 y 36 abonos';
  end if;
  for installment in
    select * from jsonb_to_recordset(p_installments) as x(id uuid, date date, amount numeric)
  loop
    if installment.amount is null then raise exception 'Importe inválido'; end if;
    perform public.save_staged_purchase_plan(
      installment.id, p_track_id, p_account_id, installment.date, installment.amount
    );
    if p_fixed is not null then
      update public.staged_purchase_plans set fixed = p_fixed
      where id = installment.id and track_id = p_track_id
        and household_id = public.current_household_id();
    end if;
  end loop;
end $$;

revoke all on function public.save_staged_purchase_schedule_with_mode(uuid,uuid,jsonb,boolean) from public, anon;
grant execute on function public.save_staged_purchase_schedule_with_mode(uuid,uuid,jsonb,boolean) to authenticated;
create or replace function public.staged_purchase_totals_on(p_today date)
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
      ), 0) - coalesce((
        select sum(p.amount) from public.staged_purchase_plans p
        where p.track_id = t.id and p.household_id = h and p.fixed and p.planned_on <= p_today
          and not exists (
            select 1 from public.card_purchase_track_payments a
            where a.track_id = p.track_id and a.card_payment_id = p.id
          )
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
