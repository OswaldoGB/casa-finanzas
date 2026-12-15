create function public.staged_patrimony_movements(p_from date default null, p_to date default null, p_account uuid default null)
returns table(plan_id uuid, purchase_id uuid, booked_on date, purchase_on date, description text,
  purchase_amount numeric, amount numeric, card_name text, source_name text, due_on date)
language sql stable security definer set search_path = '' as $$
  with scope as (
    select h.id, (now() at time zone h.timezone)::date as today
    from public.households h where h.id=public.current_household_id()
      and public.has_module_access('transactions','view') and public.has_module_access('accounts','view')
  ), pending as (
    select p.id as plan_id,x.id as purchase_id,p.planned_on as booked_on,x.date as purchase_on,
      x.description,x.amount as purchase_amount,p.amount as planned_amount,a.name as card_name,
      source.name as source_name,public.staged_purchase_due_on(t.id) as due_on,t.card_id,p.account_id,
      x.amount - coalesce(payments.paid,0) as remaining,
      coalesce(sum(p.amount) over (partition by t.id order by p.planned_on,p.id rows between unbounded preceding and 1 preceding),0) as earlier
    from scope h
    join public.card_purchase_tracks t on t.household_id=h.id and t.staged
    join public.staged_purchase_plans p on p.track_id=t.id and p.fixed and p.planned_on<=h.today
    join public.transactions x on x.id=t.transaction_id and x.household_id=h.id and x.account_id=t.card_id
      and x.type='expense' and x.status='posted' and x.date<=h.today
    join public.accounts a on a.id=t.card_id and a.household_id=h.id
    left join public.accounts source on source.id=p.account_id and source.household_id=h.id
    left join lateral (
      select sum(applied.amount) as paid from public.card_purchase_track_payments applied
      where applied.track_id=t.id
    ) payments on true
    where (p.automatic_transfer_id is null or exists (select 1 from public.transactions transfer
        where transfer.id=p.automatic_transfer_id and transfer.status='posted' and transfer.date<=h.today))
      and not exists (select 1 from public.card_purchase_track_payments applied
        where applied.track_id=t.id and applied.card_payment_id=p.id)
  )
  select plan_id,purchase_id,booked_on,purchase_on,description,purchase_amount,
    least(planned_amount, remaining-earlier),card_name,source_name,due_on
  from pending where remaining>earlier
    and (p_account is null or p_account in (card_id,account_id))
    and (p_from is null or booked_on>=p_from) and (p_to is null or booked_on<=p_to)
  order by booked_on desc,plan_id desc limit 30
$$;
revoke all on function public.staged_patrimony_movements(date,date,uuid) from public, anon;
grant execute on function public.staged_patrimony_movements(date,date,uuid) to authenticated;

create function public.movement_provision_source(p_transaction_id uuid)
returns table(goal_name text, account_name text, scheduled_on date, income_id uuid, income_description text)
language sql stable security definer set search_path = '' as $$
  select g.name,a.name,e.scheduled_on,i.id,i.description
  from public.transactions t
  join public.savings_goals g on g.id=t.savings_goal_id and g.household_id=t.household_id and g.type='provision'
  left join public.income_provision_movements m on m.contribution_id=t.id and m.household_id=t.household_id
  left join public.income_provision_entries e on e.id=m.entry_id and e.household_id=t.household_id
  left join public.transactions i on i.id=e.income_id and i.household_id=t.household_id
  left join public.accounts a on a.id=coalesce(t.account_id,i.account_id,g.account_id)
    and a.household_id=t.household_id and public.has_module_access('accounts','view')
  where t.id=p_transaction_id and t.household_id=public.current_household_id() and t.type='goal_contribution'
    and public.has_module_access('transactions','view') and public.has_module_access('savings','view')
$$;
revoke all on function public.movement_provision_source(uuid) from public, anon;
grant execute on function public.movement_provision_source(uuid) to authenticated;
