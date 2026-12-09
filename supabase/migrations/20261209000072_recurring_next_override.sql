create table public.recurring_occurrence_overrides (
  rule_id uuid not null,
  household_id uuid not null,
  scheduled_on date not null,
  operation text not null check(operation in ('reschedule','skip','link')),
  effective_on date not null,
  amount numeric(14,2) check(amount > 0),
  linked_transaction_id uuid unique,
  primary key(rule_id,scheduled_on),
  foreign key(rule_id,household_id) references public.recurring_rules(id,household_id) on delete cascade,
  foreign key(linked_transaction_id,household_id) references public.transactions(id,household_id) on delete cascade,
  check((operation='link')=(linked_transaction_id is not null))
);
alter table public.recurring_occurrence_overrides enable row level security;
create policy recurring_occurrence_overrides_read on public.recurring_occurrence_overrides for select to authenticated
  using (household_id=(select public.current_household_id())
    and ((select public.has_module_access('transactions','view')) or (select public.has_module_access('projections','view'))));
grant select on public.recurring_occurrence_overrides to authenticated;
create index recurring_overrides_due_idx on public.recurring_occurrence_overrides(household_id,effective_on);

create function public.set_next_recurring_override(
  p_rule_id uuid,p_slot date,p_operation text,p_effective_on date,p_amount numeric,p_link uuid
) returns void language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); r public.recurring_rules; selected public.transactions; next_slot date;
begin
  if h is null or not public.has_module_access('transactions','edit') or
    not exists(select 1 from public.profiles where id=auth.uid() and household_id=h and role='admin') then
    raise exception 'Sin permiso para editar recurrentes';
  end if;
  select * into r from public.recurring_rules where id=p_rule_id and household_id=h and is_active for update;
  if not found or p_slot is distinct from r.next_run_date then raise exception 'El próximo movimiento ya cambió'; end if;
  if p_operation='reset' then
    delete from public.recurring_occurrence_overrides where rule_id=r.id and scheduled_on=p_slot;
    return;
  end if;
  next_slot:=public.next_occurrence_date(p_slot,r.start_date,r.frequency,r.interval_count);
  if p_operation='reschedule' then
    if p_effective_on is null or p_effective_on>=next_slot then
      raise exception 'Elige una fecha anterior a la siguiente ocurrencia';
    end if;
    if p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount then raise exception 'Monto inválido'; end if;
  elsif p_operation='skip' then
    p_effective_on:=p_slot; p_amount:=null;
  elsif p_operation='link' then
    select * into selected from public.transactions where id=p_link and household_id=h and status='posted'
      and type=r.type and account_id=r.account_id and recurring_rule_id is null
      and destination_account_id is not distinct from r.destination_account_id for share;
    if not found then raise exception 'Elige un movimiento publicado compatible'; end if;
    p_effective_on:=least(selected.date,p_slot); p_amount:=null;
  else raise exception 'Acción inválida';
  end if;
  insert into public.recurring_occurrence_overrides(rule_id,household_id,scheduled_on,operation,effective_on,amount,linked_transaction_id)
  values(r.id,h,p_slot,p_operation,p_effective_on,p_amount,case when p_operation='link' then p_link end)
  on conflict(rule_id,scheduled_on) do update set operation=excluded.operation,effective_on=excluded.effective_on,
    amount=excluded.amount,linked_transaction_id=excluded.linked_transaction_id;
end $$;
revoke all on function public.set_next_recurring_override(uuid,date,text,date,numeric,uuid) from public,anon;
grant execute on function public.set_next_recurring_override(uuid,date,text,date,numeric,uuid) to authenticated;

create function public.process_household_recurring(p_household uuid,p_today date) returns integer
language plpgsql security definer set search_path='' as $$
declare r public.recurring_rules; o public.recurring_occurrence_overrides; next_slot date; operation_date date;
  created integer:=0; inserted uuid; target_count integer;
begin
  for r in
    select x.* from public.recurring_rules x
    left join public.recurring_occurrence_overrides a on a.rule_id=x.id and a.scheduled_on=x.next_run_date
    where x.household_id=p_household and x.is_active and coalesce(a.effective_on,x.next_run_date)<=p_today
    order by x.id for update of x skip locked
  loop
    if exists(select 1 from public.accounts a where a.household_id=p_household and a.is_archived
      and a.id in (r.account_id,r.destination_account_id)) then
      update public.recurring_rules set is_active=false where id=r.id;
      continue;
    end if;
    for target_count in 1..100 loop
      select * into o from public.recurring_occurrence_overrides where rule_id=r.id and scheduled_on=r.next_run_date;
      operation_date:=coalesce(o.effective_on,r.next_run_date);
      exit when operation_date>p_today or (r.end_date is not null and r.next_run_date>r.end_date);
      if o.operation is null or o.operation='reschedule' then
        inserted:=null;
        insert into public.transactions(household_id,created_by,type,status,amount,date,account_id,destination_account_id,
          category_id,payment_method_id,description,notes,project_id,loan_id,savings_goal_id,recurring_rule_id,recurring_on)
        values(p_household,r.created_by,r.type,case when r.mode='auto' then 'posted' else 'pending' end::public.transaction_status,
          coalesce(o.amount,r.amount),operation_date,r.account_id,r.destination_account_id,r.category_id,r.payment_method_id,
          r.description,r.notes,r.project_id,r.loan_id,r.savings_goal_id,r.id,r.next_run_date)
        on conflict (recurring_rule_id,(coalesce(recurring_on,date))) where recurring_rule_id is not null
          do nothing returning id into inserted;
        if inserted is not null then created:=created+1; end if;
      end if;
      next_slot:=public.next_occurrence_date(r.next_run_date,r.start_date,r.frequency,r.interval_count);
      update public.recurring_rules set next_run_date=next_slot,is_active=(r.end_date is null or next_slot<=r.end_date)
        where id=r.id returning * into r;
      exit when not r.is_active;
    end loop;
  end loop;
  return created;
end $$;
revoke all on function public.process_household_recurring(uuid,date) from public,anon,authenticated;
grant execute on function public.process_household_recurring(uuid,date) to service_role;


create or replace function public.analytics_snapshot(p_from date, p_to date, p_module public.module_name)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare household uuid := public.current_household_id();
declare today date;
declare result jsonb;
begin
  if household is null or p_module not in ('dashboard', 'reports')
    or not public.has_module_access(p_module, 'view') then
    raise exception 'Sin permiso para consultar este resumen' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Rango de fechas inválido';
  end if;
  select (now() at time zone h.timezone)::date into today
    from public.households h where h.id = household;
  with recursive occurrences as ( select r.*, r.next_run_date as occurrence from public.recurring_rules r where r.household_id = household and r.is_active and (r.next_run_date <= today + 14 or exists (
      select 1 from public.recurring_occurrence_overrides adjustment
      where adjustment.rule_id=r.id and adjustment.scheduled_on=r.next_run_date and adjustment.effective_on<=today+14
    )) union all select o.id,o.household_id,o.created_by,o.name,o.type,o.amount,o.account_id,o.destination_account_id,o.category_id,o.payment_method_id,o.description,o.notes,o.project_id,o.loan_id,o.savings_goal_id,o.frequency,o.interval_count,o.start_date,o.end_date,o.next_run_date,o.mode,o.is_active,o.created_at,o.updated_at,public.next_occurrence_date(o.occurrence,o.start_date,o.frequency,o.interval_count) from occurrences o where public.next_occurrence_date(o.occurrence,o.start_date,o.frequency,o.interval_count) <= today + 14 and (o.end_date is null or public.next_occurrence_date(o.occurrence,o.start_date,o.frequency,o.interval_count) <= o.end_date) ), selected as (
    select * from public.transactions t where t.household_id = household
      and t.status = 'posted' and t.date between p_from and p_to
  ), months as (
    select month::date from generate_series(
      date_trunc('month', p_to)::date - interval '11 months',
      date_trunc('month', p_to)::date, interval '1 month') month
  )
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
      'income', coalesce(sum(amount) filter (where type = 'income'), 0),
      'expense', coalesce(sum(amount) filter (where type = 'expense'), 0)) from selected),
    'categories', coalesce((select jsonb_agg(row_to_json(grouped) order by grouped.amount desc) from (
      select c.id, c.name, c.color, sum(t.amount) as amount
      from selected t join public.categories c on c.id = t.category_id
      where t.type = 'expense' group by c.id, c.name, c.color
    ) grouped), '[]'::jsonb),
    'methods', coalesce((select jsonb_agg(row_to_json(grouped) order by grouped.amount desc) from (
      select coalesce(m.id::text, 'none') as id, coalesce(m.name, 'Sin especificar') as name,
        sum(t.amount) as amount
      from selected t left join public.payment_methods m on m.id = t.payment_method_id
      where t.type = 'expense' group by m.id, m.name
    ) grouped), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(row_to_json(grouped) order by grouped.name) from (
      select p.id, p.full_name as name,
        coalesce(sum(t.amount) filter (where t.type = 'income'), 0) as income,
        coalesce(sum(t.amount) filter (where t.type = 'expense'), 0) as expense
      from selected t join public.profiles p on p.id = t.created_by
      where t.type in ('income', 'expense') group by p.id, p.full_name
    ) grouped), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(row_to_json(grouped) order by grouped.amount desc) from (
      select t.project_id as id, p.name, sum(t.amount) as amount
      from selected t join public.projects p on p.id = t.project_id and p.household_id = household where t.type = 'expense' group by t.project_id,p.name
    ) grouped), '[]'::jsonb),
    'trend', (select jsonb_agg(row_to_json(grouped) order by grouped.month) from (
      select m.month,
        coalesce(sum(t.amount) filter (where t.type = 'income'), 0) as income,
        coalesce(sum(t.amount) filter (where t.type = 'expense'), 0) as expense
      from months m left join public.transactions t on t.household_id = household
        and t.status = 'posted' and t.date >= m.month and t.date < m.month + interval '1 month'
        and t.date <= p_to
      group by m.month
    ) grouped),
    'netWorth', (select jsonb_agg(row_to_json(grouped) order by grouped.month) from (
      select m.month, coalesce((select sum(case when a.type = 'credit_card' then -1 else 1 end *
        public.account_balance_on(a.id, least((m.month + interval '1 month - 1 day')::date, p_to)))
        from public.accounts a where a.household_id = household and (a.created_at at time zone (select timezone from public.households where id = household))::date <= least((m.month + interval '1 month - 1 day')::date, p_to)), 0) + coalesce((select sum(case when l.direction = 'borrowed' then -greatest(0, l.amount - coalesce((select sum(t.amount) from public.transactions t where t.loan_id=l.id and t.type='loan_out' and t.status='posted' and t.date <= least((m.month + interval '1 month - 1 day')::date,p_to)),0)) else greatest(0, coalesce((select sum(case when t.type = 'loan_out' then t.amount else -t.amount end) from public.transactions t where t.loan_id=l.id and t.status='posted' and t.date <= least((m.month + interval '1 month - 1 day')::date,p_to)),0)) end) from public.loans l where l.household_id=household and (l.direction <> 'borrowed' or l.date <= least((m.month + interval '1 month - 1 day')::date,p_to)) and (l.written_off_at is null or l.written_off_at > least((m.month + interval '1 month - 1 day')::date,p_to))),0) as balance
      from months m
    ) grouped),
    'upcoming', coalesce((select jsonb_agg(row_to_json(grouped) order by grouped.date) from (
      select r.id, r.name, coalesce(o.effective_on,r.occurrence) as date,
        coalesce(o.amount,r.amount) * case when r.type = 'income' then 1 else -1 end as amount,
        case when a.type in ('cash', 'checking', 'savings')
          then coalesce(o.amount,r.amount) * case when r.type = 'income' then 1 else -1 end else 0 end + case when destination.type in ('cash', 'checking', 'savings') then coalesce(o.amount,r.amount) else 0 end as "cashImpact",
        case when destination.type = 'credit_card' then destination.id when a.type = 'credit_card' and r.type = 'income' then a.id else null end as "repaymentCardId", 'recurring'::text as kind
      from occurrences r join public.accounts a on a.id = r.account_id left join public.accounts destination on destination.id = r.destination_account_id
      left join public.recurring_occurrence_overrides o on o.rule_id=r.id and o.scheduled_on=r.occurrence
      where r.household_id = household and r.is_active and not a.is_archived
        and r.type in ('income', 'expense', 'transfer', 'goal_contribution', 'goal_withdrawal') and (destination.id is null or not destination.is_archived) and (o.operation is null or o.operation='reschedule') and coalesce(o.effective_on,r.occurrence) between today and today + 14 and (r.end_date is null or r.occurrence <= r.end_date)
    ) grouped), '[]'::jsonb)
  ) into result;
  return result;
end $$;
