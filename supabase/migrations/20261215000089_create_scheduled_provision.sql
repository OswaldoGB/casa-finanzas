create function public.create_scheduled_provision(
  p_fund jsonb, p_rule_id uuid, p_starts_on date, p_calculation text, p_value numeric,
  p_automatic boolean, p_priority integer, p_frequency public.recurring_frequency, p_uncapped boolean
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  fund public.savings_goals;
  goal_id uuid;
begin
  if p_rule_id is null and p_frequency is null then
    raise exception 'Elige cuándo apartar';
  end if;
  select * into fund from jsonb_populate_record(null::public.savings_goals, p_fund);
  insert into public.savings_goals (
    household_id, created_by, name, type, target_amount, target_date,
    account_id, color, icon, cadence, cycle_start, monthly_cycle_mode
  ) values (
    public.current_household_id(), auth.uid(), fund.name, 'provision', fund.target_amount,
    fund.target_date, fund.account_id, fund.color, fund.icon, fund.cadence,
    fund.cycle_start, fund.monthly_cycle_mode
  ) returning id into goal_id;

  perform public.configure_income_provision_with_cap(
    goal_id, p_rule_id, p_starts_on, p_calculation, p_value, p_automatic, p_priority, p_frequency, p_uncapped
  );
  return goal_id;
end $$;

revoke all on function public.create_scheduled_provision(jsonb,uuid,date,text,numeric,boolean,integer,public.recurring_frequency,boolean) from public, anon;
grant execute on function public.create_scheduled_provision(jsonb,uuid,date,text,numeric,boolean,integer,public.recurring_frequency,boolean) to authenticated;
