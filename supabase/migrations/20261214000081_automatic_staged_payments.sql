alter table public.staged_purchase_plans
  add column automatic_by uuid references public.profiles(id) on delete set null,
  add column automatic_to uuid references public.accounts(id),
  add column automatic_transfer_id uuid,
  add column automatic_error text;

alter table public.user_notifications
  add column finance_transfer_id uuid references public.transactions(id) on delete cascade;

alter table public.user_notifications drop constraint notification_single_source;
alter table public.user_notifications add constraint notification_single_source check (
  (finance_transfer_id is not null and reminder_id is null and finance_card_id is null and finance_closes_on is null)
  or (finance_transfer_id is null and (
    (reminder_id is not null and finance_card_id is null and finance_closes_on is null)
    or (reminder_id is null and finance_card_id is not null and finance_closes_on is not null)
  ))
);

drop policy notifications_self on public.user_notifications;
create policy notifications_self on public.user_notifications for select to authenticated using (
  user_id=(select auth.uid()) and is_active and (
    case when reminder_id is not null then public.can_access_reminder(reminder_id)
    else household_id=(select public.current_household_id()) and (select public.has_module_access('accounts','view')) end
  )
);

create or replace function public.mark_notifications_read(p_id uuid default null)
returns void language sql security definer set search_path = '' as $$
  update public.user_notifications n set read_at = now()
  where n.user_id = auth.uid() and n.is_active and (p_id is null or n.id = p_id) and n.read_at is null
    and (case when n.reminder_id is not null then public.can_access_reminder(n.reminder_id)
      else n.household_id = public.current_household_id() and public.has_module_access('accounts','view') end)
$$;

create index staged_purchase_plans_automatic_due
  on public.staged_purchase_plans(household_id, planned_on)
  where automatic_by is not null;

create function public.save_staged_purchase_schedule_automatic(
  p_track_id uuid, p_account_id uuid, p_installments jsonb, p_destination uuid
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_destination is not null and (p_destination = p_account_id or not exists (
    select 1 from public.accounts where id = p_destination and household_id = public.current_household_id()
      and not is_archived and type in ('checking','savings','cash')
  )) then raise exception 'Elige una cuenta de destino activa distinta de la cuenta de origen'; end if;
  perform public.save_staged_purchase_schedule_with_mode(
    p_track_id, p_account_id, p_installments, case when p_destination is not null then false else null end
  );
  update public.staged_purchase_plans
  set automatic_by = case when p_destination is not null then auth.uid() else null end,
      automatic_to = p_destination,
      automatic_error = null
  where household_id = public.current_household_id() and track_id = p_track_id
    and id in (select id from jsonb_to_recordset(p_installments) as x(id uuid));
end $$;

revoke all on function public.save_staged_purchase_schedule_automatic(uuid,uuid,jsonb,uuid) from public, anon;
grant execute on function public.save_staged_purchase_schedule_automatic(uuid,uuid,jsonb,uuid) to authenticated;

create function public.account_balance_on_for_household(p_account_id uuid, p_date date, p_household uuid)
returns numeric(14,2)
language sql stable security definer set search_path = '' as $$
  select (a.opening_balance + case when a.type = 'credit_card' then -1 else 1 end *
    coalesce((
      select sum(m.delta) from (
        select case t.type
          when 'income' then t.amount
          when 'loan_repayment' then t.amount
          when 'expense' then -t.amount
          when 'loan_out' then -t.amount
          when 'transfer' then -t.amount
          when 'goal_contribution' then -t.amount
          when 'goal_withdrawal' then -t.amount
        end as delta
        from public.transactions t
        where t.household_id = a.household_id and t.account_id = a.id
          and t.status = 'posted' and t.date <= p_date
        union all
        select t.amount
        from public.transactions t
        where t.household_id = a.household_id and t.destination_account_id = a.id
          and t.status = 'posted' and t.date <= p_date
      ) m
    ), 0))::numeric(14,2)
  from public.accounts a
  where a.id = p_account_id and a.household_id = p_household
$$;
revoke all on function public.account_balance_on_for_household(uuid,date,uuid) from public, anon, authenticated;

create or replace function public.account_balance_on(p_account_id uuid, p_date date)
returns numeric(14,2) language sql stable security definer set search_path = '' as $$
  select public.account_balance_on_for_household(p_account_id, p_date, public.current_household_id())
  where public.can_read_accounts();
$$;

create function public.process_automatic_staged_payments(p_household uuid, p_today date)
returns integer language plpgsql security definer
set search_path = ''
as $$
declare candidate record; plan public.staged_purchase_plans; track public.card_purchase_tracks;
  created integer := 0; closes date; source_name text; destination_name text; transfer_id uuid; purchase_amount numeric;
begin
  for candidate in
    select p.id, p.track_id from public.staged_purchase_plans p
    join public.card_purchase_tracks t on t.id = p.track_id and t.staged
    where p.household_id = p_household and p.planned_on <= p_today
      and p.automatic_by is not null and p.automatic_transfer_id is null
      and not exists (select 1 from public.card_purchase_track_payments a
        where a.track_id = p.track_id and a.card_payment_id = p.id)
    order by p.planned_on, p.id
  loop
    begin
      select * into track from public.card_purchase_tracks
        where id = candidate.track_id and household_id = p_household and staged for update skip locked;
      if not found then continue; end if;
      select * into plan from public.staged_purchase_plans
        where id = candidate.id and track_id = track.id and household_id = p_household
          and automatic_by is not null and automatic_transfer_id is null and planned_on <= p_today for update;
      if not found or exists (select 1 from public.card_purchase_track_payments
        where track_id = track.id and card_payment_id = plan.id) then continue; end if;
      if not exists (
        select 1 from public.profiles p where p.id = plan.automatic_by and p.household_id = p_household
          and (p.role = 'admin' or 2 = (select count(distinct mp.module) from public.module_permissions mp
            where mp.user_id = p.id and mp.household_id = p.household_id
              and mp.module in ('accounts','transactions') and mp.level = 'edit'))
      ) then
        raise exception 'La persona que programó el abono ya no tiene permiso';
      end if;
      select cycle.closes_on, x.amount into closes, purchase_amount
        from public.transactions x join public.accounts a on a.id = track.card_id and a.household_id = p_household
        cross join lateral public.purchase_card_cycle(x.date, a.statement_closing_day, a.payment_due_day, track.assigned_closes_on) cycle
        where x.id = track.transaction_id and x.household_id = p_household and x.account_id = a.id
          and x.type = 'expense' and x.status = 'posted';
      if not found then raise exception 'La compra ya no está disponible en esta tarjeta'; end if;
      if public.card_cut_settled(track.card_id, closes) then
        raise exception 'El corte ya está saldado. Puedes aplicar el pago existente a la compra';
      end if;
      if plan.amount > purchase_amount
        - coalesce((select sum(amount) from public.card_purchase_track_payments where track_id = track.id), 0)
        - coalesce((select sum(p.amount) from public.staged_purchase_plans p
          join public.transactions tx on tx.id = p.automatic_transfer_id and tx.status = 'posted'
          where p.track_id = track.id and not exists (select 1 from public.card_purchase_track_payments a
            where a.track_id = track.id and a.card_payment_id = p.id)), 0) then
        raise exception 'El abono supera el saldo pendiente de reservar';
      end if;
      perform 1 from public.accounts where household_id = p_household
        and id in (plan.account_id, plan.automatic_to) order by id for update;
      select name into source_name from public.accounts where id = plan.account_id
        and household_id = p_household and not is_archived and type in ('checking','savings','cash');
      select name into destination_name from public.accounts where id = plan.automatic_to
        and household_id = p_household and not is_archived and type in ('checking','savings','cash');
      if source_name is null or destination_name is null or plan.account_id = plan.automatic_to then
        raise exception 'Revisa las cuentas de origen y destino de la transferencia';
      end if;
      if plan.amount > public.account_balance_on_for_household(plan.account_id, p_today, p_household) then
        raise exception 'Saldo insuficiente en la cuenta de origen';
      end if;
      insert into public.transactions (
        household_id, created_by, type, amount, date, account_id, destination_account_id, description, notes
      ) values (
        p_household, plan.automatic_by, 'transfer', plan.amount, p_today, plan.account_id, plan.automatic_to,
        'Reserva para abono · ' || destination_name,
        'Transferencia registrada en Casa & Finanzas. Haz la transferencia real desde tu banco.'
      ) returning id into transfer_id;
      update public.staged_purchase_plans set automatic_transfer_id = transfer_id, automatic_error = null, fixed = true
        where id = plan.id;
      insert into public.user_notifications (
        household_id, user_id, finance_transfer_id, schedule_revision, condition_key, message
      ) values (
        p_household, plan.automatic_by, transfer_id, 0, 'staged-transfer:' || plan.id::text,
        format('Haz la transferencia real de $%s desde %s a %s. El movimiento ya está registrado en Casa & Finanzas.',
          plan.amount, source_name, destination_name)
      );
      created := created + 1;
    exception when raise_exception or insufficient_privilege then
      update public.staged_purchase_plans set automatic_error = sqlerrm
        where id = candidate.id and household_id = p_household and automatic_by = plan.automatic_by
          and automatic_transfer_id is null and planned_on = plan.planned_on
          and account_id = plan.account_id and amount = plan.amount and automatic_to = plan.automatic_to
          and not exists (select 1 from public.card_purchase_track_payments
            where track_id = candidate.track_id and card_payment_id = candidate.id);
    end;
  end loop;
  return created;
end $$;

revoke all on function public.process_automatic_staged_payments(uuid,date) from public, anon, authenticated;
grant execute on function public.process_automatic_staged_payments(uuid,date) to service_role;

create or replace function public.save_staged_purchase_plan(
  p_id uuid,p_track_id uuid,p_account_id uuid,p_planned_on date,p_amount numeric
) returns uuid language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id(); track public.card_purchase_tracks; total numeric; assigned numeric; budgeted numeric;
begin
  if h is null or not (public.has_module_access('accounts','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para programar abonos'; end if;
  if p_id is null then raise exception 'Abono inválido'; end if;
  select * into track from public.card_purchase_tracks where id = p_track_id and household_id = h for update;
  if not found then raise exception 'Compra no disponible'; end if;
  if exists(select 1 from public.card_purchase_track_payments where track_id = track.id and card_payment_id = p_id) then
    raise exception 'Este abono ya fue confirmado';
  end if;
  if exists (select 1 from public.staged_purchase_plans where id = p_id and track_id = track.id
    and automatic_transfer_id is not null) then
    raise exception 'Este abono ya tiene una transferencia registrada';
  end if;
  if p_amount is null then
    delete from public.staged_purchase_plans where id = p_id and track_id = track.id and household_id = h;
    return p_id;
  end if;
  if not track.staged or p_amount <= 0 or round(p_amount,2) <> p_amount or p_planned_on is null then
    raise exception 'Revisa el importe y la fecha del abono';
  end if;
  if not exists(select 1 from public.accounts where id = p_account_id and household_id = h
    and not is_archived and type in ('cash','checking','savings')) then raise exception 'Elige una cuenta de efectivo o banco'; end if;
  select amount into total from public.transactions where id = track.transaction_id and household_id = h
    and account_id=track.card_id and type='expense' and status='posted' and date<=p_planned_on;
  if not found then raise exception 'La fecha debe ser posterior o igual a la compra'; end if;
  select coalesce(sum(amount),0) into assigned from public.card_purchase_track_payments where track_id = track.id;
  select coalesce(sum(p.amount),0) into budgeted from public.staged_purchase_plans p
    where p.track_id = track.id and p.id <> p_id
      and not exists(select 1 from public.card_purchase_track_payments a where a.track_id = track.id and a.card_payment_id = p.id);
  if p_amount + assigned + budgeted > total then raise exception 'Lo programado supera el saldo pendiente de la compra'; end if;
  insert into public.staged_purchase_plans(id,household_id,track_id,account_id,planned_on,amount)
  values(p_id,h,track.id,p_account_id,p_planned_on,p_amount)
  on conflict(id) do update set account_id=excluded.account_id,planned_on=excluded.planned_on,amount=excluded.amount
    where public.staged_purchase_plans.track_id=track.id and public.staged_purchase_plans.household_id=h;
  if not found then raise exception 'Abono no disponible'; end if;
  return p_id;
end $$;

create or replace function public.confirm_staged_purchase_plan(p_id uuid,p_paid_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare h uuid := public.current_household_id(); plan public.staged_purchase_plans; track public.card_purchase_tracks;
begin
  if h is null or not (public.has_module_access('accounts','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para confirmar abonos'; end if;
  select * into track from public.card_purchase_tracks t where t.household_id=h and t.id =
    (select track_id from public.staged_purchase_plans where id=p_id and household_id=h) for update;
  if not found or not track.staged then raise exception 'Compra staged no disponible'; end if;
  select * into plan from public.staged_purchase_plans where id=p_id and household_id=h and track_id=track.id for update;
  if not found then raise exception 'Abono programado no disponible'; end if;
  if not exists(select 1 from public.transactions where id=track.transaction_id and date<=p_paid_on) then
    raise exception 'La fecha del pago no puede ser anterior a la compra';
  end if;
  return public.pay_tracked_purchase(plan.id,track.id,p_paid_on,case when plan.automatic_transfer_id is not null then plan.automatic_to else plan.account_id end,plan.amount);
end $$;

create or replace function public.staged_purchase_totals_on(p_today date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h uuid := public.current_household_id();
begin
  if h is null or not public.has_module_access('dashboard','view') then
    raise exception 'Sin acceso a Inicio';
  end if;
  return (
    select coalesce(jsonb_object_agg(card_id, amount), '{}'::jsonb)
    from (
      select t.card_id, sum(greatest(0, x.amount - coalesce((
        select sum(p.amount) from public.card_purchase_track_payments p
        where p.track_id = t.id and p.household_id = h
      ), 0) - coalesce((
        select sum(p.amount) from public.staged_purchase_plans p
        where p.track_id = t.id and p.household_id = h and p.fixed and p.planned_on <= p_today
          and (p.automatic_transfer_id is null or exists (select 1 from public.transactions tx
            where tx.id = p.automatic_transfer_id and tx.status = 'posted' and tx.date <= p_today))
          and not exists (
            select 1 from public.card_purchase_track_payments a
            where a.track_id = p.track_id and a.card_payment_id = p.id
          )
      ), 0))) amount
      from public.card_purchase_tracks t
      join public.transactions x on x.id = t.transaction_id and x.household_id = t.household_id
      join public.accounts a on a.id = t.card_id and a.household_id = t.household_id
      left join lateral public.purchase_card_cycle(
        x.date, a.statement_closing_day, a.payment_due_day, t.assigned_closes_on
      ) cycle on true
      where t.household_id = h and t.staged and x.type = 'expense'
        and x.status = 'posted' and x.account_id = t.card_id and x.date <= p_today
        and p_today < public.staged_purchase_due_on(t.id)
        and not public.card_cut_settled(t.card_id, cycle.closes_on)
      group by t.card_id
    ) pending where amount > 0
  );
end $$;
