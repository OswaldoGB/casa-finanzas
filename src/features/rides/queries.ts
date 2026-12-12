import "server-only";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import { todayInTimeZone } from "@/features/recurring/processing";

export async function getRides() {
  const { supabase, profile, permissions } = await requireModule("loans");
  const h = profile.household_id;
  const [people, rides, payments, accounts, categories, household] = await Promise.all([
    supabase.from("ride_people").select("id,name,rate,is_archived").eq("household_id", h).order("is_archived").order("name"),
    supabase.from("rides").select("id,person_id,date,amount").eq("household_id", h).order("date"),
    supabase.from("ride_payments").select("id,person_id,date,amount,transaction_id").eq("household_id", h).order("date"),
    supabase
      .from("accounts")
      .select("id,name,type")
      .eq("household_id", h)
      .eq("is_archived", false)
      .neq("type", "credit_card")
      .order("sort_rank")
      .order("name"),
    supabase
      .from("categories")
      .select("id,name")
      .eq("household_id", h)
      .eq("type", "income")
      .eq("is_archived", false)
      .order("name"),
    supabase.from("households").select("timezone").eq("id", h).single(),
  ]);
  if (people.error || rides.error || payments.error || accounts.error || categories.error || household.error)
    throw new Error("No se pudieron cargar los raites.");
  const canEdit = canAccess(profile.role, permissions, "loans", "edit");
  return {
    people: people.data.map((p) => ({ ...p, rate: Number(p.rate) })),
    rides: rides.data.map((r) => ({ ...r, amount: Number(r.amount) })),
    payments: payments.data.map((p) => ({ ...p, amount: Number(p.amount) })),
    accounts: accounts.data,
    categories: categories.data,
    today: todayInTimeZone(new Date(), household.data.timezone),
    canEdit,
    canPay: canEdit && canAccess(profile.role, permissions, "transactions", "edit"),
  };
}
export type RidesData = Awaited<ReturnType<typeof getRides>>;
