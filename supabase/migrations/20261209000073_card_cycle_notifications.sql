alter table public.reminder_preferences
  add column card_notice_days integer[] not null default array[7,2,0]
    check (card_notice_days <@ array[7,2,0] and array_position(card_notice_days,null) is null),
  add column card_notice_on_cut boolean not null default true;

alter table public.user_notifications
  alter column reminder_id drop not null,
  add column finance_card_id uuid,
  add column finance_closes_on date,
  add foreign key(finance_card_id,household_id) references public.accounts(id,household_id) on delete cascade,
  add constraint notification_single_source check (
    (reminder_id is not null and finance_card_id is null and finance_closes_on is null)
    or (reminder_id is null and finance_card_id is not null and finance_closes_on is not null)
  ),
  add unique(user_id,finance_card_id,finance_closes_on,condition_key);

create function public.card_notice_conditions(p_now timestamptz,p_user uuid,p_card uuid)
returns table(household_id uuid,user_id uuid,card_id uuid,closes_on date,condition_key text,message text)
language sql stable security definer set search_path = '' as $$
  with loan_sources as (
    select loan_id,purchase_id,closes_on from public.loan_purchase_references
    union all
    select distinct i.loan_id,i.purchase_id,null::date
    from public.loan_purchase_items i
    where not exists (
      select 1 from public.loan_purchase_references r where r.loan_id=i.loan_id and r.purchase_id=i.purchase_id
    )
    and round(i.quantity * i.unit_cents) > coalesce((
      select sum(r.amount_cents) from public.loan_item_repayments r
      join public.transactions t on t.id=r.transaction_id and t.status='posted'
      where r.loan_item_id=i.id
    ),0)
  ), sources as (
    select track.household_id,track.created_by as recipient,t.id as purchase_id,track.assigned_closes_on as assigned_close,false as is_loan
    from public.card_purchase_tracks track
    join public.transactions t on t.id=track.transaction_id and t.account_id=track.card_id
    where track.staged and (p_user is null or track.created_by=p_user) and (p_card is null or track.card_id=p_card)
      and t.amount > coalesce((select sum(p.amount) from public.card_purchase_track_payments p where p.track_id=track.id),0)
    union all
    select l.household_id,l.created_by,source.purchase_id,source.closes_on,true
    from loan_sources source join public.loans l on l.id=source.loan_id
    where l.direction='lent' and l.status='active' and (p_user is null or l.created_by=p_user)
      and l.amount > coalesce((select sum(t.amount) from public.transactions t
        where t.loan_id=l.id and t.type='loan_repayment' and t.status='posted'),0)
  ), cycles as (
    select distinct a.household_id,source.recipient,a.id as card_id,cycle.closes_on,
      month_date.today,cycle.due_on
    from sources source
    join public.transactions t on t.id=source.purchase_id and t.household_id=source.household_id
    join public.accounts a on a.id=t.account_id and a.household_id=t.household_id
    join public.households h on h.id=a.household_id
    cross join lateral (select (p_now at time zone h.timezone)::date as today) month_date
    cross join lateral public.purchase_card_cycle(
      t.date,a.statement_closing_day,a.payment_due_day,source.assigned_close
    ) cycle
    where a.type='credit_card' and not a.is_archived and a.statement_closing_day is not null and a.payment_due_day is not null
      and t.type='expense' and t.status='posted' and t.date<=month_date.today and (p_card is null or a.id=p_card)
      and cycle.closes_on<=month_date.today+7
      and exists (select 1 from public.profiles profile where profile.id=source.recipient and profile.household_id=a.household_id
        and (profile.role='admin' or exists (select 1 from public.module_permissions mp
          where mp.user_id=profile.id and mp.module='accounts' and mp.level in ('view','edit'))
          and (not source.is_loan or exists (select 1 from public.module_permissions mp
            where mp.user_id=profile.id and mp.module='loans' and mp.level in ('view','edit')))))
  )
  select c.household_id,c.recipient,c.card_id,c.closes_on,alert.key,
    case
      when alert.key='cut' then 'Hoy es el corte de una tarjeta con compras pendientes de seguimiento.'
      when deadline.due_on=c.today then 'Hoy vence un corte de tarjeta con compras pendientes de seguimiento.'
      when s.id is not null then 'Se acerca el vencimiento confirmado de un corte de tarjeta.'
      else 'Se acerca el vencimiento estimado de un corte de tarjeta.'
    end
  from cycles c
  left join public.card_statements s on s.card_id=c.card_id and s.closes_on=c.closes_on
  left join public.reminder_preferences f on f.user_id=c.recipient
  cross join lateral (select coalesce(s.due_on,c.due_on) as due_on) deadline
  cross join lateral (
    select min(d) as days from unnest(coalesce(f.card_notice_days,array[7,2,0])) d
    where d>=deadline.due_on-c.today and deadline.due_on>=c.today
  ) offsets
  cross join lateral (
    select 'due:'||deadline.due_on||':'||offsets.days as key where offsets.days is not null
    union all select 'cut' where c.today=c.closes_on and coalesce(f.card_notice_on_cut,true)
  ) alert
  where not public.card_cut_settled(c.card_id,c.closes_on)
$$;

create function public.sync_card_notifications(p_now timestamptz,p_user uuid,p_queue boolean)
returns jsonb language sql security definer set search_path = '' as $$
  with conditions as materialized (select * from public.card_notice_conditions(p_now,p_user,null)),
  deactivated as (
    update public.user_notifications n set is_active=false
    where n.is_active and n.finance_card_id is not null and (p_user is null or n.user_id=p_user)
      and not exists (select 1 from conditions c where (c.user_id,c.card_id,c.closes_on,c.condition_key)
        =(n.user_id,n.finance_card_id,n.finance_closes_on,n.condition_key))
  ), notices as (
    insert into public.user_notifications as n (
      household_id,user_id,finance_card_id,finance_closes_on,schedule_revision,condition_key,message,created_at
    )
    select c.household_id,c.user_id,c.card_id,c.closes_on,0,c.condition_key,c.message,p_now from conditions c
    on conflict (user_id,finance_card_id,finance_closes_on,condition_key)
      do update set is_active=true,message=excluded.message
      where not n.is_active or n.message<>excluded.message
    returning id,user_id
  ), reachable_notices as (
    select id,user_id from notices
    union
    select n.id,n.user_id from public.user_notifications n
    join conditions c on (c.user_id,c.card_id,c.closes_on,c.condition_key)
      =(n.user_id,n.finance_card_id,n.finance_closes_on,n.condition_key) where n.is_active
  ), queued as (
    insert into public.notification_deliveries as d (notification_id,subscription_id,next_attempt_at)
    select n.id,s.id,p_now from reachable_notices n
    join public.reminder_preferences f on f.user_id=n.user_id and f.push_enabled
    join public.push_subscriptions s on s.user_id=n.user_id and s.is_active
    where p_queue
    on conflict (notification_id,subscription_id) do update
      set status='pending',attempts=0,next_attempt_at=excluded.next_attempt_at,last_error=null
      where d.status='cancelled'
  )
  select jsonb_build_object('updated',(select count(*) from notices))
$$;

create function public.prepare_card_notifications(p_now timestamptz default now())
returns jsonb language sql security definer set search_path = '' as $$
  select public.sync_card_notifications(p_now,null,true)
$$;

create function public.refresh_my_card_notifications()
returns jsonb language sql security definer set search_path = '' as $$
  select public.sync_card_notifications(now(),auth.uid(),false) where auth.uid() is not null
    and public.has_module_access('accounts','view')
$$;

create function public.set_card_notification_preferences(p_days integer[],p_on_cut boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_module_access('accounts','view') then raise exception 'Sin acceso a Billetera'; end if;
  insert into public.reminder_preferences(user_id,household_id,card_notice_days,card_notice_on_cut)
  values (auth.uid(),public.current_household_id(),p_days,p_on_cut)
  on conflict(user_id) do update set card_notice_days=excluded.card_notice_days,card_notice_on_cut=excluded.card_notice_on_cut;
  perform public.sync_card_notifications(now(),auth.uid(),false);
end
$$;

revoke all on function public.card_notice_conditions(timestamptz,uuid,uuid),
  public.sync_card_notifications(timestamptz,uuid,boolean),public.prepare_card_notifications(timestamptz),
  public.refresh_my_card_notifications(),public.set_card_notification_preferences(integer[],boolean) from public;
grant execute on function public.prepare_card_notifications(timestamptz) to service_role;
grant execute on function public.refresh_my_card_notifications(),
  public.set_card_notification_preferences(integer[],boolean) to authenticated;

drop policy notifications_self on public.user_notifications;
create policy notifications_self on public.user_notifications for select to authenticated using (
  user_id=(select auth.uid()) and is_active and (
    case when finance_card_id is null then public.can_access_reminder(reminder_id)
    else household_id=(select public.current_household_id()) and (select public.has_module_access('accounts','view')) end
  )
);

create or replace function public.mark_notifications_read(p_id uuid default null)
returns void language sql security definer set search_path = '' as $$
  update public.user_notifications n set read_at=now()
  where n.user_id=auth.uid() and n.is_active and (p_id is null or n.id=p_id) and n.read_at is null
    and (case when n.finance_card_id is null then public.can_access_reminder(n.reminder_id)
      else n.household_id=public.current_household_id() and public.has_module_access('accounts','view') end)
$$;

create function public.notification_delivery_eligible(p_notice uuid,p_subscription uuid,p_now timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_notifications n
    join public.push_subscriptions s on s.id=p_subscription and s.user_id=n.user_id and s.is_active
    join public.reminder_preferences f on f.user_id=n.user_id and f.push_enabled
    left join public.reminders r on r.id=n.reminder_id
    join public.households h on h.id=n.household_id
    where n.id=p_notice and n.is_active and case when n.finance_card_id is not null then exists (
      select 1 from public.card_notice_conditions(p_now,n.user_id,n.finance_card_id) c
      where c.closes_on=n.finance_closes_on and c.condition_key=n.condition_key
    ) else r.status='active' and r.schedule_revision=n.schedule_revision and (r.owner_id=n.user_id or f.shared_enabled)
      and public.reminder_recipient_can_access(r.id,n.user_id)
      and n.condition_key=(public.reminder_notification_condition(r.id,(p_now at time zone h.timezone)::date)->>'key')
    end
  )
$$;
revoke all on function public.notification_delivery_eligible(uuid,uuid,timestamptz) from public;

create or replace function public.claim_notification_deliveries(p_limit int,p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  update public.notification_deliveries d set status='cancelled',lease_token=null,lease_until=null
  where d.status in ('pending','retry','sending')
    and not public.notification_delivery_eligible(d.notification_id,d.subscription_id,p_now);
  with picked as (
    select id from public.notification_deliveries
    where attempts<5 and next_attempt_at<=p_now and (status in ('pending','retry') or status='sending' and lease_until<p_now)
    order by next_attempt_at,id for update skip locked limit least(greatest(p_limit,1),50)
  ), claimed as (
    update public.notification_deliveries d
    set status='sending',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=p_now+interval '5 minutes'
    from picked where d.id=picked.id returning d.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'lease_token',c.lease_token,'notification_id',n.id,
    'reminder_id',n.reminder_id,'finance_card_id',n.finance_card_id,'message',n.message,'subscription_id',s.id,
    'endpoint',s.endpoint,'keys',s.keys,'attempts',c.attempts)),'[]') into result
  from claimed c join public.user_notifications n on n.id=c.notification_id join public.push_subscriptions s on s.id=c.subscription_id;
  return result;
end
$$;

create or replace function public.validate_notification_delivery(p_id uuid,p_lease_token uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.notification_deliveries d
    where d.id=p_id and d.lease_token=p_lease_token and d.status='sending' and d.lease_until>now()
      and public.notification_delivery_eligible(d.notification_id,d.subscription_id,now()))
$$;

create or replace function public.set_reminder_preferences(p_shared boolean,p_push boolean)returns void language plpgsql security definer set search_path='' as $$begin
 if not (public.has_module_access('reminders','view') or public.has_module_access('accounts','view')) then raise exception 'Sin permiso';end if;
 insert into public.reminder_preferences(user_id,household_id,shared_enabled,push_enabled)values(auth.uid(),public.current_household_id(),p_shared,p_push)on conflict(user_id)do update set shared_enabled=excluded.shared_enabled,push_enabled=excluded.push_enabled;
 if not p_shared then update public.user_notifications n set is_active=false from public.reminders r where n.reminder_id=r.id and n.user_id=auth.uid()and r.owner_id<>auth.uid();end if;
 update public.notification_deliveries d set status='cancelled',lease_token=null,lease_until=null from public.user_notifications n where d.notification_id=n.id and n.user_id=auth.uid()and d.status in('pending','retry','sending')and(not p_push or not n.is_active);
end$$;

create or replace function public.register_push_subscription(p_endpoint text,p_keys jsonb,p_device_hash text,p_name text)returns uuid language plpgsql security definer set search_path='' as $$
declare existing public.push_subscriptions;sid uuid;begin
 if not (public.has_module_access('reminders','view') or public.has_module_access('accounts','view')) then raise exception 'Sin permiso para activar avisos';end if;
 if length(p_endpoint)>4096 or p_endpoint!~'^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)(:443)?/'or p_device_hash!~'^[a-f0-9]{64}$'or coalesce(p_keys->>'p256dh','')!~'^[A-Za-z0-9_-]{87}$'or coalesce(p_keys->>'auth','')!~'^[A-Za-z0-9_-]{22}$'then raise exception 'Suscripción inválida';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_endpoint,0));
 select * into existing from public.push_subscriptions where endpoint=p_endpoint for update;
 if found and existing.user_id<>auth.uid()then raise exception 'Este navegador tiene una suscripción de otra cuenta. Restablece la suscripción en este dispositivo.';end if;
 if exists(select 1 from public.push_subscriptions where device_token_hash=p_device_hash and user_id<>auth.uid())then raise exception 'El dispositivo pertenece a otra cuenta; restablece su suscripción';end if;
 update public.push_subscriptions set is_active=false,device_token_hash=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','')where user_id=auth.uid()and device_token_hash=p_device_hash and endpoint<>p_endpoint;
 insert into public.push_subscriptions(household_id,user_id,endpoint,keys,device_token_hash,device_name)values(public.current_household_id(),auth.uid(),p_endpoint,p_keys,p_device_hash,left(p_name,80))on conflict(endpoint)do update set keys=excluded.keys,device_token_hash=excluded.device_token_hash,is_active=true,updated_at=now()returning id into sid;
 insert into public.reminder_preferences(user_id,household_id,push_enabled)values(auth.uid(),public.current_household_id(),true)on conflict(user_id)do update set push_enabled=true;
 return sid;
end$$;

create or replace function public.claim_test_push(p_device_hash text)returns jsonb language plpgsql security definer set search_path='' as $$
declare sub public.push_subscriptions;begin
 if not (public.has_module_access('reminders','view') or public.has_module_access('accounts','view')) then raise exception 'Sin permiso';end if;
 select * into sub from public.push_subscriptions where user_id=auth.uid()and device_token_hash=p_device_hash and is_active;
 if not found then raise exception 'Activa este dispositivo primero';end if;
 update public.reminder_preferences set last_test_at=now()where user_id=auth.uid()and(last_test_at is null or last_test_at<now()-interval '1 minute');
 if not found then raise exception 'Espera un minuto antes de enviar otra prueba';end if;
 return jsonb_build_object('endpoint',sub.endpoint,'keys',sub.keys);
end$$;
