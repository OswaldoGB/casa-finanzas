"use server";

import { z } from "zod";
import { canAccess } from "@/features/permissions/modules";
import { requireModule } from "@/features/permissions/queries";
import { collectPages } from "@/features/exports/format";

const selection = z.object({
  category: z.string().uuid(),
  from: z.string().date(),
  to: z.string().date(),
}).refine(({ from, to }) => from <= to);

export async function loadCategoryExpenses(input: z.input<typeof selection>) {
  const { category, from, to } = selection.parse(input);
  const { supabase, profile, permissions } = await requireModule("reports");
  if (!canAccess(profile.role, permissions, "transactions", "view"))
    throw new Error("Sin permiso para consultar movimientos.");

  return collectPages(async (offset, size) => {
    const { data, error } = await supabase.from("transactions")
      .select(`id,date,amount,description,purchase_place,notes,
        account:accounts!transactions_account_id_household_id_fkey(name),
        method:payment_methods!transactions_payment_method_id_household_id_fkey(name)`)
      .eq("household_id", profile.household_id)
      .eq("category_id", category)
      .eq("status", "posted")
      .eq("type", "expense")
      .gte("date", from)
      .lte("date", to)
      .order("date", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + size - 1);
    if (error) throw error;
    return data;
  });
}
