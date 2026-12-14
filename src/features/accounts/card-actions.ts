"use server";

import { confirmSaved } from "@/lib/save-confirmation";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireModule } from "../permissions/queries";
import type { FormState } from "../auth/schemas";
import {
  installmentSchema,
  cardPaymentSchema,
  cardStatementSchema,
} from "./card-schemas";
import { accountIdSchema } from "./schemas";
import { stagedSchedule } from "./staged-schedule";

export async function correctInstallmentFirstCut(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  const input = z.object({ plan: accountIdSchema, card: accountIdSchema, close: z.string().date() })
    .safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Revisa la fecha de corte." };
  const { plan, card, close } = input.data;
  const { error } = await supabase.rpc("correct_installment_first_cut", { p_plan_id: plan, p_close: close });
  if (error) return { error: error.message };
  refresh(card);
  return { ok: "Calendario y abonos de la tarjeta actualizados." };
}

function refresh(card: string) {
  for (const path of [
    "/accounts",
    `/accounts/${card}`,
    "/transactions",
    "/dashboard",
    "/projections",
    "/reports",
    "/budgets",
  ])
    revalidatePath(path);
}
export async function saveInstallment(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  const parsed = installmentSchema.safeParse(Object.fromEntries(form));
  const requestId = accountIdSchema.safeParse(form.get("request_id"));
  if (!parsed.success)
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  if (!requestId.success)
    return { error: "Solicitud inválida. Recarga la página." };
  const plan = parsed.data;
  if (plan.mode === "new") await requireModule("transactions", "edit");
  const { error } = await supabase.rpc(
    "create_card_installment_with_progress",
    {
      p_id: requestId.data,
      p_card_id: plan.card_id,
      p_name: plan.name,
      p_amount: plan.amount,
      p_installments: plan.installments,
      p_paid_installments: plan.paid_installments,
      p_amount_mode: plan.amount_mode,
      p_purchase_date: plan.purchase_date,
      p_first_close: plan.first_close,
      p_existing: plan.mode === "existing",
      p_category_id: plan.category_id ?? undefined,
    },
  );
  if (error) return { error: error.message };
  refresh(plan.card_id);
  return {
    ok:
      plan.mode === "existing"
        ? "Plan registrado sin volver a sumar la deuda."
        : "Compra y plan de cuotas registrados.",
  };
}
export async function payCard(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  await requireModule("transactions", "edit");
  const ids = form.getAll("source_id");
  const amounts = form.getAll("source_amount");
  const parsed = cardPaymentSchema.safeParse({
    card_id: form.get("card_id"),
    date: form.get("date"),
    sources: ids
      .map((account_id, index) => ({ account_id, amount: amounts[index] }))
      .filter(
        (row) =>
          row.amount !== "" && row.amount !== "0" && row.amount !== "0.00",
      ),
  });
  const requestId = accountIdSchema.safeParse(form.get("request_id"));
  if (!parsed.success || !requestId.success)
    return {
      error:
        "Indica al menos una cuenta y un importe válido. No repitas cuentas.",
    };
  const paymentId = form.get("payment_id");
  if (paymentId && !accountIdSchema.safeParse(paymentId).success)
    return { error: "Pago original inválido." };
  const args = {
    p_id: requestId.data,
    p_card_id: parsed.data.card_id,
    p_date: parsed.data.date,
    p_sources: parsed.data.sources,
  };
  const { error } = paymentId
    ? await supabase.rpc("replace_card_payment", {
        ...args,
        p_payment_id: String(paymentId),
      })
    : await supabase.rpc("pay_credit_card_and_settle", args);
  if (error) return { error: error.message };
  refresh(parsed.data.card_id);
  return {
    ok: paymentId
      ? "Pago corregido. Se actualizaron sus cuentas y el corte."
      : "Pago registrado. Se actualizaron la tarjeta y las cuentas de origen.",
  };
}
export async function saveCardStatement(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  const parsed = cardStatementSchema.safeParse(Object.fromEntries(form));
  const requestId = accountIdSchema.safeParse(form.get("request_id"));
  if (!parsed.success)
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  if (!requestId.success)
    return { error: "Solicitud inválida. Recarga la página." };
  const { error } = await supabase.rpc(
    "save_card_statement_with_installments",
    {
      p_id: requestId.data,
      p_card_id: parsed.data.card_id,
      p_closes_on: parsed.data.closes_on,
      p_due_on: parsed.data.due_on,
      p_bank_cash_due: parsed.data.bank_cash_due,
      p_note: parsed.data.note,
    },
  );
  if (error) return { error: error.message };
  refresh(parsed.data.card_id);
  return { ok: "Estado de cuenta del banco guardado." };
}
export async function removeInstallment(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  const id = accountIdSchema.safeParse(form.get("id"));
  const card = accountIdSchema.safeParse(form.get("card_id"));
  if (!id.success || !card.success || form.get("confirm") !== "on")
    return {
      error: "Confirma que el importe pendiente pasará a ser deuda al contado.",
    };
  const { error } = await supabase.rpc("remove_card_installment", {
    p_id: id.data,
  });
  if (error) return { error: error.message };
  refresh(card.data);
  return { ok: "Financiación retirada. El gasto y la deuda se conservan." };
}

// Abonos a una compra: seguir/dejar de seguir y abonar (un pago real de tarjeta).
export async function trackPurchase(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  const card = accountIdSchema.safeParse(form.get("card_id"));
  const tx = accountIdSchema.safeParse(form.get("transaction_id"));
  if (!card.success || !tx.success) return { error: "Elige una compra de la tarjeta." };
  const { error } = await supabase.rpc("track_card_purchase", { p_transaction_id: tx.data });
  if (error) return { error: error.message };
  refresh(card.data);
  return { ok: "Compra en seguimiento. Ya puedes irle abonando." };
}

export async function untrackPurchase(formData: FormData) {
  const { supabase } = await requireModule("accounts", "edit");
  const card = accountIdSchema.safeParse(formData.get("card_id"));
  const track = accountIdSchema.safeParse(formData.get("track_id"));
  if (!card.success || !track.success) return;
  const { error } = await supabase.rpc("untrack_card_purchase", { p_track_id: track.data });
  if (error) throw new Error(error.message);
  refresh(card.data);
  await confirmSaved("Seguimiento de compra retirado.");
}

export async function payTrackedPurchase(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  await requireModule("transactions", "edit");
  const ids = {
    request: accountIdSchema.safeParse(form.get("request_id") || crypto.randomUUID()),
    card: accountIdSchema.safeParse(form.get("card_id")),
    track: accountIdSchema.safeParse(form.get("track_id")),
    account: accountIdSchema.safeParse(form.get("account_id")),
  };
  const date = String(form.get("date") ?? "");
  const rawAmount = String(form.get("amount") ?? "").trim();
  const amount = Number(rawAmount);
  if (Object.values(ids).some((r) => !r.success)) return { error: "Elige la cuenta de la que sale el abono." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Fecha inválida." };
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(rawAmount) || amount <= 0)
    return { error: "Escribe un monto válido." };
  const { error } = await supabase.rpc("pay_tracked_purchase", {
    p_id: ids.request.data!,
    p_track_id: ids.track.data!,
    p_date: date,
    p_account_id: ids.account.data!,
    p_amount: amount,
  });
  if (error) return { error: error.message };
  refresh(ids.card.data!);
  return { ok: "Abono registrado. Bajó la deuda de la tarjeta." };
}

export async function setPurchaseStaged(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  await requireModule("transactions", "edit");
  const card = accountIdSchema.safeParse(form.get("card_id"));
  const tx = accountIdSchema.safeParse(form.get("transaction_id"));
  if (!card.success || !tx.success) return { error: "Compra inválida." };
  const staged = form.get("staged") === "1";
  const { error } = await supabase.rpc("set_card_purchase_staged", { p_transaction_id: tx.data, p_staged: staged });
  if (error) return { error: error.message };
  refresh(card.data);
  revalidatePath(`/transactions/${tx.data}`);
  return { ok: staged ? "Compra dejada staged." : "La compra salió de staged." };
}

export async function applyExistingPurchasePayment(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  await requireModule("transactions", "edit");
  const card = accountIdSchema.safeParse(form.get("card_id"));
  const payment = accountIdSchema.safeParse(form.get("payment_id"));
  const track = accountIdSchema.safeParse(form.get("track_id"));
  const amount = String(form.get("amount") ?? "");
  if (!card.success || !payment.success || !track.success || !/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)
    return { error: "Elige un pago e indica un importe válido." };
  const { error } = await supabase.rpc("assign_existing_card_payment_to_purchase", {
    p_track_id: track.data, p_payment_id: payment.data, p_amount: Number(amount),
  });
  if (error) return { error: error.message };
  refresh(card.data);
  return { ok: "Pago existente aplicado a la compra." };
}

export async function setStagedPurchaseCut(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  await requireModule("transactions", "edit");
  const parsed = z.object({
    card_id: accountIdSchema,
    track_id: accountIdSchema,
    closes_on: z.union([z.literal(""), z.string().date()]),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Revisa la fecha de corte." };
  const { card_id, track_id, closes_on } = parsed.data;
  const { error } = await supabase.rpc("set_staged_purchase_cut", {
    p_track_id: track_id, p_closes_on: closes_on || null,
  });
  if (error) return { error: error.message };
  refresh(card_id);
  return { ok: closes_on ? "Corte de la compra actualizado." : "Corte estimado restaurado." };
}

export async function saveStagedPurchasePlan(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  await requireModule("transactions", "edit");
  const card = accountIdSchema.safeParse(form.get("card_id"));
  const track = accountIdSchema.safeParse(form.get("track_id"));
  const id = accountIdSchema.safeParse(form.get("id") || crypto.randomUUID());
  const remove = form.get("operation") === "remove";
  const account = accountIdSchema.safeParse(form.get("account_id"));
  const date = z.string().date().safeParse(form.get("date"));
  const amount = String(form.get("amount") ?? "");
  if (!card.success || !track.success || !id.success ||
      (!remove && (!account.success || !date.success || !/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)))
    return { error: "Revisa la fecha, el monto y la cuenta." };
  const count = Number(form.get("installments") ?? 1);
  if (!remove) {
    const destination = accountIdSchema.safeParse(form.get("automatic_to"));
    if (form.get("automatic") === "1" && !destination.success)
      return { error: "Elige la cuenta de destino para la transferencia." };
    let installments = [{ id: id.data, date: date.data!, amount: Number(amount) }];
    if (count !== 1) {
      const { data: dueOn, error: deadlineError } = await supabase.rpc("staged_purchase_due_on", { p_track_id: track.data });
      if (deadlineError || !dueOn) return { error: "No se pudo determinar la fecha de pago del corte." };
      const dates = form.getAll("installment_date").map(String);
      const schedule = stagedSchedule(Number(amount), count, date.data!, dueOn, dates.length ? dates : undefined);
      if (schedule.length < 2) return { error: "Revisa que cada abono tenga una fecha válida dentro del corte y que el importe permita repartirlo." };
      installments = schedule.map((installment) => ({ id: crypto.randomUUID(), ...installment }));
    }
    const { error } = await supabase.rpc("save_staged_purchase_schedule_automatic", {
      p_track_id: track.data,
      p_account_id: account.data!,
      p_installments: installments,
      p_destination: form.get("automatic") === "1" ? destination.data! : null,
    });
    if (error) return { error: error.message };
    refresh(card.data);
    return { ok: count === 1 ? "Abono programado guardado." : "Calendario de cuotas guardado." };
  }
  const { error } = await supabase.rpc("save_staged_purchase_plan", {
    p_id: id.data, p_track_id: track.data, p_account_id: null,
    p_planned_on: null, p_amount: null,
  });
  if (error) return { error: error.message };
  refresh(card.data);
  return { ok: "Abono programado quitado." };
}

export async function confirmStagedPurchasePlan(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireModule("accounts", "edit");
  await requireModule("transactions", "edit");
  const card = accountIdSchema.safeParse(form.get("card_id"));
  const id = accountIdSchema.safeParse(form.get("id"));
  const date = z.string().date().safeParse(form.get("date"));
  if (!card.success || !id.success || !date.success) return { error: "Revisa la fecha real del pago." };
  const { error } = await supabase.rpc("confirm_staged_purchase_plan", { p_id: id.data, p_paid_on: date.data });
  if (error) return { error: error.message };
  refresh(card.data);
  return { ok: "Abono registrado." };
}
