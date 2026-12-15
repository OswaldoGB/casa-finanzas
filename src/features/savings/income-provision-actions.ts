"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import type { FormState } from "@/features/auth/schemas";
import { formatUSD } from "@/lib/format";

const uuid = z.string().uuid();
const ruleSchema = z.object({
  goal: uuid,
  income: z.union([uuid, z.literal(""), z.literal("calendar")]),
  starts: z.string().date(),
  calculation: z.enum(["fixed", "percent", "target"]),
  value: z.coerce.number().positive().multipleOf(0.01).max(999999999999.99),
  priority: z.coerce.number().int().min(1).max(1000),
  mode: z.enum(["confirm", "auto"]),
  frequency: z.enum(["weekly", "biweekly", "monthly", "yearly", "early_payday", "semi_monthly"]).optional(),
  uncapped: z.literal("on").optional(),
});

export async function configureIncomeProvision(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule(
    "savings",
    "edit",
  );
  if (!canAccess(profile.role, permissions, "transactions", "edit"))
    return { error: "Necesitas permiso para editar movimientos." };
  const parsed = ruleSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return { error: "Revisa la fecha, el importe y la prioridad." };
  const { goal, income, starts, calculation, value, priority, mode, frequency, uncapped } =
    parsed.data;
  if (income === "calendar" && (!frequency || calculation === "percent"))
    return { error: "Elige la frecuencia y una forma de calcular el aporte." };
  if (uncapped && calculation !== "fixed")
    return { error: "Elige monto fijo para programar aportes sin tope." };
  const { error } = await supabase.rpc("configure_income_provision_with_cap", {
    p_goal_id: goal,
    p_rule_id: income && income !== "calendar" ? income : null,
    p_starts_on: starts,
    p_calculation: calculation,
    p_value: calculation === "target" ? 1 : value,
    p_priority: priority,
    p_automatic: mode === "auto",
    p_frequency: income === "calendar" ? frequency ?? null : null,
    p_uncapped: Boolean(uncapped),
  });
  if (error) return { error: error.message };
  revalidatePath("/savings");
  revalidatePath("/provisions");
  revalidatePath("/projections");
  return {
    ok: income ? "Regla de provisión guardada." : "Programación desactivada.",
  };
}

export async function approveIncomeProvision(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("savings", "edit");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return { error: "Aporte inválido." };
  const { data, error } = await supabase.rpc("apply_income_provision", {
    p_id: id.data,
  });
  if (error) return { error: error.message };
  if (!data)
    return {
      error:
        "El importe no cabe en el saldo disponible o en lo que falta de la provisión.",
    };
  for (const path of [
    "/savings",
    "/provisions",
    "/dashboard",
    "/projections",
    "/transactions",
  ])
    revalidatePath(path);
  return { ok: `Se apartaron ${formatUSD(data)}.` };
}
