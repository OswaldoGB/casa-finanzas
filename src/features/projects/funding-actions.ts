"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/features/auth/schemas";
import { canAccess } from "@/features/permissions/modules";
import { requireModule } from "@/features/permissions/queries";

function refresh(project: string) {
  for (const path of [
    `/trips/${project}`,
    `/projects/${project}`,
    "/projects",
    "/trips",
    "/savings",
    "/transactions",
  ])
    revalidatePath(path);
}

export async function linkProjectGoal(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule(
    "projects",
    "edit",
  );
  if (!canAccess(profile.role, permissions, "savings", "edit"))
    return { error: "Necesitas permiso para editar metas." };
  const input = z
    .object({
      project: z.string().uuid(),
      goal: z.union([z.string().uuid(), z.literal("")]),
    })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Revisa el proyecto y la meta." };
  const { project, goal } = input.data;
  const link = { project_id: project, goal_id: goal, household_id: profile.household_id };
  const result = goal
    ? form.get("from_savings") === "1"
      ? await supabase.from("project_savings_goals").insert(link)
      : await supabase.from("project_savings_goals").upsert(link, { onConflict: "project_id" })
    : await supabase
        .from("project_savings_goals")
        .delete()
        .eq("project_id", project)
        .eq("household_id", profile.household_id);
  if (result.error)
    return {
      error:
        result.error.code === "23505"
          ? "El proyecto o la meta ya tienen un vínculo."
          : "No se pudo guardar el vínculo.",
    };
  refresh(project);
  return { ok: goal ? "Meta vinculada." : "Meta desvinculada." };
}

export async function assignGoalExpenses(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule(
    "projects",
    "edit",
  );
  if (
    !canAccess(profile.role, permissions, "transactions", "edit") ||
    !canAccess(profile.role, permissions, "savings", "view")
  )
    return {
      error: "Necesitas acceso a Ahorros y permiso para editar movimientos.",
    };
  const project = z.string().uuid().safeParse(form.get("project"));
  const expenses = z
    .array(z.string().uuid())
    .min(1)
    .max(100)
    .safeParse(form.getAll("expense"));
  if (!project.success || !expenses.success)
    return { error: "Selecciona entre 1 y 100 gastos." };
  const result = await supabase.rpc("assign_goal_expenses_to_project", {
    p_project_id: project.data,
    p_expense_ids: expenses.data,
  });
  if (result.error) return { error: result.error.message };
  refresh(project.data);
  return { ok: "Gastos vinculados." };
}

export async function createProjectGoal(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule("projects", "edit");
  if (!canAccess(profile.role, permissions, "savings", "edit"))
    return { error: "Necesitas permiso para editar metas." };
  const parsed = z.object({
    project: z.string().uuid(),
    name: z.string().trim().min(1).max(100),
    amount: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/).transform(Number).refine((value) => value > 0),
    date: z.union([z.string().date(), z.literal("")]),
    account: z.union([z.string().uuid(), z.literal("")]),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Revisa el nombre, el objetivo y la cuenta." };
  const { project, name, amount, date, account } = parsed.data;
  const { error } = await supabase.rpc("create_project_savings_goal", {
    p_project_id: project, p_name: name, p_amount: amount, p_target_date: date || null, p_account_id: account || null,
  });
  if (error) return { error: error.code === "23505" ? "El proyecto ya tiene una meta. Actualiza la página." : error.message };
  refresh(project);
  return { ok: "Meta creada y vinculada." };
}
