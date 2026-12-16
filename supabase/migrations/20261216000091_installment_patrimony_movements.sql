create function public.installment_patrimony_movements(
  p_from date default null, p_to date default null, p_account uuid default null
)
returns table (
  plan_id uuid, purchase_id uuid, booked_on date, purchase_on date, description text,
  purchase_amount numeric, amount numeric, card_name text, due_on date,
  installment integer, total_installments integer, installment_amount numeric
)
language sql stable security definer set search_path = '' as $$
  with scope as (
    select h.id, (now() at time zone h.timezone)::date as today
    from public.households h
    where h.id = public.current_household_id()
      and public.has_module_access('transactions','view')
      and public.has_module_access('accounts','view')
  ), cuts as materialized (
    select s.*, a.name as card_name, h.id as household_id
    from scope h
    join public.accounts a on a.household_id = h.id and a.type = 'credit_card'
      and not a.is_archived and (p_account is null or a.id = p_account)
    cross join lateral public.card_installment_schedule_internal(
      a.id, coalesce(p_from, least(h.today,coalesce(p_to,h.today))-60)-1,
      least(h.today, coalesce(p_to,h.today))
    ) s
  ), cut_dates as materialized (
    select distinct close_date from cuts
  ), staged as materialized (
    select close_date, case when public.has_module_access('dashboard','view')
      then public.staged_purchase_totals_on(close_date) else '{}'::jsonb end as totals
    from cut_dates
  ), card_cuts as materialized (
    select distinct card_id, close_date, household_id from cuts
  ), exposure as materialized (
    -- Match the debt included in the dashboard at the cut, including advance payments.
    select c.card_id,c.close_date,greatest(0,
      public.account_balance_on_for_household(c.card_id,c.close_date,c.household_id)
      - coalesce((select sum(s.amount) from public.card_installment_schedule_internal(c.card_id,c.close_date,'9999-12-31') s),0)
      - coalesce((staged.totals->>c.card_id::text)::numeric,0)
    ) as included
    from card_cuts c join staged using (close_date)
  ), ranked as (
    -- If only part of the cut enters net worth, allocate that amount once in a stable order.
    select c.*, e.included, coalesce(sum(c.amount) over (
      partition by c.card_id,c.close_date order by c.plan_id,c.installment
      rows between unbounded preceding and 1 preceding
    ),0) as earlier
    from cuts c join exposure e using (card_id,close_date)
  )
  select r.plan_id,p.transaction_id,r.close_date,p.purchase_date,p.name,
    coalesce(p.original_amount,x.amount,p.amount),least(r.amount,r.included-r.earlier),
    r.card_name,coalesce(statement.due_on,r.due_date),r.installment,
    (p.installments+p.paid_installments)::integer,r.amount
  from ranked r
  join public.card_installment_plans p on p.id=r.plan_id and p.household_id=r.household_id
  left join public.transactions x on x.id=p.transaction_id and x.household_id=r.household_id
  left join public.card_statements statement on statement.card_id=r.card_id
    and statement.household_id=r.household_id and statement.closes_on=r.close_date
  where r.included > r.earlier and r.amount > 0
  order by r.close_date desc,r.plan_id desc limit 30
$$;

revoke all on function public.installment_patrimony_movements(date,date,uuid) from public, anon;
grant execute on function public.installment_patrimony_movements(date,date,uuid) to authenticated;
