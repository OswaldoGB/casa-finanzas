create or replace function public.next_occurrence_date(p_current date,p_anchor date,p_frequency public.recurring_frequency,p_interval integer)
returns date language plpgsql immutable set search_path = '' as $$
declare target date;
declare occurrence_index integer;
declare day_offset integer := case when p_frequency = 'early_payday' then 1 else 0 end;
declare anchor_day integer := extract(day from p_anchor)::integer;
begin
  if p_frequency in ('early_payday','semi_monthly') then
    target := date_trunc('month', p_current)::date;
    occurrence_index := p_interval + case
      when extract(day from p_current) < 15 - day_offset then -1
      when p_current < (target + interval '1 month')::date - 1 - day_offset then 0
      else 1 end;
    target := (target + make_interval(months => occurrence_index / 2))::date;
    if occurrence_index % 2 = 0 then return target + 14 - day_offset; end if;
    return (target + interval '1 month')::date - 1 - day_offset;
  end if;
  if p_frequency = 'weekly' then return p_current + 7 * p_interval; end if;
  if p_frequency = 'biweekly' then return p_current + 14 * p_interval; end if;
  if p_frequency = 'monthly' then
    target := (date_trunc('month',p_current) + make_interval(months => p_interval))::date;
  else
    target := make_date(extract(year from p_current)::integer + p_interval,extract(month from p_anchor)::integer,1);
  end if;
  return target + least(anchor_day,extract(day from target + interval '1 month - 1 day')::integer) - 1;
end $$;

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
    case when p_frequency in ('early_payday','semi_monthly') then public.next_occurrence_date(p_starts_on-1,p_starts_on,p_frequency,1)
      when p_frequency is not null then p_starts_on end)
  on conflict(goal_id) do update set income_rule_id=excluded.income_rule_id,starts_on=excluded.starts_on,
    calculation=excluded.calculation,value=excluded.value,automatic=excluded.automatic,priority=excluded.priority,
    frequency=excluded.frequency,next_date=case when r.frequency=excluded.frequency and r.starts_on=excluded.starts_on
      then r.next_date else excluded.next_date end;
end $$;
