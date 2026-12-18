"use server";

import { confirmSaved } from "@/lib/save-confirmation";

import { z } from "zod";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { processRecurringForHousehold } from "@/features/recurring/process-due";
import { redirect } from "next/navigation";
import { canAccess } from "@/features/permissions/modules";
import { requireModule } from "@/features/permissions/queries";
import type { FormState } from "@/features/auth/schemas";
import { transactionIdSchema, transactionSchema } from "./schemas";
import { purchaseItemsSchema, purchaseTotalCents } from "./purchase-items";
import { bulkSelectionSchema, canRecategorize } from "./bulk";

export async function loadTransferBalances() {
  const { supabase } = await requireModule("transactions");
  const { data, error } = await supabase.rpc("account_balances");
  if (error) throw new Error("No se pudieron consultar los saldos.");
  return Object.fromEntries(data.map(({ account_id, balance }) => [account_id, Number(balance)]));
}

export async function saveTransaction(
  _: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule("transactions", "edit");
  const parsed = transactionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  const id = formData.get("id");
  if (
    id &&
    (typeof id !== "string" || !transactionIdSchema.safeParse(id).success)
  )
    return { error: "Movimiento inválido." };
  const place = formData.get("purchase_place");
  const rawItems = formData.get("purchase_items");
  let items: unknown;
  try {
    items = rawItems === null ? [] : JSON.parse(String(rawItems));
  } catch {
    return { error: "La lista de ítems no es válida." };
  }
  const validatedItems = purchaseItemsSchema.safeParse(items);
  if (!validatedItems.success)
    return { error: "Revisa el nombre, la cantidad y el precio de cada ítem." };
  if (
    place !== null &&
    (typeof place !== "string" || place.trim().length > 120)
  )
    return { error: "El lugar de compra admite hasta 120 caracteres." };
  if (
    validatedItems.data.reduce(
      (sum, item) => sum + purchaseTotalCents(item),
      0,
    ) > Math.round(parsed.data.amount * 100)
  )
    return { error: "El total de los ítems supera el monto del movimiento." };
  const values = {
    ...parsed.data,
    ...(place !== null || parsed.data.type !== "expense"
      ? {
          purchase_place:
            parsed.data.type === "expense"
              ? String(place).trim() || null
              : null,
        }
      : {}),
    ...(rawItems !== null || parsed.data.type !== "expense"
      ? {
          purchase_items:
            parsed.data.type === "expense" ? validatedItems.data : [],
        }
      : {}),
  };
  const existing = id
    ? await supabase
        .from("transactions")
        .select(
          "status,type,account_id,destination_account_id,category_id,payment_method_id,project_id,card_payment_id",
        )
        .eq("id", id)
        .eq("household_id", profile.household_id)
        .maybeSingle()
    : null;
  if (id && (existing?.error || !existing?.data))
    return { error: "Movimiento no encontrado." };
  if (existing?.data?.card_payment_id)
    return {
      error: "Corrige el pago completo desde el historial de la tarjeta.",
    };
  if (existing?.data?.status === "pending")
    return { error: "Confirma el movimiento pendiente antes de editarlo." };
  if (
    existing?.data &&
    !["income", "expense", "transfer"].includes(existing.data.type)
  )
    return { error: "Este tipo de movimiento no se edita aquí." };
  const accountIds = [values.account_id, values.destination_account_id].filter(
    (value): value is string => Boolean(value),
  );
  const [accounts, category, method, project] = await Promise.all([
    supabase
      .from("accounts")
      .select("id,is_archived,type")
      .eq("household_id", profile.household_id)
      .in("id", accountIds),
    values.category_id
      ? supabase
          .from("categories")
          .select("id,is_archived,type")
          .eq("household_id", profile.household_id)
          .eq("id", values.category_id)
          .maybeSingle()
      : Promise.resolve(null),
    values.payment_method_id
      ? supabase
          .from("payment_methods")
          .select("id,is_archived")
          .eq("household_id", profile.household_id)
          .eq("id", values.payment_method_id)
          .maybeSingle()
      : Promise.resolve(null),
    values.project_id
      ? supabase
          .from("projects")
          .select("id,status")
          .eq("id", values.project_id)
          .eq("household_id", profile.household_id)
          .maybeSingle()
      : Promise.resolve(null),
  ]);
  if (
    values.project_id &&
    (!project ||
      project.error ||
      !project.data ||
      (project.data.status === "archived" &&
        project.data.id !== existing?.data?.project_id))
  )
    return { error: "Selecciona un proyecto activo del hogar." };
  if (
    accounts.error ||
    accounts.data?.length !== accountIds.length ||
    accounts.data.some(
      (account) =>
        account.is_archived &&
        account.id !== existing?.data?.account_id &&
        account.id !== existing?.data?.destination_account_id,
    )
  )
    return { error: "Selecciona cuentas activas del hogar." };
  if (
    values.category_id &&
    (!category ||
      category.error ||
      !category.data ||
      category.data.type !== values.type ||
      (category.data.is_archived &&
        category.data.id !== existing?.data?.category_id))
  )
    return { error: "La categoría no corresponde al tipo de movimiento." };
  if (
    values.payment_method_id &&
    (!method ||
      method.error ||
      !method.data ||
      (method.data.is_archived &&
        method.data.id !== existing?.data?.payment_method_id))
  )
    return { error: "El método de pago no está disponible." };
  const staged = !id && formData.get("stage_purchase") === "on";
  if (staged && (values.type !== "expense" ||
    accounts.data.find((item) => item.id === values.account_id)?.type !== "credit_card" ||
    !canAccess(profile.role, permissions, "accounts", "edit")))
    return { error: "Solo puedes dejar staged una compra en una tarjeta que puedes editar." };
  const result = id
    ? await supabase
        .from("transactions")
        .update(values)
        .eq("id", id)
        .eq("household_id", profile.household_id)
        .select("id")
        .maybeSingle()
    : await supabase
        .from("transactions")
        .insert({
          ...values,
          household_id: profile.household_id,
          created_by: profile.id,
          status: "posted",
          staged_at_creation: staged,
        })
        .select("id")
        .single();
  if (result.error || !result.data)
    return {
      error: result.error?.message.startsWith("Quita primero")
        ? result.error.message
        : "No se pudo guardar el movimiento.",
    };
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/dashboard");
  revalidatePath("/projects");
  return {
    ok: id ? "Movimiento actualizado." : "Movimiento creado.",
    transactionId: result.data.id,
  };
}

export async function deleteTransaction(formData: FormData) {
  const { supabase, profile } = await requireModule("transactions", "edit");
  const parsed = transactionIdSchema.safeParse(formData.get("id"));
  if (!parsed.success) throw new Error("Movimiento inválido.");
  const payment = await supabase
    .from("transactions")
    .select("card_payment_id")
    .eq("id", parsed.data)
    .eq("household_id", profile.household_id)
    .maybeSingle();
  if (payment.error) throw new Error("No se pudo revisar el movimiento.");
  if (payment.data?.card_payment_id)
    throw new Error(
      "Corrige el pago completo desde el historial de la tarjeta.",
    );
  const linked = await supabase.rpc("assert_loan_purchases_removable", {
    p_ids: [parsed.data],
  });
  if (linked.error) throw new Error(linked.error.message);
  const { data: attachments, error: attachmentsError } = await supabase
    .from("attachments")
    .select("storage_path")
    .eq("household_id", profile.household_id)
    .eq("transaction_id", parsed.data);
  if (attachmentsError)
    throw new Error("No se pudieron revisar los comprobantes.");
  const paths = (attachments ?? []).map((item) => item.storage_path);
  for (let offset = 0; offset < paths.length; offset += 100) {
    const { error } = await supabase.storage
      .from("receipts")
      .remove(paths.slice(offset, offset + 100));
    if (error) throw new Error("No se pudieron borrar los comprobantes.");
  }
  const deleted = await supabase.rpc("delete_transaction_with_dependencies", {
    p_transaction_id: parsed.data,
  });
  if (deleted.error) throw new Error(deleted.error.message);
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/loans");
  await confirmSaved("Movimiento eliminado.");
  redirect("/transactions");
}

export async function confirmTransaction(
  _: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, profile } = await requireModule("transactions", "edit");
  const parsed = z
    .object({
      id: transactionIdSchema,
      date: z.string().date().optional(),
      amount: z
        .string()
        .regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/)
        .transform(Number)
        .pipe(z.number().positive())
        .optional(),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Revisa la fecha y el importe." };
  const { id, date, amount } = parsed.data;
  const query = supabase
    .from("transactions")
    .update({ status: "posted", date, amount })
    .eq("id", id)
    .eq("household_id", profile.household_id)
    .eq("status", "pending")
    .not("recurring_rule_id", "is", null)
    .select("id");
  const { data, error } = await (
    date || amount ? query.in("type", ["income", "expense", "transfer"]) : query
  ).maybeSingle();
  if (error || !data) return { error: "No se pudo confirmar el movimiento." };
  for (const path of [
    "/transactions",
    "/accounts",
    "/dashboard",
    "/reports",
    "/projections",
  ])
    revalidatePath(path);
  after(async () => {
    try { await processRecurringForHousehold(profile.household_id); }
    catch (error) { console.error("No se pudieron preparar las provisiones.", error); }
  });
  return { ok: "Movimiento confirmado." };
}

export async function bulkTransactions(
  _: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, profile } = await requireModule("transactions", "edit");
  const ids = bulkSelectionSchema.safeParse(formData.getAll("ids"));
  if (!ids.success)
    return { error: "Selecciona entre 1 y 100 movimientos válidos." };
  const mode = formData.get("mode");
  if (mode !== "delete" && mode !== "recategorize")
    return { error: "Acción inválida." };
  const selected = await supabase
    .from("transactions")
    .select("id,type,status,card_payment_id")
    .eq("household_id", profile.household_id)
    .in("id", ids.data);
  if (selected.error || selected.data?.length !== ids.data.length)
    return { error: "Algunos movimientos ya no están disponibles." };
  if (mode === "delete" && selected.data.some((item) => item.card_payment_id))
    return {
      error:
        "La selección contiene pagos de tarjeta. Corrígelos completos desde el historial de la tarjeta.",
    };

  if (mode === "recategorize") {
    const categoryId = transactionIdSchema.safeParse(
      formData.get("category_id"),
    );
    if (!categoryId.success) return { error: "Elige una categoría válida." };
    const category = await supabase
      .from("categories")
      .select("id,type,is_archived")
      .eq("household_id", profile.household_id)
      .eq("id", categoryId.data)
      .eq("is_archived", false)
      .maybeSingle();
    if (
      category.error ||
      !category.data ||
      !canRecategorize(selected.data, category.data.type)
    )
      return {
        error:
          "Selecciona solo ingresos o solo gastos publicados y una categoría del mismo tipo.",
      };
    const result = await supabase
      .from("transactions")
      .update({ category_id: categoryId.data })
      .eq("household_id", profile.household_id)
      .in("id", ids.data)
      .select("id");
    if (result.error || result.data?.length !== ids.data.length)
      return { error: "No se pudieron recategorizar todos los movimientos." };
    revalidatePath("/transactions");
    return { ok: `${ids.data.length} movimientos recategorizados.` };
  }

  const financed = await supabase.rpc("assert_transactions_unfinanced", {
    p_ids: ids.data,
  });
  if (financed.error) return { error: financed.error.message };
  const linked = await supabase.rpc("assert_loan_purchases_removable", {
    p_ids: ids.data,
  });
  if (linked.error) return { error: linked.error.message };
  const attachments = await supabase
    .from("attachments")
    .select("storage_path")
    .eq("household_id", profile.household_id)
    .in("transaction_id", ids.data);
  if (attachments.error)
    return { error: "No se pudieron revisar los comprobantes." };
  const paths = (attachments.data ?? []).map((item) => item.storage_path);
  for (let offset = 0; offset < paths.length; offset += 100) {
    const { error } = await supabase.storage
      .from("receipts")
      .remove(paths.slice(offset, offset + 100));
    if (error) return { error: "No se pudieron borrar los comprobantes." };
  }
  const result = await supabase
    .from("transactions")
    .delete()
    .eq("household_id", profile.household_id)
    .in("id", ids.data)
    .select("id");
  if (result.error || result.data?.length !== ids.data.length)
    return { error: "No se pudieron borrar todos los movimientos." };
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/loans");
  return { ok: `${ids.data.length} movimientos borrados.` };
}
