"use server";
import { isValidQuantity, itemCents, roundQuantity } from "./item-cents";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireModule } from "@/features/permissions/queries";
import { decimalToCents } from "../finance/balances";
import { readPurchaseItems } from "@/features/transactions/purchase-items";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAccess } from "@/features/permissions/modules";
import type { FormState } from "@/features/auth/schemas";
import {
  debtSchema,
  loanEditSchema,
  loanPersonAppearance,
  loanPersonName,
  loanPersonSelection,
  loanSchema,
  repaymentSchema,
} from "./schemas";
function refresh() {
  for (const path of [
    "/loans",
    "/accounts",
    "/transactions",
    "/dashboard",
    "/reports",
    "/projections",
  ])
    revalidatePath(path);
}
export async function saveLoanPerson(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile } = await requireModule("loans", "edit");
  const appearance = loanPersonAppearance.safeParse(Object.fromEntries(form));
  if (!appearance.success) return { error: appearance.error.issues[0].message };
  const id = form.get("id");
  if (id) {
    const person = z.string().uuid().safeParse(id);
    if (!person.success) return { error: "Persona inválida." };
    const { data, error } = await supabase
      .from("loan_people")
      .update(appearance.data)
      .eq("id", person.data)
      .eq("household_id", profile.household_id)
      .select("id")
      .maybeSingle();
    if (error || !data) return { error: "No se pudo actualizar la persona." };
    revalidatePath("/loans");
    return { ok: "Apariencia actualizada." };
  }
  const name = loanPersonName.safeParse(form.get("name"));
  if (!name.success) return { error: name.error.issues[0].message };
  const { error } = await supabase.from("loan_people").insert({
    household_id: profile.household_id,
    name: name.data,
    ...appearance.data,
  });
  if (error)
    return {
      error:
        error.code === "23505"
          ? "Ya existe una persona con ese nombre."
          : "No se pudo guardar la persona.",
    };
  revalidatePath("/loans");
  return { ok: "Persona agregada al catálogo." };
}

export async function setLoanPerson(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("loans", "edit");
  const id = z.string().uuid().safeParse(form.get("id"));
  const person = loanPersonSelection.safeParse(form.get("person_id"));
  if (!id.success || !person.success)
    return { error: "Revisa el préstamo y la persona seleccionada." };
  const { error } = await supabase.rpc("loan_set_person", {
    p_loan_id: id.data,
    p_person_id: person.data,
  });
  if (error) return { error: error.message };
  refresh();
  return { ok: person.data ? "Persona vinculada." : "Persona desvinculada." };
}

export async function findLoanPurchases(search: string) {
  const { supabase, profile } = await requireModule("transactions");
  const term = z
    .string()
    .trim()
    .max(120)
    .parse(search)
    .replace(/[^\p{L}\p{N} -]/gu, " ")
    .trim();
  const query = supabase
    .from("transactions")
    .select("id,date,description,purchase_place,purchase_items,amount")
    .eq("household_id", profile.household_id)
    .eq("type", "expense")
    .eq("status", "posted")
    .order("date", { ascending: false })
    .limit(30);
  if (term)
    query.or(`description.ilike.%${term}%,purchase_place.ilike.%${term}%`);
  const { data, error } = await query;
  if (error) throw new Error("No se pudieron buscar las compras.");
  if (!data.length) return [];
  const purchaseIds = data.map((row) => row.id);
  const [items, references, linkedAmounts] = await Promise.all([
    supabase.from("loan_purchase_items").select("purchase_id,item_id,quantity").in("purchase_id", purchaseIds),
    supabase.from("loan_purchase_reference_items").select("purchase_id,item_id,quantity").in("purchase_id", purchaseIds),
    supabase.from("loan_purchase_references").select("purchase_id,amount").in("purchase_id", purchaseIds),
  ]);
  if (items.error || references.error || linkedAmounts.error)
    throw new Error("No se pudieron comprobar las unidades disponibles.");
  const allocations = [...items.data, ...references.data];
  const amountByPurchase = new Map<string, number>();
  for (const row of linkedAmounts.data)
    amountByPurchase.set(row.purchase_id, (amountByPurchase.get(row.purchase_id) ?? 0) + decimalToCents(row.amount));
  return data
    .map(({ purchase_items, ...purchase }) => ({
      ...purchase,
      availableCents: Array.isArray(purchase_items) && purchase_items.length === 0
        ? Math.max(0, decimalToCents(purchase.amount) - (amountByPurchase.get(purchase.id) ?? 0))
        : 0,
      items: readPurchaseItems(purchase_items)
        .map((item) => ({
          ...item,
          quantity: roundQuantity(
            item.quantity -
            allocations.reduce(
              (sum, allocation) =>
                allocation.purchase_id === purchase.id &&
                allocation.item_id === item.id
                  ? sum + Number(allocation.quantity)
                  : sum,
              0,
            ),
          ),
        }))
        .filter((item) => item.quantity > 0 && item.unitCents > 0),
    }))
    .filter((purchase) => purchase.items.length > 0 || purchase.availableCents > 0);
}

const purchaseSelection = z
  .array(
    z.object({
      purchase_id: z.string().uuid(),
      item_id: z.string().uuid(),
      quantity: z
        .number()
        .positive()
        .max(100000)
        .refine(isValidQuantity, "Usa hasta 3 decimales en la cantidad"),
    }),
  )
  .max(100);
const purchaseAmounts = z.array(z.object({
  purchase_id: z.string().uuid(),
  amount_cents: z.number().int().positive().max(99999999999999),
})).max(100);
const repaymentSelection = z
  .array(
    z.object({
      loan_item_id: z.string().uuid(),
      amount_cents: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    }),
  )
  .min(1)
  .max(100);

function parseSelection(value: FormDataEntryValue | null): unknown {
  try {
    return JSON.parse(String(value));
  } catch {
    return null;
  }
}

export async function createLoan(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule(
    "loans",
    "edit",
  );
  if (!canAccess(profile.role, permissions, "transactions", "edit"))
    return { error: "Necesitas permiso para editar movimientos." };
  if (form.has("selected_purchases")) {
    const person = z.string().uuid().safeParse(form.get("person_id"));
    const selection = purchaseSelection.safeParse(
      parseSelection(form.get("selected_purchases")),
    );
    const amounts = purchaseAmounts.safeParse(
      form.has("selected_purchase_amounts") ? parseSelection(form.get("selected_purchase_amounts")) : [],
    );
    const date = z.string().date().safeParse(form.get("date"));
    const expectedValue = form.get("expected_payment_date");
    const expected = expectedValue
      ? z.string().date().safeParse(expectedValue)
      : null;
    const notes = z
      .string()
      .trim()
      .max(2000)
      .safeParse(form.get("notes") ?? "");
    if (!person.success) return { error: "Elige una persona del catálogo." };
    if (!selection.success || !amounts.success || selection.data.length + amounts.data.length < 1 || selection.data.length + amounts.data.length > 100)
      return { error: "Asigna un importe o las unidades correspondientes a las compras." };
    if (!date.success || expected?.success === false || !notes.success)
      return { error: "Revisa las fechas y notas del préstamo." };
    const values = {
      p_person_id: person.data,
      p_date: date.data,
      p_expected_payment_date: expected?.data ?? null,
      p_notes: notes.data || null,
      p_items: selection.data,
    };
    const result = amounts.data.length
      ? await supabase.rpc("loan_create_with_purchase_references", {
          ...values,
          p_amounts: amounts.data.map(({ purchase_id, amount_cents }) => ({ purchase_id, amount: amount_cents / 100 })),
        })
      : await supabase.rpc("loan_create_from_purchases", values);
    if (result.error) return { error: result.error.message };
    refresh();
    return { ok: "Préstamo registrado con sus compras vinculadas." };
  }
  const parsed = loanSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return {
      error: parsed.error.issues[0].message,
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  const v = parsed.data;
  const person = loanPersonSelection.safeParse(form.get("person_id") ?? "");
  if (!person.success) return { error: "Persona inválida." };
  const values = {
    p_amount: v.amount,
    p_date: v.date,
    p_expected_payment_date: v.expected_payment_date || undefined,
    p_notes: v.notes,
    p_account_id: v.account_id,
    p_already_recorded: v.balance_effect === "already_recorded",
  };
  const result = person.data
    ? await supabase.rpc("loan_create_for_person", {
        ...values,
        p_person_id: person.data,
        p_direction: "lent",
      })
    : await supabase.rpc("loan_create_with_balance_effect", {
        ...values,
        p_debtor: v.debtor,
      });
  if (result.error) return { error: result.error.message };
  refresh();
  return {
    ok:
      v.balance_effect === "already_recorded"
        ? "Préstamo registrado sin volver a mover el saldo."
        : "Préstamo registrado y saldo actualizado.",
  };
}
export async function updateLoan(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule(
    "loans",
    "edit",
  );
  if (!canAccess(profile.role, permissions, "transactions", "edit"))
    return { error: "Necesitas permiso para editar movimientos." };
  const parsed = loanEditSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const value = parsed.data;
  const result = await supabase.rpc("loan_update", {
    p_loan_id: value.id,
    p_debtor: value.debtor,
    p_amount: value.amount,
    p_date: value.date,
    p_expected_payment_date: value.expected_payment_date || undefined,
    p_notes: value.notes,
    p_account_id: value.account_id,
    p_already_recorded: value.balance_effect === "already_recorded",
  });
  if (result.error) return { error: result.error.message };
  refresh();
  return { ok: "Préstamo actualizado." };
}
export async function saveDebt(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("loans", "edit");
  const parsed = debtSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return {
      error: parsed.error.issues[0].message,
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  const v = parsed.data;
  const person = loanPersonSelection.safeParse(form.get("person_id") ?? "");
  if (!person.success) return { error: "Persona inválida." };
  const result = v.id
    ? await supabase.rpc("loan_update", {
        p_loan_id: v.id,
        p_debtor: v.creditor,
        p_amount: v.amount,
        p_date: v.date,
        p_expected_payment_date: v.expected_payment_date || undefined,
        p_notes: v.notes,
        p_already_recorded: false,
      })
    : person.data
      ? await supabase.rpc("loan_create_for_person", {
          p_person_id: person.data,
          p_direction: "borrowed",
          p_amount: v.amount,
          p_date: v.date,
          p_expected_payment_date: v.expected_payment_date || undefined,
          p_notes: v.notes,
        })
      : await supabase.rpc("debt_create", {
          p_creditor: v.creditor,
          p_amount: v.amount,
          p_date: v.date,
          p_expected_payment_date: v.expected_payment_date || undefined,
          p_notes: v.notes,
        });
  if (result.error) return { error: result.error.message };
  refresh();
  return { ok: v.id ? "Deuda actualizada." : "Deuda registrada." };
}
export async function payDebt(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule(
    "loans",
    "edit",
  );
  if (!canAccess(profile.role, permissions, "transactions", "edit"))
    return { error: "Necesitas permiso para editar movimientos." };
  const parsed = repaymentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const result = await supabase.rpc("debt_pay", {
    p_loan_id: v.id,
    p_amount: v.amount,
    p_date: v.date,
    p_account_id: v.account_id,
  });
  if (result.error) return { error: result.error.message };
  refresh();
  const { data: loan } = await supabase.from("loans").select("status").eq("id", v.id).single();
  return { ok: loan?.status === "paid" ? "Deuda saldada." : "Abono registrado." };
}
export async function repayLoan(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule(
    "loans",
    "edit",
  );
  if (!canAccess(profile.role, permissions, "transactions", "edit"))
    return { error: "Necesitas permiso para editar movimientos." };
  if (form.has("selected_repayments")) {
    const selection = repaymentSelection.safeParse(
      parseSelection(form.get("selected_repayments")),
    );
    const ids = z
      .object({
        id: z.string().uuid(),
        date: z.string().date(),
        account_id: z.string().uuid(),
      })
      .safeParse(Object.fromEntries(form));
    if (!ids.success || !selection.success)
      return { error: "Revisa la cuenta y los importes a abonar." };
    const result = await supabase.rpc(form.get("reference_items") === "1" ? "repay_loan_reference_items" : "loan_repay_items", {
      p_loan_id: ids.data.id,
      p_account_id: ids.data.account_id,
      p_date: ids.data.date,
      p_items: selection.data,
    });
    if (result.error) return { error: result.error.message };
    refresh();
    const { data: loan } = await supabase.from("loans").select("status").eq("id", ids.data.id).single();
    return { ok: loan?.status === "paid" ? "Préstamo saldado." : "Abono registrado." };
  }
  const parsed = repaymentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const result = await supabase.rpc("loan_repay", {
    p_loan_id: v.id,
    p_amount: v.amount,
    p_date: v.date,
    p_account_id: v.account_id,
  });
  if (result.error) return { error: result.error.message };
  refresh();
  const { data: loan } = await supabase.from("loans").select("status").eq("id", v.id).single();
  return { ok: loan?.status === "paid" ? "Préstamo saldado." : "Abono registrado." };
}

export async function editLoanRepayment(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule("loans", "edit");
  if (!canAccess(profile.role, permissions, "transactions", "edit"))
    return { error: "Necesitas permiso para editar movimientos." };
  const parsed = repaymentSchema.safeParse(Object.fromEntries(form));
  const notes = z.string().trim().max(2000).safeParse(form.get("notes") ?? "");
  const items = [...form.entries()].filter(([key]) => key.startsWith("item:")).map(([key, value]) => ({
    loan_item_id: key.slice(5), amount_cents: Math.round(Number(value) * 100),
  }));
  const selection = items.length ? repaymentSelection.safeParse(items) : null;
  if (!parsed.success || !notes.success || selection?.success === false) return { error: "Revisa la fecha, la cuenta y los importes." };
  const v = parsed.data;
  const { error } = await supabase.rpc("edit_loan_repayment", {
    p_id: v.id, p_amount: v.amount, p_date: v.date, p_account_id: v.account_id, p_notes: notes.data, p_items: selection?.data,
  });
  if (error) return { error: error.message };
  refresh();
  return { ok: "Abono actualizado." };
}
export async function writeOffLoan(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("loans", "edit");
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Préstamo inválido." };
  const result = await supabase.rpc("loan_write_off", { p_loan_id: id.data });
  if (result.error) return { error: result.error.message };
  refresh();
  return { ok: "Préstamo cerrado sin registrar un gasto." };
}

export async function deleteLoan(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule(
    "loans",
    "edit",
  );
  if (!canAccess(profile.role, permissions, "transactions", "edit"))
    return { error: "Necesitas permiso para editar movimientos." };
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Préstamo inválido." };
  const { data: paths, error } = await supabase.rpc("loan_delete", {
    p_loan_id: id.data,
  });
  if (error) return { error: error.message };
  if (paths?.length) {
    try {
      const { storage } = createAdminClient();
      for (let offset = 0; offset < paths.length; offset += 100) {
        const result = await storage
          .from("receipts")
          .remove(paths.slice(offset, offset + 100));
        if (result.error) throw result.error;
      }
    } catch (cause) {
      console.error(
        "No se pudieron limpiar los archivos de un préstamo eliminado.",
        cause,
      );
      refresh();
      return {
        ok: "Préstamo eliminado. Algunos archivos quedaron pendientes de limpieza.",
      };
    }
  }
  refresh();
  return { ok: "Préstamo eliminado." };
}

export async function getLoanItems(
  loanId: string,
  references = false,
): Promise<import("./queries").LoanItem[]> {
  const { supabase, profile } = await requireModule("loans");
  const id = z.string().uuid().parse(loanId);
  const loan = await supabase
    .from("loans")
    .select("id")
    .eq("id", id)
    .eq("household_id", profile.household_id)
    .maybeSingle();
  if (loan.error || !loan.data) throw new Error("Préstamo no disponible.");
  if (references) {
    const { data, error } = await supabase.rpc("loan_reference_items", { p_loan_id: id });
    if (error) throw new Error("No se pudieron cargar los ítems vinculados.");
    return data;
  }
  const { data, error } = await supabase
    .from("loan_purchase_items")
    .select(
      "id,purchase_id,name,quantity,unit_cents,loan_item_repayments(amount_cents,transaction_id,transactions(date,created_at))",
    )
    .eq("loan_id", id)
    .order("id");
  if (error) throw new Error("No se pudieron cargar los ítems.");
  return data.map((item) => {
    const payments = item.loan_item_repayments.map((payment) => ({
      transactionId: payment.transaction_id,
      cents: payment.amount_cents,
      date: payment.transactions?.date ?? null,
      createdAt: payment.transactions?.created_at ?? null,
    }));
    return {
      id: item.id,
      purchaseId: item.purchase_id,
      name: item.name,
      quantity: Number(item.quantity),
      unitCents: item.unit_cents,
      pendingCents:
        itemCents(Number(item.quantity), item.unit_cents) -
        payments.reduce((sum, payment) => sum + payment.cents, 0),
      payments,
    };
  });
}
export async function getLoanRepaymentHistory(loanId: string) {
  const { supabase, profile, permissions } = await requireModule("loans");
  if (!canAccess(profile.role, permissions, "transactions", "view"))
    return null;
  const id = z.string().uuid().parse(loanId);
  const { data: loan, error: loanError } = await supabase
    .from("loans").select("direction").eq("household_id", profile.household_id).eq("id", id).single();
  if (loanError) throw new Error("Préstamo no disponible.");
  const { data, error } = await supabase.from("transactions")
    .select("id,date,created_at,created_by,account_id,amount,status,description,notes,account:accounts!transactions_account_id_household_id_fkey(name),author:profiles!transactions_created_by_household_id_fkey(full_name),method:payment_methods!transactions_payment_method_id_household_id_fkey(name),loan_item_repayments(loan_item_id,amount_cents,loan_purchase_items(name))")
    .eq("household_id", profile.household_id)
    .eq("loan_id", id)
    .eq("type", loan.direction === "borrowed" ? "loan_out" : "loan_repayment")
    .order("date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error("No se pudieron cargar los abonos.");
  const references = await supabase.rpc("loan_reference_items", { p_loan_id: id });
  if (references.error) throw new Error("No se pudo cargar el desglose de los abonos.");
  const itemPayments = new Map<string, (typeof data)[number]["loan_item_repayments"]>();
  for (const item of references.data) {
    for (const payment of item.payments) {
      const lines = itemPayments.get(payment.transactionId) ?? [];
      lines.push({ loan_item_id: item.id, amount_cents: payment.cents, loan_purchase_items: { name: item.name } });
      itemPayments.set(payment.transactionId, lines);
    }
  }
  return data.map((payment) => ({
    ...payment,
    editable: payment.status === "posted" && (profile.role === "admin" || payment.created_by === profile.id),
    loan_item_repayments: [...payment.loan_item_repayments, ...(itemPayments.get(payment.id) ?? [])],
  }));
}
