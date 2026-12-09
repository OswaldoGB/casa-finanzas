create function public.correct_installment_first_cut(p_plan_id uuid,p_close date)
returns void language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); p public.card_installment_plans; a public.accounts; s record;
begin
  if h is null or not public.has_module_access('accounts','edit') then raise exception 'Sin permiso para corregir cuotas'; end if;
  select * into p from public.card_installment_plans where id=p_plan_id and household_id=h;
  if not found then raise exception 'Plan no disponible'; end if;
  select * into a from public.accounts where id=p.card_id and household_id=h for update;
  perform 1 from public.card_statements where card_id=a.id and household_id=h order by closes_on,id for update;
  select * into p from public.card_installment_plans where id=p_plan_id and household_id=h for update;
  if not found then raise exception 'Plan no disponible'; end if;
  if p_close is null or not isfinite(p_close) or p_close<p.purchase_date or p_close<>least(
    date_trunc('month',p_close::timestamp)::date+a.statement_closing_day-1,
    (date_trunc('month',p_close::timestamp)+interval '1 month - 1 day')::date
  ) then raise exception 'Elige una fecha de corte válida para esta tarjeta'; end if;
  if p_close=p.first_close then return; end if;
  delete from public.card_statement_installments where plan_id=p.id and household_id=h;
  update public.card_installment_plans set first_close=p_close where id=p.id;
  for s in select id from public.card_statements where card_id=a.id and household_id=h order by closes_on,id loop
    perform public.card_statement_settlement_snapshot(s.id);
  end loop;
end $$;
revoke all on function public.correct_installment_first_cut(uuid,date) from public,anon;
grant execute on function public.correct_installment_first_cut(uuid,date) to authenticated;
