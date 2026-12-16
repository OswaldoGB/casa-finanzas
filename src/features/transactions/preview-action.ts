"use server";

import { requireModule } from "@/features/permissions/queries";
import { transactionIdSchema } from "./schemas";

export async function loadTransactionPreview(id: string) {
  const parsed = transactionIdSchema.safeParse(id);
  if (!parsed.success) return null;
  const { supabase, profile } = await requireModule("transactions");
  const { data, error } = await supabase.from("transactions")
    .select(`
      description, type, status, date, amount, notes, purchase_place,
      source:accounts!transactions_account_id_household_id_fkey(name),
      destination:accounts!transactions_destination_account_id_household_id_fkey(name),
      category:categories!transactions_category_id_household_id_fkey(name),
      method:payment_methods!transactions_payment_method_id_household_id_fkey(name),
      author:profiles!transactions_created_by_household_id_fkey(full_name),
      loan:loans!transactions_loan_id_household_id_fkey(debtor,date)
    `)
    .eq("household_id", profile.household_id)
    .eq("id", parsed.data)
    .maybeSingle();
  if (error) throw new Error("No se pudo cargar el movimiento.");
  return data;
}
