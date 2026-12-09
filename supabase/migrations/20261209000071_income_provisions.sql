alter table public.savings_goals add column monthly_cycle_mode text
  check (monthly_cycle_mode is null or (type='provision' and cadence='mensual' and monthly_cycle_mode in ('carry','release')));

create table public.income_provision_rules (
  goal_id uuid primary key,
  household_id uuid not null,
  income_rule_id uuid,
  starts_on date not null,
  frequency public.recurring_frequency,
  next_date date,
  calculation text not null check (calculation in ('fixed','percent','target')),
  value numeric(14,2) not null check (value > 0 and (calculation <> 'percent' or value <= 100)),
  automatic boolean not null default false,
  priority integer not null default 100 check (priority between 1 and 1000),
  check ((income_rule_id is not null and frequency is null and next_date is null) or
    (income_rule_id is null and frequency is not null and next_date is not null and calculation<>'percent')),
  foreign key (goal_id,household_id) references public.savings_goals(id,household_id) on delete cascade,
  foreign key (income_rule_id,household_id) references public.recurring_rules(id,household_id)
);
create index income_provision_rules_income_idx on public.income_provision_rules(income_rule_id);
create table public.income_provision_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  goal_id uuid not null,
  income_id uuid,
  scheduled_on date not null,
  requested numeric(14,2) not null check (requested >= 0),
  applied numeric(14,2) not null default 0 check (applied >= 0 and applied <= requested),
  closed_at date,
  pending numeric(14,2) generated always as (case when closed_at is null then requested - applied else 0 end) stored,
  foreign key (goal_id,household_id) references public.savings_goals(id,household_id) on delete cascade,
  foreign key (income_id,household_id) references public.transactions(id,household_id) on delete cascade,
  unique(id,household_id),
  unique(goal_id,income_id)
);
create table public.income_provision_movements (
  entry_id uuid not null,
  contribution_id uuid primary key,
  household_id uuid not null,
  amount numeric(14,2) not null check(amount > 0),
  foreign key (entry_id,household_id) references public.income_provision_entries(id,household_id) on delete cascade,
  foreign key (contribution_id,household_id) references public.transactions(id,household_id) on delete cascade
);
create index income_provision_movements_entry_idx on public.income_provision_movements(entry_id);
create index income_provision_entries_income_idx on public.income_provision_entries(income_id);
create index income_provision_entries_pending_idx on public.income_provision_entries(household_id) where pending>0;
create unique index income_provision_calendar_slot on public.income_provision_entries(goal_id,scheduled_on) where income_id is null;
alter table public.income_provision_rules enable row level security;
alter table public.income_provision_entries enable row level security;
alter table public.income_provision_movements enable row level security;
create policy income_provision_rules_read on public.income_provision_rules for select to authenticated
  using (household_id = (select public.current_household_id()) and (select public.has_module_access('savings','view')));
create policy income_provision_entries_read on public.income_provision_entries for select to authenticated
  using (household_id = (select public.current_household_id()) and (select public.has_module_access('savings','view')));
grant select on public.income_provision_rules,public.income_provision_entries to authenticated;

create function public.configure_income_provision(p_goal_id uuid,p_rule_id uuid,p_starts_on date,p_calculation text,p_value numeric,p_automatic boolean,p_priority integer,p_frequency public.recurring_frequency default null)
returns void language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); goal public.savings_goals;
begin
  if h is null or not (public.has_module_access('savings','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para configurar provisiones';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('income-provisions:'||h::text,0));
  select * into goal from public.savings_goals where id=p_goal_id and household_id=h for update;
  if not found then raise exception 'Meta no disponible'; end if;
  if p_rule_id is null and p_frequency is null then
    delete from public.income_provision_rules where goal_id=goal.id;
    return;
  end if;
  if goal.type <> 'provision' or not exists (
    select 1 from public.accounts a where a.id=goal.account_id and a.household_id=h
      and a.type in ('checking','cash','savings') and not a.is_archived
  ) then
    raise exception 'Vincula una cuenta de efectivo, corriente o de ahorro activa';
  end if;
  if p_rule_id is not null and not exists(select 1 from public.recurring_rules where id=p_rule_id and household_id=h
    and type='income' and account_id=goal.account_id and is_active) then
    raise exception 'Selecciona un ingreso activo que entre en la misma cuenta';
  end if;
  if p_frequency is not null and (p_rule_id is not null or p_calculation='percent') then
    raise exception 'Usa un monto fijo o una meta para el calendario independiente';
  end if;
  if p_starts_on is null or not isfinite(p_starts_on) then raise exception 'Fecha inicial inválida'; end if;
  if p_calculation='target' and goal.target_date is null then raise exception 'Configura la fecha objetivo de la provisión'; end if;
  insert into public.income_provision_rules as r(goal_id,household_id,income_rule_id,starts_on,calculation,value,automatic,priority,frequency,next_date)
  values(goal.id,h,p_rule_id,p_starts_on,p_calculation,p_value,p_automatic,p_priority,p_frequency,
    case when p_frequency='early_payday' then public.next_occurrence_date(p_starts_on-1,p_starts_on,p_frequency,1)
      when p_frequency is not null then p_starts_on end)
  on conflict(goal_id) do update set income_rule_id=excluded.income_rule_id,starts_on=excluded.starts_on,
    calculation=excluded.calculation,value=excluded.value,automatic=excluded.automatic,priority=excluded.priority,
    frequency=excluded.frequency,next_date=case when r.frequency=excluded.frequency and r.starts_on=excluded.starts_on
      then r.next_date else excluded.next_date end;
end $$;

create function public.apply_income_provision_internal(p_id uuid,p_household uuid,p_today date) returns numeric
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
  select opening_balance into total from public.accounts where id=source and household_id=p_household
    and type in ('checking','cash','savings') and not is_archived for update;
  if not found then return 0; end if;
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
    where s.household_id=p_household and s.account_id=source and t.status='posted' and t.date<=p_today
      and t.type in ('goal_contribution','goal_withdrawal');
  portion := least(e.requested-e.applied,greatest(0,total-reserved),greatest(0,g.target_amount-goal_balance));
  if portion <= 0 then return 0; end if;
  insert into public.transactions(household_id,created_by,type,amount,date,savings_goal_id,description)
  values(p_household,coalesce(auth.uid(),inc.created_by,g.created_by),'goal_contribution',portion,p_today,g.id,
    case when e.income_id is null then 'Provisión de calendario · ' else 'Provisión por ingreso · ' end||g.name) returning id into tx;
  insert into public.income_provision_movements(entry_id,contribution_id,household_id,amount)
  values(e.id,tx,p_household,portion);
  update public.income_provision_entries set applied=applied+portion where id=e.id;
  return portion;
end $$;

create function public.apply_income_provision(p_id uuid) returns numeric
language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); today date;
begin
  if h is null or not (public.has_module_access('savings','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para apartar';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('income-provisions:'||h::text,0));
  select (now() at time zone timezone)::date into today from public.households where id=h;
  return public.apply_income_provision_internal(p_id,h,today);
end $$;

create function public.roll_monthly_provisions(p_household uuid,p_today date) returns void
language plpgsql security definer set search_path='' as $$
declare month_start date:=date_trunc('month',p_today::timestamp)::date; g public.savings_goals; remainder numeric;
begin
  for g in select * from public.savings_goals where household_id=p_household
    and monthly_cycle_mode is not null and cycle_start<month_start and target_date<month_start
    order by id for update
  loop
    if g.monthly_cycle_mode='release' then
      select coalesce(sum(case when type='goal_contribution' then amount else -amount end),0) into remainder
      from public.transactions where savings_goal_id=g.id and household_id=p_household and status='posted'
        and type in ('goal_contribution','goal_withdrawal') and date<month_start;
      if remainder>0 then
        insert into public.transactions(household_id,created_by,type,amount,date,savings_goal_id,description)
          values(p_household,g.created_by,'goal_withdrawal',remainder,month_start,g.id,'Sobrante liberado al cerrar el mes');
      end if;
    end if;
    update public.income_provision_entries set closed_at=month_start where goal_id=g.id
      and scheduled_on<month_start and pending>0;
    update public.savings_goals set cycle_start=month_start,
      target_date=(month_start+interval '1 month - 1 day')::date where id=g.id;
  end loop;
end $$;

create function public.prepare_income_provisions(p_household uuid,p_today date) returns void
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
    select p.goal_id,p.priority,p.automatic,p.calculation,p.value,t.id income_id,t.date as occurrence,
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
    select p.goal_id,p.priority,p.automatic,p.calculation,p.value,null::uuid,c.occurrence,null::numeric,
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
    requested:=least(requested,pending,candidate.income_amount);
    entry:=null;
    insert into public.income_provision_entries(household_id,goal_id,income_id,scheduled_on,requested)
    values(p_household,candidate.goal_id,candidate.income_id,candidate.occurrence,requested)
    on conflict do nothing returning id into entry;
    if entry is not null and requested > 0 and candidate.automatic then
      perform public.apply_income_provision_internal(entry,p_household,p_today);
    end if;
  end loop;
end $$;

revoke all on function public.configure_income_provision(uuid,uuid,date,text,numeric,boolean,integer,public.recurring_frequency),
  public.apply_income_provision_internal(uuid,uuid,date),public.apply_income_provision(uuid),
  public.prepare_income_provisions(uuid,date),public.roll_monthly_provisions(uuid,date) from public,anon,authenticated;
grant execute on function public.configure_income_provision(uuid,uuid,date,text,numeric,boolean,integer,public.recurring_frequency),
  public.apply_income_provision(uuid) to authenticated;
grant execute on function public.prepare_income_provisions(uuid,date) to service_role;

create function public.reverse_income_provision_contribution() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  if old.income_id is not null and not exists(select 1 from public.transactions where id=old.income_id) then
    delete from public.transactions t using public.income_provision_movements m
    where m.entry_id=old.id and t.id=m.contribution_id and t.household_id=old.household_id;
  end if;
  return old;
end $$;
create trigger income_provision_reverse_before_delete before delete on public.income_provision_entries
  for each row execute function public.reverse_income_provision_contribution();
revoke all on function public.reverse_income_provision_contribution() from public,anon,authenticated;

create function public.restore_provision_pending_amount() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  update public.income_provision_entries e set applied=greatest(0,e.applied-old.amount)
  where e.id=old.entry_id and (e.income_id is null or exists(select 1 from public.transactions where id=e.income_id));
  return old;
end $$;
create trigger provision_movement_restore_pending after delete on public.income_provision_movements
  for each row execute function public.restore_provision_pending_amount();
revoke all on function public.restore_provision_pending_amount() from public,anon,authenticated;

create or replace function public.savings_snapshot(p_module public.module_name default 'savings') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; begin
  if p_module not in ('savings','dashboard') or not public.has_module_access(p_module,'view') then raise exception 'Sin permiso para consultar ahorro'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'type',g.type,'target_amount',g.target_amount,
    'target_date',g.target_date,'account_id',g.account_id,'color',g.color,'icon',g.icon,'balance',coalesce(t.balance,0),
    'cadence',g.cadence,'monthly_cycle_mode',g.monthly_cycle_mode,'cycle_start',g.cycle_start,'last_purchase_date',g.last_purchase_date,
    'last_contribution_date',t.last_contribution,
    'spent',coalesce((select sum(e.amount) from public.savings_goal_expenses e where e.goal_id=g.id),0)) order by g.created_at desc),'[]'::jsonb)
    into result from public.savings_goals g left join lateral (
      select sum(case when type='goal_contribution' then amount else -amount end) balance,
        max(date) filter (where type='goal_contribution') last_contribution
      from public.transactions where savings_goal_id=g.id and status='posted' and date <= (select (now() at time zone timezone)::date from public.households where id=g.household_id)) t on true
    where g.household_id=(select public.current_household_id());
  return result;
end $$;
