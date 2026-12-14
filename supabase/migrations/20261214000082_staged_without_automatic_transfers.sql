-- Preserve posted transfers and switch only unprocessed schedules to a virtual debit.
create or replace function public.process_automatic_staged_payments(p_household uuid, p_today date)
returns integer language sql security definer set search_path = '' as $$
  select 0;
$$;

update public.staged_purchase_plans
set fixed = true, automatic_by = null, automatic_to = null, automatic_error = null
where automatic_by is not null and automatic_transfer_id is null;

-- Old open tabs can still save their schedules without re-enabling transfers.
create or replace function public.save_staged_purchase_schedule_automatic(
  p_track_id uuid, p_account_id uuid, p_installments jsonb, p_destination uuid
) returns void language sql security definer set search_path = '' as $$
  select public.save_staged_purchase_schedule_with_mode(
    p_track_id, p_account_id, p_installments, case when p_destination is not null then true else null end
  );
$$;
