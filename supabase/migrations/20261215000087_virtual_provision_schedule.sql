create or replace function public.configure_income_provision(p_goal_id uuid,p_rule_id uuid,p_starts_on date,p_calculation text,p_value numeric,p_automatic boolean,p_priority integer,p_frequency public.recurring_frequency default null)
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
  if goal.type <> 'provision' then raise exception 'Selecciona una provisión'; end if;
  if (goal.account_id is not null or p_rule_id is not null) and not exists (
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
    case when p_frequency in ('early_payday','semi_monthly') then public.next_occurrence_date(p_starts_on-1,p_starts_on,p_frequency,1)
      when p_frequency is not null then p_starts_on end)
  on conflict(goal_id) do update set income_rule_id=excluded.income_rule_id,starts_on=excluded.starts_on,
    calculation=excluded.calculation,value=excluded.value,automatic=excluded.automatic,priority=excluded.priority,
    frequency=excluded.frequency,next_date=case when r.frequency=excluded.frequency and r.starts_on=excluded.starts_on
      then r.next_date else excluded.next_date end;
end $$;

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
  portion := least(e.requested-e.applied,case when source is not null then greatest(0,total-reserved) else e.requested-e.applied end,greatest(0,g.target_amount-goal_balance));
  if portion <= 0 then return 0; end if;
  insert into public.transactions(household_id,created_by,type,amount,date,savings_goal_id,description)
  values(p_household,coalesce(auth.uid(),inc.created_by,g.created_by),'goal_contribution',portion,p_today,g.id,
    case when e.income_id is null then 'Provisión de calendario · ' else 'Provisión por ingreso · ' end||g.name) returning id into tx;
  insert into public.income_provision_movements(entry_id,contribution_id,household_id,amount)
  values(e.id,tx,p_household,portion);
  update public.income_provision_entries set applied=applied+portion where id=e.id;
  return portion;
end $$;
