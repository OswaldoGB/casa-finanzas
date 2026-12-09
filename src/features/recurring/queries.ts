import "server-only";
import { requireAdmin } from "@/features/permissions/queries";

export async function getRecurringSettings() {
  const { supabase, profile } = await requireAdmin();
  const [rules, accounts, categories, methods, overrides] = await Promise.all([
    supabase
      .from("recurring_rules")
      .select("*")
      .eq("household_id", profile.household_id)
      .order("next_run_date"),
    supabase
      .from("accounts")
      .select("id,name,type,is_archived")
      .eq("household_id", profile.household_id)
      .order("sort_rank")
      .order("name"),
    supabase
      .from("categories")
      .select("id,name,type,is_archived")
      .eq("household_id", profile.household_id)
      .order("name"),
    supabase
      .from("payment_methods")
      .select("id,name,type,account_id,is_archived")
      .eq("household_id", profile.household_id)
      .order("name"),
    supabase.from("recurring_occurrence_overrides").select("*").eq("household_id", profile.household_id),
  ]);
  if (rules.error || accounts.error || categories.error || methods.error || overrides.error)
    throw new Error("No se pudieron cargar los recurrentes.");
  return {
    rules: (rules.data ?? []).map((rule) => ({
      ...rule,
      override: overrides.data?.find((row) => row.rule_id === rule.id && row.scheduled_on === rule.next_run_date),
    })),
    accounts: accounts.data ?? [],
    categories: categories.data ?? [],
    methods: methods.data ?? [],
  };
}
