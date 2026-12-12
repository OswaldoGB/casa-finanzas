-- Raites: viajes que doy a una persona con tarifa fija (p. ej. $4). Los raites
-- son solo registro (no tocan saldos); cada pago es un INGRESO real en la cuenta
-- donde me pagaron, así que sube su saldo y el patrimonio. Si se borra ese
-- ingreso en Movimientos, el pago desaparece con él. Permisos: los de Préstamos.
create table public.ride_people (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  created_by uuid not null,
  name text not null check (name = trim(name) and length(name) between 1 and 100),
  rate numeric(10,2) not null default 4 check (rate > 0),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, household_id),
  foreign key (created_by, household_id) references public.profiles(id, household_id)
);
create unique index ride_people_household_name on public.ride_people (household_id, lower(name));

create table public.rides (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  person_id uuid not null,
  date date not null,
  amount numeric(10,2) not null check (amount > 0),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (person_id, date),
  foreign key (person_id, household_id) references public.ride_people(id, household_id) on delete cascade,
  foreign key (created_by, household_id) references public.profiles(id, household_id)
);
create index rides_person_date_idx on public.rides (person_id, date);

create table public.ride_payments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  person_id uuid not null,
  transaction_id uuid not null unique,
  amount numeric(14,2) not null check (amount > 0),
  date date not null,
  created_at timestamptz not null default now(),
  foreign key (person_id, household_id) references public.ride_people(id, household_id),
  foreign key (transaction_id, household_id) references public.transactions(id, household_id) on delete cascade
);
create index ride_payments_person_idx on public.ride_payments (person_id, date);

alter table public.ride_people enable row level security;
alter table public.rides enable row level security;
alter table public.ride_payments enable row level security;
create policy ride_people_read on public.ride_people for select to authenticated
  using (household_id = (select public.current_household_id()) and (select public.has_module_access('loans','view')));
create policy rides_read on public.rides for select to authenticated
  using (household_id = (select public.current_household_id()) and (select public.has_module_access('loans','view')));
create policy ride_payments_read on public.ride_payments for select to authenticated
  using (household_id = (select public.current_household_id()) and (select public.has_module_access('loans','view')));
grant select on public.ride_people, public.rides, public.ride_payments to authenticated;

create function public.ride_person_save(p_id uuid, p_name text, p_rate numeric, p_archived boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); result uuid; begin
  if h is null or not public.has_module_access('loans','edit') then raise exception 'Sin permiso para editar raites'; end if;
  if p_name is null or length(trim(p_name)) not between 1 and 100 then raise exception 'Escribe el nombre'; end if;
  if p_rate is null or p_rate<=0 or p_rate<>round(p_rate,2) then raise exception 'La tarifa debe ser mayor que cero'; end if;
  if p_id is null then
    insert into public.ride_people(household_id,created_by,name,rate) values(h,auth.uid(),trim(p_name),p_rate) returning id into result;
  else
    update public.ride_people set name=trim(p_name),rate=p_rate,is_archived=coalesce(p_archived,false)
      where id=p_id and household_id=h returning id into result;
    if result is null then raise exception 'Persona no disponible'; end if;
  end if;
  return result;
end $$;

-- Marca o desmarca el raite de un día; guarda la tarifa vigente de la persona.
create function public.ride_toggle(p_person_id uuid, p_date date) returns boolean
language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); p public.ride_people; begin
  if h is null or not public.has_module_access('loans','edit') then raise exception 'Sin permiso para editar raites'; end if;
  select * into p from public.ride_people where id=p_person_id and household_id=h;
  if not found then raise exception 'Persona no disponible'; end if;
  if p_date is null or p_date > (select (now() at time zone timezone)::date from public.households where id=h) + 1 then
    raise exception 'Fecha inválida'; end if;
  delete from public.rides where person_id=p.id and date=p_date;
  if found then return false; end if;
  insert into public.rides(household_id,person_id,date,amount,created_by) values(h,p.id,p_date,p.rate,auth.uid());
  return true;
end $$;

create function public.ride_pay(p_person_id uuid, p_amount numeric, p_date date, p_account_id uuid, p_category_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); p public.ride_people; tx uuid; begin
  if h is null or not(public.has_module_access('loans','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para registrar pagos'; end if;
  select * into p from public.ride_people where id=p_person_id and household_id=h;
  if not found then raise exception 'Persona no disponible'; end if;
  if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then raise exception 'Monto inválido'; end if;
  if p_date is null or p_date > (select (now() at time zone timezone)::date from public.households where id=h) then
    raise exception 'La fecha del pago no puede ser futura'; end if;
  if not exists(select 1 from public.accounts where id=p_account_id and household_id=h and not is_archived and type<>'credit_card') then
    raise exception 'Elige la cuenta donde te pagaron'; end if;
  if not exists(select 1 from public.categories where id=p_category_id and household_id=h and type='income' and not is_archived) then
    raise exception 'Elige una categoría de ingreso'; end if;
  insert into public.transactions(household_id,created_by,type,amount,date,account_id,category_id,description)
    values(h,auth.uid(),'income',p_amount,p_date,p_account_id,p_category_id,'Pago de raites · '||p.name) returning id into tx;
  insert into public.ride_payments(household_id,person_id,transaction_id,amount,date) values(h,p.id,tx,p_amount,p_date);
  return tx;
end $$;

-- Quitar un pago borra su ingreso (y con él, el pago).
create function public.ride_payment_delete(p_payment_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); tx uuid; begin
  if h is null or not(public.has_module_access('loans','edit') and public.has_module_access('transactions','edit')) then
    raise exception 'Sin permiso para quitar pagos'; end if;
  select transaction_id into tx from public.ride_payments where id=p_payment_id and household_id=h;
  if tx is null then raise exception 'Pago no disponible'; end if;
  delete from public.transactions where id=tx and household_id=h;
end $$;

revoke all on function public.ride_person_save(uuid,text,numeric,boolean), public.ride_toggle(uuid,date),
  public.ride_pay(uuid,numeric,date,uuid,uuid), public.ride_payment_delete(uuid) from public, anon;
grant execute on function public.ride_person_save(uuid,text,numeric,boolean), public.ride_toggle(uuid,date),
  public.ride_pay(uuid,numeric,date,uuid,uuid), public.ride_payment_delete(uuid) to authenticated;
