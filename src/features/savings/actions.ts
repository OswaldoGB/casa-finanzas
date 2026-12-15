"use server";
import { confirmSaved } from "@/lib/save-confirmation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import type { FormState } from "@/features/auth/schemas";
import { goalSchema, goalOperationSchema, restartSchema } from "./schemas";
import { provisionRuleSchema } from "./provision-rule-schema";

function refresh() {
  for (const path of [
    "/savings",
    "/provisions",
    "/accounts",
    "/transactions",
    "/dashboard",
    "/projections",
    "/reports",
  ])
    revalidatePath(path);
}
export async function saveGoal(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule("savings", "edit");
  const fields = Object.fromEntries(form);
  const scheduled = !fields.id && fields.type === "provision" && Boolean(fields.income);
  const rule = scheduled ? provisionRuleSchema.safeParse(fields) : undefined;
  if (rule && !rule.success) return { error: "Revisa la fecha, el importe y la prioridad." };
  if (rule?.data && !canAccess(profile.role, permissions, "transactions", "edit"))
    return { error: "Necesitas permiso para editar movimientos." };
  const parsed = goalSchema.safeParse({
    ...fields,
    ...(rule?.data?.uncapped ? { target_amount: String(rule.data.value) } : {}),
  });
  if (!parsed.success)
    return {
      error: parsed.error.issues[0].message,
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  const id = form.get("id");
  if (id && !z.string().uuid().safeParse(id).success)
    return { error: "Meta inválida." };
  if (rule?.data) {
    const { income, starts, calculation, value, priority, mode, frequency, uncapped } = rule.data;
    if (income === "calendar" && (!frequency || calculation === "percent"))
      return { error: "Elige la frecuencia y una forma de calcular el aporte." };
    const { data, error } = await supabase.rpc("create_scheduled_provision", {
      p_fund: parsed.data,
      p_rule_id: income === "calendar" ? null : income,
      p_starts_on: starts,
      p_calculation: calculation,
      p_value: calculation === "target" ? 1 : value,
      p_priority: priority,
      p_automatic: mode === "auto",
      p_frequency: income === "calendar" ? frequency ?? null : null,
      p_uncapped: Boolean(uncapped),
    });
    if (error) return { error: error.message };
    if (!data) return { error: "No se pudo confirmar la creación de la provisión." };
    refresh();
    return { ok: "Provisión creada con su programación." };
  }
  const result =
    typeof id === "string" && id
      ? await supabase
          .from("savings_goals")
          .update(parsed.data)
          .eq("id", id)
          .eq("household_id", profile.household_id)
          .select("id")
          .maybeSingle()
      : await supabase
          .from("savings_goals")
          .insert({
            ...parsed.data,
            household_id: profile.household_id,
            created_by: profile.id,
          })
          .select("id")
          .single();
  if (result.error || !result.data)
    return { error: result.error?.message ?? "No se pudo guardar la meta." };
  refresh();
  return { ok: parsed.data.type === "provision" ? "Provisión guardada." : "Meta guardada." };
}

export async function getProvisionHistory(goalId: string, from: number) {
  const { supabase, profile, permissions } = await requireModule("savings");
  if (!canAccess(profile.role, permissions, "transactions", "view")) return null;
  const id = z.string().uuid().parse(goalId);
  const offset = z.number().int().min(0).max(100000).parse(from);
  const { data: goal, error: lookupError } = await supabase.from("savings_goals")
    .select("id").eq("id", id).eq("household_id", profile.household_id).eq("type", "provision").maybeSingle();
  if (lookupError || !goal) throw new Error("Provisión no disponible.");
  const { data, error } = await supabase.from("transactions")
    .select("id,date,type,amount,description")
    .eq("household_id", profile.household_id).eq("savings_goal_id", id).eq("status", "posted")
    .in("type", ["goal_contribution", "goal_withdrawal"])
    .order("date", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 20);
  if (error) throw new Error("No se pudo cargar el historial.");
  const rows = data.slice(0, 20);
  const { data: expenses, error: expenseError } = rows.length
    ? await supabase.from("savings_goal_expenses").select("id,withdrawal_transaction_id,expense_transaction_id")
        .eq("household_id", profile.household_id).eq("goal_id", id)
        .in("withdrawal_transaction_id", rows.map((row) => row.id))
    : { data: [], error: null };
  if (expenseError) throw new Error("No se pudieron cargar los gastos vinculados.");
  const links = new Map(expenses.map((expense) => [expense.withdrawal_transaction_id, expense]));
  return { rows: rows.map((row) => ({ ...row, expense: links.get(row.id) })), next: data.length > 20 ? offset + 20 : null };
}
export async function restartProvision(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("savings", "edit");
  const parsed = restartSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const result = await supabase.rpc("provision_restart", {
    p_goal_id: parsed.data.id,
    p_transaction_id: parsed.data.transaction_id,
  });
  if (result.error) return { error: result.error.message };
  refresh();
  return { ok: "Compra ligada. La reserva vuelve a empezar desde $0." };
}
export async function operateGoal(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule(
    "savings",
    "edit",
  );
  if (!canAccess(profile.role, permissions, "transactions", "edit"))
    return { error: "Necesitas permiso para editar movimientos." };
  const parsed = goalOperationSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const result = await supabase.rpc("savings_goal_operation", {
    p_goal_id: v.id,
    p_type: v.type,
    p_amount: v.amount,
    p_date: v.date,
    p_counterparty_account_id: v.counterparty_account_id || undefined,
  });
  if (result.error) return { error: result.error.message };
  refresh();
  return {
    ok:
      v.type === "goal_contribution"
        ? "Aporte registrado."
        : "Retiro registrado.",
  };
}
export async function deleteGoal(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile } = await requireModule("savings", "edit");
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Meta inválida." };
  const result = await supabase
    .from("savings_goals")
    .delete()
    .eq("id", id.data)
    .eq("household_id", profile.household_id)
    .select("id")
    .maybeSingle();
  if (result.error || !result.data)
    return {
      error: "No se pudo eliminar. Las metas con movimientos se conservan.",
    };
  refresh();
  return { ok: "Meta eliminada." };
}
export type ExpenseOption = { id: string; description: string; amount: number; date: string };
/** Busca en todo el histórico de gastos (descripción o monto exacto) para "Ya lo compré". */
export async function searchExpenses(q: string): Promise<ExpenseOption[]> {
  const { supabase, profile, permissions } = await requireModule("savings", "edit");
  if (!canAccess(profile.role, permissions, "transactions", "view")) return [];
  // Solo letras, números, espacios y . - para no romper el filtro de PostgREST.
  const term = String(q ?? "").replace(/[^\p{L}\p{N} .-]/gu, "").trim().slice(0, 80);
  let query = supabase
    .from("transactions")
    .select("id,description,amount,date")
    .eq("household_id", profile.household_id)
    .eq("type", "expense")
    .eq("status", "posted")
    .order("date", { ascending: false })
    .limit(50);
  if (term) {
    const amount = /^\d+(\.\d{1,2})?$/.test(term) ? Number(term) : null;
    query = query.or(
      amount !== null ? `description.ilike.%${term}%,amount.eq.${amount}` : `description.ilike.%${term}%`,
    );
  }
  const { data, error } = await query;
  if (error) throw new Error("No se pudo buscar en tus gastos.");
  return data ?? [];
}

// Gastos cargados a una meta: retiro sin mover cuentas + constancia del gasto.
export async function redeemGoalExpense(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("savings", "edit");
  const goal = z.string().uuid().safeParse(form.get("id"));
  const tx = z.string().uuid("Elige el gasto").safeParse(form.get("transaction_id"));
  if (!goal.success || !tx.success) return { error: "Elige el gasto que quieres cargar." };
  const raw = String(form.get("amount") ?? "").trim();
  if (raw && !/^\d{1,12}(\.\d{1,2})?$/.test(raw)) return { error: "Escribe un monto válido." };
  const { error } = await supabase.rpc("redeem_goal_expense", {
    p_goal_id: goal.data,
    p_transaction_id: tx.data,
    ...(raw ? { p_amount: Number(raw) } : {}),
  });
  if (error) return { error: error.message };
  refresh();
  return { ok: "Gasto cargado a la meta. Tu avance se mantiene y tu disponible se recuperó." };
}
export async function unredeemGoalExpense(form: FormData) {
  const { supabase } = await requireModule("savings", "edit");
  const id = z.string().uuid().safeParse(form.get("link_id"));
  if (!id.success) return;
  const { error } = await supabase.rpc("unredeem_goal_expense", { p_id: id.data });
  if (error) throw new Error(error.message);
  refresh();
  await confirmSaved("Vínculo retirado.");
}
