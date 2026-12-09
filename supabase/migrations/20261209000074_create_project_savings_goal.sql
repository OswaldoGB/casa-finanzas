create function public.create_project_savings_goal(
  p_project_id uuid,p_name text,p_amount numeric,p_target_date date,p_account_id uuid
) returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=public.current_household_id(); existing uuid; result uuid;
begin
  if h is null or not (public.has_module_access('projects','edit') and public.has_module_access('savings','edit')) then
    raise exception 'Sin permiso para crear la meta del proyecto';
  end if;
  perform 1 from public.projects where id=p_project_id and household_id=h for update;
  if not found then raise exception 'Proyecto no disponible'; end if;
  select goal_id into existing from public.project_savings_goals where project_id=p_project_id and household_id=h;
  if found then return existing; end if;
  if p_name is null or length(trim(p_name)) not between 1 and 100
    or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then
    raise exception 'Revisa el nombre y el importe de la meta';
  end if;
  if p_account_id is not null and not exists (
    select 1 from public.accounts where id=p_account_id and household_id=h and not is_archived and type<>'credit_card'
  ) then raise exception 'Cuenta de ahorro no disponible'; end if;
  insert into public.savings_goals(household_id,created_by,name,type,target_amount,target_date,account_id)
    values(h,auth.uid(),trim(p_name),'goal',p_amount,p_target_date,p_account_id) returning id into result;
  insert into public.project_savings_goals(project_id,goal_id,household_id) values(p_project_id,result,h);
  return result;
end $$;
revoke all on function public.create_project_savings_goal(uuid,text,numeric,date,uuid) from public,anon;
grant execute on function public.create_project_savings_goal(uuid,text,numeric,date,uuid) to authenticated;
