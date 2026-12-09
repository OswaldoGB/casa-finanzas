create table public.project_savings_goals (
  project_id uuid primary key,
  goal_id uuid not null unique,
  household_id uuid not null,
  foreign key (project_id, household_id) references public.projects(id, household_id) on delete cascade,
  foreign key (goal_id, household_id) references public.savings_goals(id, household_id) on delete cascade
);

alter table public.project_savings_goals enable row level security;
create policy project_savings_goals_read on public.project_savings_goals for select to authenticated
  using (household_id = (select public.current_household_id())
    and (select public.has_module_access('projects','view'))
    and (select public.has_module_access('savings','view')));
create policy project_savings_goals_write on public.project_savings_goals for all to authenticated
  using (household_id = (select public.current_household_id())
    and (select public.has_module_access('projects','edit'))
    and (select public.has_module_access('savings','edit')))
  with check (household_id = (select public.current_household_id())
    and (select public.has_module_access('projects','edit'))
    and (select public.has_module_access('savings','edit')));
grant select, insert, update, delete on public.project_savings_goals to authenticated;

create function public.assign_goal_expenses_to_project(p_project_id uuid,p_expense_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id(); goal uuid; moved integer;
begin
  if h is null or not (public.has_module_access('projects','edit')
    and public.has_module_access('transactions','edit') and public.has_module_access('savings','view')) then
    raise exception 'Sin permiso para asignar gastos';
  end if;
  if p_expense_ids is null or cardinality(p_expense_ids) not between 1 and 100 then
    raise exception 'Selecciona entre 1 y 100 gastos';
  end if;
  select goal_id into goal from public.project_savings_goals
    where project_id = p_project_id and household_id = h for share;
  if not found then raise exception 'Vincula primero una meta a este proyecto'; end if;

  perform 1 from public.savings_goal_expenses e
    where e.goal_id = goal and e.household_id = h and e.expense_transaction_id = any(p_expense_ids)
    order by e.expense_transaction_id for share;
  update public.transactions t set project_id = p_project_id
    where t.household_id = h and t.id = any(p_expense_ids) and t.type = 'expense' and t.status = 'posted'
      and (t.project_id is null or t.project_id = p_project_id)
      and exists (select 1 from public.savings_goal_expenses e
        where e.goal_id = goal and e.household_id = h and e.expense_transaction_id = t.id);
  get diagnostics moved = row_count;
  if moved <> cardinality(p_expense_ids) then
    raise exception 'Hay gastos que ya pertenecen a otro proyecto o dejaron de estar disponibles';
  end if;
  return moved;
end $$;
revoke all on function public.assign_goal_expenses_to_project(uuid, uuid[]) from public, anon;
grant execute on function public.assign_goal_expenses_to_project(uuid, uuid[]) to authenticated;
