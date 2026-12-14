import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayInTimeZone } from "./processing";

// The caller must have already checked that the session belongs to this household.
export async function processRecurringForHousehold(
  householdId: string,
  now = new Date(),
) {
  const admin = createAdminClient();
  const { data: household, error: householdError } = await admin
    .from("households")
    .select("timezone")
    .eq("id", householdId)
    .single();
  if (householdError) throw householdError;
  const today = todayInTimeZone(now, household.timezone);
  const recurring = await admin.rpc("process_household_recurring", {
    p_household: householdId,
    p_today: today,
  });
  if (recurring.error) throw recurring.error;
  const provisions = await admin.rpc("prepare_income_provisions", {
    p_household: householdId,
    p_today: today,
  });
  if (provisions.error) throw provisions.error;
  const payments = await admin.rpc("process_automatic_staged_payments", {
    p_household: householdId,
    p_today: today,
  });
  if (payments.error) throw payments.error;
  return (recurring.data ?? 0) + (payments.data ?? 0);
}

export async function processAllDueRecurring(now = new Date()) {
  const admin = createAdminClient();
  let created = 0;
  for (let offset = 0; ; offset += 1000) {
    const { data: households, error } = await admin
      .from("households")
      .select("id")
      .order("id")
      .range(offset, offset + 999);
    if (error) throw error;
    for (const household of households)
      created += await processRecurringForHousehold(household.id, now);
    if (households.length < 1000) break;
  }
  return created;
}
