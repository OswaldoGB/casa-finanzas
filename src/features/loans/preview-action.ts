"use server";

import { z } from "zod";
import { requireModule } from "@/features/permissions/queries";

export async function loadLoanPreview(id: string) {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return null;
  const { supabase, profile } = await requireModule("loans");
  const { data, error } = await supabase
    .from("loans")
    .select("debtor,direction,amount,recovered_amount,status,date,expected_payment_date,notes,already_recorded,source:accounts!loans_source_account_id_household_id_fkey(name)")
    .eq("household_id", profile.household_id)
    .eq("id", parsed.data)
    .maybeSingle();
  if (error) throw new Error("No se pudo cargar el préstamo.");
  return data;
}
