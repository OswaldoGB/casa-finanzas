"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canAccess } from "@/features/permissions/modules";
import { requireModule } from "@/features/permissions/queries";
import type { FormState } from "@/features/auth/schemas";
import { purchaseStatementDates } from "@/features/finance/card-cycle";
import { decimalToCents } from "@/features/finance/balances";

const uuid = z.string().uuid();
const purchaseFields =
  "id,description,purchase_place,purchase_items,date,amount,account:accounts!transactions_account_id_household_id_fkey(id,name,type,statement_closing_day,payment_due_day)" as const;

export async function searchReferencePurchases(query: string) {
  const { supabase, profile, permissions } = await requireModule(
    "loans",
    "edit",
  );
  if (!canAccess(profile.role, permissions, "transactions", "edit"))
    throw new Error("Sin acceso a movimientos.");
  const term = z
    .string()
    .max(120)
    .parse(query)
    .replace(/[^\p{L}\p{N} -]/gu, " ")
    .trim();
  const list = supabase
    .from("transactions")
    .select(purchaseFields)
    .eq("household_id", profile.household_id)
    .eq("type", "expense")
    .eq("status", "posted")
    .order("date", { ascending: false })
    .order("id")
    .limit(30);
  if (term)
    list.or(`description.ilike.%${term}%,purchase_place.ilike.%${term}%`);
  const { data, error } = await list;
  if (error) throw error;
  return data;
}

export async function loadPurchaseReferences(loanId: string) {
  const { supabase, profile, permissions } = await requireModule("loans");
  if (!canAccess(profile.role, permissions, "transactions", "view"))
    throw new Error("Sin acceso a movimientos.");
  const loan = uuid.parse(loanId);
  const [result, allocations] = await Promise.all([supabase
    .from("loan_purchase_references")
    .select(
      `amount,closes_on,loan_purchase_reference_items(item_id,quantity),purchase:transactions!loan_purchase_references_purchase_id_household_id_fkey(${purchaseFields})`,
    )
    .eq("household_id", profile.household_id)
    .eq("loan_id", loan)
    .order("purchase_id"),
    supabase
      .from("loan_purchase_items")
      .select(`quantity,unit_cents,loan_item_repayments(amount_cents),purchase:transactions!loan_purchase_items_purchase_id_fkey(${purchaseFields})`)
      .eq("loan_id", loan),
  ]);
  if (result.error) throw result.error;
  if (allocations.error) throw allocations.error;
  const references = result.data.flatMap((row) =>
    row.purchase ? [{ ...row, purchase: row.purchase, itemized: false, pending: null as number | null }] : [],
  );
  const itemized = new Map<string, (typeof references)[number]>();
  for (const row of allocations.data) {
    if (!row.purchase) continue;
    const cents = Math.round(row.quantity * row.unit_cents);
    const paid = row.loan_item_repayments.reduce((sum, line) => sum + line.amount_cents, 0);
    const previous = itemized.get(row.purchase.id);
    itemized.set(row.purchase.id, {
      purchase: row.purchase,
      amount: (decimalToCents(previous?.amount ?? 0) + cents) / 100,
      pending: (decimalToCents(previous?.pending ?? 0) + Math.max(0, cents - paid)) / 100,
      closes_on: references.find((ref) => ref.purchase.id === row.purchase?.id)?.closes_on ?? null,
      itemized: true,
      loan_purchase_reference_items: [],
    });
  }
  const purchases = [
    ...references.filter((ref) => !itemized.has(ref.purchase.id)),
    ...itemized.values(),
  ];
  const scheduled = purchases.map((row) => {
    const account = row.purchase.account;
    if (
      account?.type !== "credit_card" ||
      !account.statement_closing_day ||
      !account.payment_due_day
    )
      return { ...row, schedule: null };
    const dates = purchaseStatementDates(
      row.purchase.date,
      account.statement_closing_day,
      account.payment_due_day,
      row.closes_on,
    );
    return {
      ...row,
      schedule: {
        card: account.id,
        ...dates,
        bank: false,
        settled: false,
      },
    };
  });
  const cards = [
    ...new Set(
      scheduled.flatMap((row) => (row.schedule ? [row.schedule.card] : [])),
    ),
  ];
  const closes = [
    ...new Set(
      scheduled.flatMap((row) => (row.schedule ? [row.schedule.close] : [])),
    ),
  ];
  if (!cards.length) return scheduled;
  const { data, error } = await supabase
    .from("card_statements")
    .select(
      "card_id,closes_on,due_on,bank_cash_due,card_statement_allocations(amount)",
    )
    .eq("household_id", profile.household_id)
    .in("card_id", cards)
    .in("closes_on", closes);
  if (error) throw error;
  const statements = new Map(
    data.map((row) => [`${row.card_id}:${row.closes_on}`, row]),
  );
  return scheduled.map((row) => {
    if (!row.schedule) return row;
    const statement = statements.get(
      `${row.schedule.card}:${row.schedule.close}`,
    );
    if (!statement) return row;
    const paid = statement.card_statement_allocations.reduce(
      (sum, item) => sum + decimalToCents(item.amount),
      0,
    );
    return {
      ...row,
      schedule: {
        ...row.schedule,
        due: statement.due_on,
        bank: true,
        settled: paid >= decimalToCents(statement.bank_cash_due),
      },
    };
  });
}

export async function savePurchaseReference(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, profile, permissions } = await requireModule(
    "loans",
    "edit",
  );
  if (!canAccess(profile.role, permissions, "transactions", "edit"))
    return { error: "Necesitas permiso para editar movimientos." };
  const parsed = z
    .object({
      loan: uuid,
      purchase: uuid,
      amount: z
        .string()
        .regex(/^\d{1,12}(?:\.\d{1,2})?$/)
        .transform(Number)
        .optional(),
      closes: z.union([z.literal(""), z.string().date()]).optional(),
      operation: z.enum(["save", "remove"]),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return { error: "Revisa la compra, el importe y la fecha de corte." };
  const { loan, purchase, amount, closes, operation } = parsed.data;
  const units = operation === "save"
    ? [...form.entries()].flatMap(([name, value]) => name.startsWith("item:") && value !== "" && value !== "0"
      ? [{ item_id: name.slice(5), quantity: Number(value) }] : [])
    : [];
  if (!z.array(z.object({ item_id: uuid, quantity: z.number().positive().max(100000).multipleOf(0.001) })).max(100).safeParse(units).success)
    return { error: "Revisa las cantidades elegidas." };
  if (operation === "save" && !units.length && !amount)
    return { error: "Elige las unidades o el importe de la compra." };
  const { error } = await supabase.rpc("save_loan_purchase_reference", {
    p_loan_id: loan,
    p_purchase_id: purchase,
    p_amount: operation === "remove" || units.length ? null : amount!,
    p_closes_on: closes || undefined,
    p_units: units.length ? units : undefined,
  });
  if (error) return { error: error.message };
  revalidatePath("/loans");
  return {
    ok: operation === "remove" ? "Vínculo quitado." : "Compra vinculada.",
  };
}
