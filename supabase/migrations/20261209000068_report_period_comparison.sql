create function public.report_period_comparison(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare h uuid := public.current_household_id();
begin
  if h is null or not public.has_module_access('reports','view') then
    raise exception 'Sin permiso para consultar reportes' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Rango de fechas inválido';
  end if;
  return (
    with groups as (
      select t.type, t.category_id, sum(t.amount) amount
      from public.transactions t
      where t.household_id = h and t.status = 'posted'
        and t.type in ('income','expense') and t.date between p_from and p_to
      group by t.type,t.category_id
    )
    select jsonb_build_object(
      'income', coalesce(sum(g.amount) filter (where g.type = 'income'),0),
      'expense', coalesce(sum(g.amount) filter (where g.type = 'expense'),0),
      'categories', coalesce(jsonb_agg(jsonb_build_object(
        'id',c.id,'name',c.name,'color',c.color,'icon',c.icon,'amount',g.amount
      )) filter (where g.type = 'expense' and c.id is not null),'[]'::jsonb)
    )
    from groups g left join public.categories c on c.id = g.category_id and c.household_id = h
  );
end $$;

revoke all on function public.report_period_comparison(date,date) from public, anon;
grant execute on function public.report_period_comparison(date,date) to authenticated;
