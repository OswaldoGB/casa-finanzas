alter table public.income_provision_rules add column next_advance_on date;

create function public.clear_provision_advance_on_schedule_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.next_advance_on := null;
  return new;
end $$;

create trigger clear_provision_advance_on_schedule_change
before update on public.income_provision_rules
for each row when (
  (old.next_date,old.starts_on,old.frequency,old.income_rule_id)
  is distinct from (new.next_date,new.starts_on,new.frequency,new.income_rule_id)
)
execute function public.clear_provision_advance_on_schedule_change();

create or replace function public.prepare_income_provisions(p_household uuid,p_today date) returns void
language plpgsql security definer set search_path='' as $$
declare candidate record; requested numeric; pending numeric; slots integer; next_date date; entry uuid;
begin
  if not exists(select 1 from public.income_provision_rules where household_id=p_household)
    and not exists(select 1 from public.savings_goals where household_id=p_household and monthly_cycle_mode is not null) then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('income-provisions:'||p_household::text,0));
  perform public.roll_monthly_provisions(p_household,p_today);
  for candidate in
    with recursive calendar_slots as (
      select p.goal_id,p.next_date as occurrence,coalesce(p.next_advance_on,p.next_date) as effective_on,p.starts_on,p.frequency,1 as depth
      from public.income_provision_rules p
      where p.household_id=p_household and p.income_rule_id is null and coalesce(p.next_advance_on,p.next_date)<=p_today
      union all
      select c.goal_id,n.occurrence,n.occurrence,c.starts_on,c.frequency,c.depth+1
      from calendar_slots c
      cross join lateral (select public.next_occurrence_date(c.occurrence,c.starts_on,c.frequency,1) as occurrence) n
      where c.depth<100 and n.occurrence<=p_today
    ), eligible as (
    select p.goal_id,p.priority,p.automatic,p.calculation,p.value,p.uncapped,t.id income_id,t.date as occurrence,
      t.amount income_amount,g.target_amount,g.target_date,r.next_run_date,r.start_date,r.end_date,r.frequency,r.interval_count,
      case when g.monthly_cycle_mode is not null then g.cycle_start end as earliest,t.date as effective_on
    from public.income_provision_rules p
    join public.savings_goals g on g.id=p.goal_id and g.household_id=p.household_id
    join public.recurring_rules r on r.id=p.income_rule_id and r.household_id=p.household_id
    join public.transactions t on t.household_id=p.household_id and t.account_id=g.account_id and (
      t.recurring_rule_id=p.income_rule_id or exists(
        select 1 from public.recurring_occurrence_overrides o
        where o.rule_id=p.income_rule_id and o.linked_transaction_id=t.id
      )
    )
    where p.household_id=p_household and t.status='posted' and t.type='income' and t.date between p.starts_on and p_today
      and (g.monthly_cycle_mode is null or t.date>=g.cycle_start)
      and not exists(select 1 from public.income_provision_entries e where e.goal_id=p.goal_id and e.income_id=t.id)
    union all
    select p.goal_id,p.priority,p.automatic,p.calculation,p.value,p.uncapped,null::uuid,c.occurrence,null::numeric,
      g.target_amount,g.target_date,public.next_occurrence_date(c.occurrence,c.starts_on,c.frequency,1),
      c.starts_on,null::date,c.frequency,1,case when g.monthly_cycle_mode is not null then g.cycle_start end,c.effective_on
    from calendar_slots c join public.income_provision_rules p on p.goal_id=c.goal_id
      join public.savings_goals g on g.id=p.goal_id
    )
    select * from eligible order by effective_on,priority,occurrence,goal_id,income_id limit 100
  loop
    if candidate.income_id is null then
      update public.income_provision_rules set next_date=candidate.next_run_date where goal_id=candidate.goal_id;
    end if;
    if candidate.occurrence<candidate.earliest then continue; end if;
    select greatest(0,candidate.target_amount-coalesce(sum(case when type='goal_contribution' then amount else -amount end),0))
      into pending from public.transactions where household_id=p_household and savings_goal_id=candidate.goal_id
      and status='posted' and date<=p_today and type in ('goal_contribution','goal_withdrawal');
    if candidate.calculation='percent' then
      requested:=round(candidate.income_amount*candidate.value/100,2);
    elsif candidate.calculation='target' then
      slots:=1;
      next_date:=candidate.next_run_date;
      while next_date>candidate.occurrence and next_date<=least(candidate.target_date,coalesce(candidate.end_date,candidate.target_date)) and slots<1000 loop
        slots:=slots+1;
        next_date:=public.next_occurrence_date(next_date,candidate.start_date,candidate.frequency,candidate.interval_count);
      end loop;
      requested:=ceil(pending*100/slots)/100;
    else requested:=candidate.value;
    end if;
    requested:=least(requested,case when not candidate.uncapped then pending end,candidate.income_amount);
    entry:=null;
    insert into public.income_provision_entries(household_id,goal_id,income_id,scheduled_on,requested)
    values(p_household,candidate.goal_id,candidate.income_id,candidate.occurrence,requested)
    on conflict do nothing returning id into entry;
    if entry is not null and requested > 0 and candidate.automatic then
      perform public.apply_income_provision_internal(entry,p_household,p_today);
    end if;
  end loop;
end $$;

create function public.advance_calendar_provision(p_goal_id uuid, p_slot date, p_date date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  h uuid := public.current_household_id();
  today date;
  rule public.income_provision_rules;
begin
  if h is null or not (public.has_module_access('savings','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para programar aportes';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('income-provisions:'||h::text,0));
  select (now() at time zone timezone)::date into today from public.households where id=h;
  select * into rule from public.income_provision_rules
    where goal_id=p_goal_id and household_id=h and income_rule_id is null and frequency is not null for update;
  if not found or rule.next_date is null or rule.next_date is distinct from p_slot or rule.next_date<=today then
    raise exception 'El próximo aporte cambió. Actualiza la pantalla y vuelve a intentarlo.';
  end if;
  if p_date is not null and (not isfinite(p_date) or p_date<today or p_date>=rule.next_date) then
    raise exception 'Elige una fecha entre hoy y el día anterior al aporte original.';
  end if;
  update public.income_provision_rules set next_advance_on=p_date where goal_id=rule.goal_id;
  if p_date=today then
    perform public.prepare_income_provisions(h,today);
  end if;
end $$;

revoke all on function public.advance_calendar_provision(uuid,date,date) from public, anon;
grant execute on function public.advance_calendar_provision(uuid,date,date) to authenticated;
