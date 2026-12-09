alter table public.transactions add column recurring_on date;
create unique index transactions_recurring_slot_idx on public.transactions(recurring_rule_id, (coalesce(recurring_on, date)))
  where recurring_rule_id is not null;
drop index public.transactions_recurring_once_idx;

create function public.keep_recurring_slot() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.recurring_rule_id, new.recurring_on)
      is distinct from (old.recurring_rule_id, old.recurring_on) then
    raise exception 'La ocurrencia programada no se puede cambiar';
  end if;
  if new.recurring_rule_id is not null then
    if tg_op = 'UPDATE' then
      new.recurring_on := coalesce(old.recurring_on, old.date);
    else
      new.recurring_on := coalesce(new.recurring_on, new.date);
    end if;
  elsif new.recurring_on is not null then
    raise exception 'La ocurrencia necesita un recurrente';
  end if;
  return new;
end $$;
create trigger transactions_recurring_slot_guard before insert or update on public.transactions
  for each row execute function public.keep_recurring_slot();
