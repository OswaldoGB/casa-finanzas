create or replace function public.next_occurrence_date(p_current date,p_anchor date,p_frequency public.recurring_frequency,p_interval integer)
returns date language plpgsql immutable set search_path = '' as $$
declare target date;
declare occurrence_index integer;
declare anchor_day integer := extract(day from p_anchor)::integer;
begin
  if p_frequency = 'early_payday' then
    target := date_trunc('month', p_current)::date;
    occurrence_index := p_interval + case
      when extract(day from p_current) < 14 then -1
      when p_current < (target + interval '1 month')::date - 2 then 0
      else 1 end;
    target := (target + make_interval(months => occurrence_index / 2))::date;
    if occurrence_index % 2 = 0 then return target + 13; end if;
    return (target + interval '1 month')::date - 2;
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
