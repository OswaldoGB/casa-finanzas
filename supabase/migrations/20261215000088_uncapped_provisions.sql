alter table public.income_provision_rules
  add column uncapped boolean not null default false
    check (not uncapped or calculation='fixed');

create function public.configure_income_provision_with_cap(
  p_goal_id uuid,p_rule_id uuid,p_starts_on date,p_calculation text,p_value numeric,
  p_automatic boolean,p_priority integer,p_frequency public.recurring_frequency,p_uncapped boolean
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_uncapped and p_calculation <> 'fixed' then raise exception 'Sin tope requiere un monto fijo'; end if;
  -- Clear the flag before the existing function can change the calculation. Both writes are atomic.
  if not (public.has_module_access('savings','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para configurar provisiones';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('income-provisions:'||public.current_household_id()::text,0));
  update public.income_provision_rules set uncapped=false
  where goal_id=p_goal_id and household_id=public.current_household_id() and uncapped and not p_uncapped;
  perform public.configure_income_provision(p_goal_id,p_rule_id,p_starts_on,p_calculation,p_value,p_automatic,p_priority,p_frequency);
  update public.income_provision_rules set uncapped=p_uncapped
  where goal_id=p_goal_id and household_id=public.current_household_id();
end $$;
revoke all on function public.configure_income_provision_with_cap(uuid,uuid,date,text,numeric,boolean,integer,public.recurring_frequency,boolean) from public, anon;
grant execute on function public.configure_income_provision_with_cap(uuid,uuid,date,text,numeric,boolean,integer,public.recurring_frequency,boolean) to authenticated;

create or replace function public.apply_income_provision_internal(p_id uuid,p_household uuid,p_today date) returns numeric
language plpgsql security definer set search_path='' as $$
declare e public.income_provision_entries; inc public.transactions; g public.savings_goals; source uuid;
  reserved numeric; total numeric; goal_balance numeric; portion numeric; tx uuid;
begin
  select * into e from public.income_provision_entries where id=p_id and household_id=p_household for update;
  if not found then raise exception 'Aporte no disponible'; end if;
  if e.pending <= 0 then return 0; end if;
  if e.income_id is not null then
    select * into inc from public.transactions where id=e.income_id and household_id=p_household and type='income' and status='posted' and date<=p_today;
    if not found then raise exception 'Confirma el ingreso antes de apartar'; end if;
  end if;
  select coalesce(inc.account_id,s.account_id) into source from public.savings_goals s
    where s.id=e.goal_id and s.household_id=p_household;
  if source is not null then
    select opening_balance into total from public.accounts where id=source and household_id=p_household
    and type in ('checking','cash','savings') and not is_archived for update;
    if not found then return 0; end if;
  elsif e.income_id is not null then
    return 0;
  end if;
  select * into g from public.savings_goals where id=e.goal_id and household_id=p_household for update;
  if not found or g.account_id is distinct from source then return 0; end if;
  select total + coalesce(sum(
    case when t.account_id=source then
      case when t.type in ('income','loan_repayment') then t.amount else -t.amount end
    else 0 end + case when t.destination_account_id=source then t.amount else 0 end
  ),0) into total from public.transactions t where t.household_id=p_household and t.status='posted' and t.date<=p_today
    and (t.account_id=source or t.destination_account_id=source);
  select coalesce(sum(case when t.type='goal_contribution' then t.amount else -t.amount end),0),
    coalesce(sum(case when t.type='goal_contribution' then t.amount else -t.amount end)
      filter(where s.id=g.id),0)
    into reserved,goal_balance from public.savings_goals s join public.transactions t on t.savings_goal_id=s.id and t.household_id=s.household_id
    where s.household_id=p_household and s.account_id is not distinct from source and t.status='posted' and t.date<=p_today
      and t.type in ('goal_contribution','goal_withdrawal');
  portion := least(e.requested-e.applied,case when source is not null then greatest(0,total-reserved) else e.requested-e.applied end,case when exists (select 1 from public.income_provision_rules r where r.goal_id=g.id and r.uncapped) then e.requested-e.applied else greatest(0,g.target_amount-goal_balance) end);
  if portion <= 0 then return 0; end if;
  insert into public.transactions(household_id,created_by,type,amount,date,savings_goal_id,description)
  values(p_household,coalesce(auth.uid(),inc.created_by,g.created_by),'goal_contribution',portion,p_today,g.id,
    case when e.income_id is null then 'Provisión de calendario · ' else 'Provisión por ingreso · ' end||g.name) returning id into tx;
  insert into public.income_provision_movements(entry_id,contribution_id,household_id,amount)
  values(e.id,tx,p_household,portion);
  update public.income_provision_entries set applied=applied+portion where id=e.id;
  return portion;
end $$;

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
      select p.goal_id,p.next_date as occurrence,p.starts_on,p.frequency,1 as depth
      from public.income_provision_rules p
      where p.household_id=p_household and p.income_rule_id is null and p.next_date<=p_today
      union all
      select c.goal_id,n.occurrence,c.starts_on,c.frequency,c.depth+1
      from calendar_slots c
      cross join lateral (select public.next_occurrence_date(c.occurrence,c.starts_on,c.frequency,1) as occurrence) n
      where c.depth<100 and n.occurrence<=p_today
    ), eligible as (
    select p.goal_id,p.priority,p.automatic,p.calculation,p.value,p.uncapped,t.id income_id,t.date as occurrence,
      t.amount income_amount,g.target_amount,g.target_date,r.next_run_date,r.start_date,r.end_date,r.frequency,r.interval_count,
      case when g.monthly_cycle_mode is not null then g.cycle_start end as earliest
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
      c.starts_on,null::date,c.frequency,1,case when g.monthly_cycle_mode is not null then g.cycle_start end
    from calendar_slots c join public.income_provision_rules p on p.goal_id=c.goal_id
      join public.savings_goals g on g.id=p.goal_id
    )
    select * from eligible order by occurrence,priority,goal_id,income_id limit 100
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
