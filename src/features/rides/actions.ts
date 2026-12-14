"use server";
import { confirmSaved } from "@/lib/save-confirmation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireModule } from "@/features/permissions/queries";
import type { FormState } from "@/features/auth/schemas";

function refresh() {
  for (const path of ["/rides", "/transactions", "/accounts", "/dashboard", "/reports"]) revalidatePath(path);
}
const id = z.string().uuid();
const money = z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, "Escribe un monto válido").transform(Number).refine((n) => n > 0, "El monto debe ser mayor que cero");

export async function saveRidePerson(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireModule("loans", "edit");
  const parsed = z
    .object({
      id: z.union([z.literal(""), id]).optional().transform((v) => v || null),
      name: z.string().trim().min(1, "Escribe el nombre").max(100),
      rate: money,
      archived: z.literal("on").optional(),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const { error } = await supabase.rpc("ride_person_save", {
    p_id: v.id,
    p_name: v.name,
    p_rate: v.rate,
    p_archived: v.archived === "on",
  });
  if (error) return { error: error.message.includes("ride_people_household_name") ? "Ya existe una persona con ese nombre." : error.message };
  refresh();
  return { ok: v.id ? "Persona actualizada." : "Persona agregada." };
}

/** Marca o desmarca el raite de un día. Devuelve el estado nuevo. */
export async function toggleRide(personId: string, date: string): Promise<{ marked?: boolean; error?: string }> {
  const { supabase } = await requireModule("loans", "edit");
  if (!id.safeParse(personId).success || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Día inválido." };
  const { data, error } = await supabase.rpc("ride_toggle", { p_person_id: personId, p_date: date });
  if (error) return { error: error.message };
  revalidatePath("/rides");
  return { marked: Boolean(data) };
}

export async function payRides(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireModule("loans", "edit");
  await requireModule("transactions", "edit");
  const parsed = z
    .object({
      person_id: id,
      amount: money,
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
      account_id: z.string().uuid("Elige la cuenta donde te pagaron"),
      category_id: z.string().uuid("Elige una categoría de ingreso"),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const { error } = await supabase.rpc("ride_pay", {
    p_person_id: v.person_id,
    p_amount: v.amount,
    p_date: v.date,
    p_account_id: v.account_id,
    p_category_id: v.category_id,
  });
  if (error) return { error: error.message };
  refresh();
  return { ok: "Pago registrado como ingreso en tu cuenta." };
}

export async function deleteRidePayment(form: FormData) {
  const { supabase } = await requireModule("loans", "edit");
  const parsed = id.safeParse(form.get("payment_id"));
  if (!parsed.success) return;
  const { error } = await supabase.rpc("ride_payment_delete", { p_payment_id: parsed.data });
  if (error) throw new Error(error.message);
  refresh();
  await confirmSaved("Pago eliminado.");
}
