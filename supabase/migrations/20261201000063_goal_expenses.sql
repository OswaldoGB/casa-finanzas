-- Gastos cargados a una meta: "compré cosas para el viaje con mi dinero normal;
-- que salgan de lo apartado". El gasto ya movió el dinero, así que cargarlo es un
-- retiro de la meta SIN mover cuentas (lo apartado baja y el disponible se recupera)
-- más un vínculo gasto ↔ meta como constancia. Borrar el vínculo o el gasto deshace
-- el retiro, y borrar el retiro quita el vínculo: nunca quedan desincronizados.
create table public.savings_goal_expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  goal_id uuid not null,
  expense_transaction_id uuid not null unique,
  withdrawal_transaction_id uuid not null unique,
  amount numeric(14,2) not null check (amount > 0),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key (goal_id, household_id) references public.savings_goals(id, household_id) on delete cascade,
  foreign key (expense_transaction_id, household_id) references public.transactions(id, household_id) on delete cascade,
  foreign key (withdrawal_transaction_id, household_id) references public.transactions(id, household_id) on delete cascade,
  foreign key (created_by, household_id) references public.profiles(id, household_id)
);
create index savings_goal_expenses_goal_idx on public.savings_goal_expenses (goal_id);

alter table public.savings_goal_expenses enable row level security;
create policy savings_goal_expenses_read on public.savings_goal_expenses for select to authenticated
  using (household_id = (select public.current_household_id()) and (select public.has_module_access('savings','view')));
grant select on public.savings_goal_expenses to authenticated;

-- Si se va el vínculo (quitar, borrar el gasto o la meta), se va su retiro.
create function public.drop_goal_expense_withdrawal() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from public.transactions where id = old.withdrawal_transaction_id;
  return old;
end $$;
create trigger savings_goal_expenses_drop_withdrawal after delete on public.savings_goal_expenses
  for each row execute function public.drop_goal_expense_withdrawal();

create function public.redeem_goal_expense(p_goal_id uuid, p_transaction_id uuid, p_amount numeric default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); goal public.savings_goals; tx public.transactions;
  amt numeric; bal numeric; withdrawal uuid; result uuid; begin
  if h is null or not(public.has_module_access('savings','edit') and public.has_module_access('transactions','view')) then
    raise exception 'Sin permiso para cargar gastos a la meta'; end if;
  select * into goal from public.savings_goals where id=p_goal_id and household_id=h for update;
  if not found then raise exception 'Meta no disponible'; end if;
  select * into tx from public.transactions where id=p_transaction_id and household_id=h and type='expense' and status='posted';
  if not found then raise exception 'Elige un gasto registrado'; end if;
  if exists(select 1 from public.savings_goal_expenses where expense_transaction_id=tx.id) then
    raise exception 'Ese gasto ya está cargado a una meta'; end if;
  amt:=coalesce(p_amount, tx.amount);
  if amt<=0 or amt<>round(amt,2) or amt>tx.amount then raise exception 'El monto debe ser mayor que cero y no superar el gasto'; end if;
  select coalesce(sum(case when type='goal_contribution' then amount else -amount end),0) into bal
    from public.transactions where savings_goal_id=goal.id and status='posted';
  if amt>bal then raise exception 'La meta solo tiene % apartado', to_char(bal,'FM999G999G990D00'); end if;
  insert into public.transactions(household_id,created_by,type,amount,date,savings_goal_id,description)
    values(h,auth.uid(),'goal_withdrawal',amt,tx.date,goal.id,
      'Gasto cargado: '||coalesce(nullif(trim(tx.description),''),goal.name))
    returning id into withdrawal;
  insert into public.savings_goal_expenses(household_id,goal_id,expense_transaction_id,withdrawal_transaction_id,amount,created_by)
    values(h,goal.id,tx.id,withdrawal,amt,auth.uid()) returning id into result;
  return result;
end $$;

create function public.unredeem_goal_expense(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not(public.has_module_access('savings','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para quitar gastos de la meta'; end if;
  delete from public.savings_goal_expenses where id=p_id and household_id=public.current_household_id();
end $$;

revoke all on function public.redeem_goal_expense(uuid,uuid,numeric), public.unredeem_goal_expense(uuid) from public, anon;
grant execute on function public.redeem_goal_expense(uuid,uuid,numeric), public.unredeem_goal_expense(uuid) to authenticated;
revoke all on function public.drop_goal_expense_withdrawal() from public;

-- Lo gastado en la meta NO es retroceso: el resumen devuelve "spent" para que el
-- avance muestre lo aportado (queda apartado + gastado) y aparte lo gastado.
create or replace function public.savings_snapshot(p_module public.module_name default 'savings') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; begin
  if p_module not in ('savings','dashboard') or not public.has_module_access(p_module,'view') then raise exception 'Sin permiso para consultar ahorro'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'type',g.type,'target_amount',g.target_amount,
    'target_date',g.target_date,'account_id',g.account_id,'color',g.color,'icon',g.icon,'balance',coalesce(t.balance,0),
    'cadence',g.cadence,'cycle_start',g.cycle_start,'last_purchase_date',g.last_purchase_date,
    'last_contribution_date',t.last_contribution,
    'spent',coalesce((select sum(e.amount) from public.savings_goal_expenses e where e.goal_id=g.id),0)) order by g.created_at desc),'[]'::jsonb)
    into result from public.savings_goals g left join lateral (
      select sum(case when type='goal_contribution' then amount else -amount end) balance,
        max(date) filter (where type='goal_contribution') last_contribution
      from public.transactions where savings_goal_id=g.id and status='posted' and date <= (select (now() at time zone timezone)::date from public.households where id=g.household_id)) t on true
    where g.household_id=(select public.current_household_id());
  return result;
end $$;
