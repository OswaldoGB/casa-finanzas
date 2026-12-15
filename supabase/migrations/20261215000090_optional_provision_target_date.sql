alter table public.savings_goals
  drop constraint savings_goals_cadence_shape,
  add constraint savings_goals_cadence_shape check (
    cadence is null or (
      type = 'provision' and cycle_start is not null
      and (target_date is null or target_date > cycle_start)
    )
  );

create function public.check_provision_target_date()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.income_provision_rules
    where goal_id = new.id and calculation = 'target'
  ) then
    raise exception 'Para quitar la fecha objetivo, primero cambia el cálculo de los aportes';
  end if;
  return new;
end $$;

revoke all on function public.check_provision_target_date() from public, anon, authenticated;

create trigger check_provision_target_date
before update of target_date on public.savings_goals
for each row when (old.target_date is not null and new.target_date is null)
execute function public.check_provision_target_date();
