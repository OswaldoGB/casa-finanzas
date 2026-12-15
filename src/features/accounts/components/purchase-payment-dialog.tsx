"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { MoneyInput } from "@/components/ui/money-input";
import { ActionForm } from "@/features/projects/components/action-form";
import { formatUSD } from "@/lib/format";
import { applyExistingPurchasePayment, confirmStagedPurchasePlan, payTrackedPurchase, saveStagedPurchasePlan, setPurchaseStaged } from "../card-actions";
import { purchasePaymentBalance } from "../purchase-payment-balance";
import { stagedSchedule } from "../staged-schedule";
import { FixedStagedPaymentField } from "./fixed-staged-payment-field";
import type { getPurchasePaymentOptions } from "../queries";

type Options = NonNullable<Awaited<ReturnType<typeof getPurchasePaymentOptions>>>;
type Mode = "pay" | "plan" | "apply";
const field = "border-input bg-background min-h-11 w-full min-w-0 rounded-lg border px-3 text-base sm:text-sm";

export function PurchasePaymentDialog({
  cardId,
  purchase,
  options,
  accounts,
  today,
}: {
  cardId: string;
  purchase: { id: string; date: string; description: string; amount: number };
  options: Options;
  accounts: { id: string; name: string }[];
  today: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("pay");
  const [editingPlan, setEditingPlan] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { track, plans, paid, payments, dueOn } = options;
  const { remaining, unplanned } = purchasePaymentBalance(purchase.amount, paid, plans.map((plan) => plan.amount));
  const scheduledThroughToday = Math.min(
    Math.round(remaining * 100),
    plans.reduce((total, plan) =>
      plan.fixed && plan.planned_on <= today ? total + Math.round(plan.amount * 100) : total, 0),
  ) / 100;
  const planning = mode === "plan";
  const applying = mode === "apply";
  const max = planning ? unplanned : remaining;
  const canSubmit = max > 0 && (applying ? payments.length > 0 : accounts.length > 0)
    && (mode !== "pay" || purchase.date <= today)
    && (!planning || (dueOn !== null && dueOn >= today));

  function finish() {
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      setOpen(next);
      if (!next) setEditingPlan(null);
    }}>
      <DialogTrigger asChild>
        <Button type="button" onClick={() => setMode("pay")}>
          <Wallet aria-hidden />
          {remaining > 0 ? "Abonar a esta compra" : "Ver estado de abonos"}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[calc(100svh-2rem)] min-w-0 overflow-y-auto overscroll-contain sm:max-w-lg"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          heading.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader className="pr-8">
          <DialogTitle ref={heading} tabIndex={-1} className="outline-none">Abonos de la compra</DialogTitle>
          <DialogDescription className="break-words">{purchase.description || "Compra con tarjeta"}</DialogDescription>
        </DialogHeader>
        <dl className="bg-muted grid grid-cols-3 gap-2 rounded-lg p-3 text-xs sm:text-sm">
          <div><dt>Compra</dt><dd className="font-semibold">{formatUSD(purchase.amount)}</dd></div>
          <div><dt>Pagos registrados</dt><dd className="font-semibold">{formatUSD(purchase.amount - remaining)}</dd></div>
          <div><dt>Pendiente de pagar</dt><dd className="font-semibold">{formatUSD(remaining)}</dd></div>
        </dl>
        {track?.staged && plans.length > 0 && (
          <div className="text-muted-foreground space-y-1 text-xs">
            <p>Programado: <strong>{formatUSD(remaining - unplanned)}</strong> · Sin programar: <strong>{formatUSD(unplanned)}</strong></p>
            {scheduledThroughToday > 0 && (
              <p>Cuotas con débito al patrimonio hasta hoy: <strong>{formatUSD(scheduledThroughToday)}</strong>. Siguen pendientes de pagar hasta que registres el pago.</p>
            )}
          </div>
        )}
        {dueOn && <p className="text-muted-foreground">Fecha de pago del corte · <time dateTime={dueOn}>{dueOn}</time></p>}
        {remaining > 0 && !track?.staged && (
          <ActionForm action={setPurchaseStaged} label="Activar seguimiento de abonos" onSuccess={() => router.refresh()}>
            <input type="hidden" name="card_id" value={cardId} />
            <input type="hidden" name="transaction_id" value={purchase.id} />
            <input type="hidden" name="staged" value="1" />
            <p className="text-muted-foreground">Activa el seguimiento para repartir el pago de esta compra en abonos.</p>
          </ActionForm>
        )}
        {remaining > 0 && track?.staged && (
          <>
            <div role="group" aria-label="Tipo de abono" className="flex flex-wrap gap-2">
              {([
                ["pay", "Registrar pago"],
                ["plan", "Programar abono"],
                ["apply", "Aplicar pago existente"],
              ] as const).map(([value, label]) => (
                <Button key={value} type="button" variant={mode === value ? "default" : "outline"} aria-pressed={mode === value} onClick={() => setMode(value)}>
                  {label}
                </Button>
              ))}
            </div>
            {canSubmit ? (
              <ActionForm
                key={mode}
                action={planning ? saveStagedPurchasePlan : applying ? applyExistingPurchasePayment : payTrackedPurchase}
                label={planning ? "Guardar calendario" : applying ? "Aplicar pago" : "Registrar abono"}
                onSuccess={finish}
              >
                <input type="hidden" name="card_id" value={cardId} />
                <input type="hidden" name="track_id" value={track.id} />
                {planning && dueOn ? <ScheduleFields max={max} firstDate={purchase.date > today ? purchase.date : today} dueOn={dueOn} /> : <label className="grid gap-1">
                  Importe
                  <MoneyInput name="amount" min={0.01} max={max} defaultValue={max} required />
                </label>}
                {applying ? (
                  <label className="grid gap-1">
                    Pago de la tarjeta
                    <select name="payment_id" className={field} defaultValue="" required>
                      <option value="" disabled>Elige un pago</option>
                      {payments.map((payment) => <option key={payment.id} value={payment.id}>{payment.date} · {formatUSD(payment.amount)}</option>)}
                    </select>
                  </label>
                ) : (
                  <>
                    {!planning && <label className="grid gap-1">
                      Fecha real del pago
                      <input type="date" name="date" min={purchase.date} max={today} defaultValue={today} className={field} required />
                    </label>}
                    <label className="grid gap-1">
                      Cuenta de origen
                      <select name="account_id" className={field} defaultValue="" required>
                        <option value="" disabled>Elige una cuenta</option>
                        {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                      </select>
                    </label>
                  </>
                )}
                {planning && <FixedStagedPaymentField />}
                <p className="text-muted-foreground text-xs">
                  {planning
                    ? "Al vencimiento del corte se incluye el saldo que siga pendiente."
                    : applying
                      ? "Se vincula un pago existente sin crear otro movimiento."
                      : "Crea un pago de tarjeta desde la cuenta elegida."}
                </p>
              </ActionForm>
            ) : (
              <p className="text-muted-foreground">
                {applying ? "No hay pagos de tarjeta registrados desde la fecha de compra."
                  : planning && !dueOn ? "Configura el corte y el día de pago de la tarjeta."
                    : planning && dueOn && dueOn < today ? "El corte ya venció. Puedes registrar o aplicar un pago."
                    : planning && max === 0 ? "Todo el saldo pendiente ya está programado."
                    : accounts.length === 0 ? "Necesitas una cuenta activa de efectivo, corriente o de ahorro."
                      : "Podrás registrar el pago a partir de la fecha de compra."}
              </p>
            )}
          </>
        )}
        {track?.staged && plans.length > 0 && (
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer font-medium">Abonos programados ({plans.length})</summary>
            <ul className="divide-y">
              {plans.map((plan) => (
                <li key={plan.id} className="space-y-2 py-3">
                  <p>{plan.planned_on} · {formatUSD(plan.amount)} · {accounts.find((account) => account.id === plan.account_id)?.name ?? "Cuenta de origen"}{plan.fixed ? " · Débito al patrimonio" : ""}</p>
                  {plan.automatic_transfer_id && <p className="text-muted-foreground text-sm">Transferencia registrada. Confirma el pago de la tarjeta cuando lo hagas desde la cuenta de destino.</p>}
                  {!plan.automatic_transfer_id && <div className="flex flex-wrap items-start gap-2">
                    <Button type="button" size="sm" variant="outline" aria-expanded={editingPlan === plan.id}
                      onClick={() => setEditingPlan(editingPlan === plan.id ? null : plan.id)}>
                      {editingPlan === plan.id ? "Cancelar edición" : "Editar abono"}
                    </Button>
                    <ActionForm action={saveStagedPurchasePlan} label="Eliminar abono"
                      confirm="Se quitará este abono del calendario. Los pagos ya registrados se conservan."
                      className="space-y-1" onSuccess={() => {
                        setEditingPlan((current) => current === plan.id ? null : current);
                        router.refresh();
                      }}>
                      <input type="hidden" name="card_id" value={cardId} />
                      <input type="hidden" name="track_id" value={track.id} />
                      <input type="hidden" name="id" value={plan.id} />
                      <input type="hidden" name="operation" value="remove" />
                    </ActionForm>
                  </div>}
                  {!plan.automatic_transfer_id && editingPlan === plan.id && (
                    <ActionForm action={saveStagedPurchasePlan} label="Guardar cambios"
                      className="space-y-3 rounded-lg border p-3"
                      onSuccess={() => {
                        setEditingPlan(null);
                        router.refresh();
                      }}>
                      <input type="hidden" name="card_id" value={cardId} />
                      <input type="hidden" name="track_id" value={track.id} />
                      <input type="hidden" name="id" value={plan.id} />
                      <label className="grid gap-1">
                        Fecha programada
                        <input type="date" name="date" min={purchase.date} max={dueOn ?? undefined}
                          defaultValue={plan.planned_on} className={field} required />
                      </label>
                      <label className="grid gap-1">
                        Importe programado
                        <MoneyInput name="amount" min={0.01} defaultValue={plan.amount} required />
                      </label>
                      <label className="grid gap-1">
                        Cuenta de origen
                        <select name="account_id" defaultValue={accounts.some((account) => account.id === plan.account_id) ? plan.account_id : ""} className={field} required>
                          <option value="" disabled>Elige una cuenta</option>
                          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                        </select>
                      </label>
                      <FixedStagedPaymentField fixed={plan.fixed} />
                    </ActionForm>
                  )}
                  {editingPlan !== plan.id && Number(plan.amount) <= remaining && purchase.date <= today && (
                    <ActionForm action={confirmStagedPurchasePlan} label="Confirmar pago real" onSuccess={finish}>
                      <input type="hidden" name="card_id" value={cardId} />
                      <input type="hidden" name="id" value={plan.id} />
                      <label className="grid gap-1">
                        Fecha real del pago
                        <input type="date" name="date" min={purchase.date} max={today} defaultValue={plan.planned_on <= today ? plan.planned_on : today} className={field} required />
                      </label>
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ScheduleFields({ max, firstDate, dueOn }: { max: number; firstDate: string; dueOn: string }) {
  const [amount, setAmount] = useState(max);
  const [date, setDate] = useState(firstDate);
  const [count, setCount] = useState(1);
  const [individualDates, setIndividualDates] = useState<Record<number, string>>({});
  const schedule = stagedSchedule(amount, count, date, dueOn);
  return (
    <div className="space-y-3">
      <label className="grid gap-1">
        Total a programar
        <MoneyInput name="amount" min={0.01} max={max} defaultValue={max} onChange={(event) => setAmount(event.target.valueAsNumber)} required />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          Número de abonos hasta el vencimiento
          <input type="number" name="installments" min={1} max={36} className={field} value={count || ""} onChange={(event) => {
            setCount(event.target.valueAsNumber);
            setIndividualDates({});
          }} required />
        </label>
        <label className="grid gap-1">
          {count > 1 ? "Inicio sugerido del plan" : "Fecha del abono"}
          <input type="date" name="date" min={firstDate} max={dueOn} className={field} value={date} onChange={(event) => {
            setDate(event.target.value);
            setIndividualDates({});
          }} required />
        </label>
      </div>
      {schedule.length > 1 && (
        <fieldset className="min-w-0 space-y-2 rounded-lg border px-3 pb-3">
          <legend className="px-1 font-medium">Fechas de los abonos</legend>
          <p className="text-muted-foreground text-xs">Puedes cambiar cada fecha sugerida hasta el {dueOn}.</p>
          <ol className="divide-y tabular-nums">
            {schedule.map((entry, index) => (
              <li key={index} className="py-2">
                <label className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-2">
                  <span>Abono {index + 1}</span>
                  <strong>{formatUSD(entry.amount)}</strong>
                  <input type="date" name="installment_date" min={firstDate} max={dueOn}
                    className={`${field} col-span-2`} value={individualDates[index] ?? entry.date} required
                    onChange={(event) => {
                      const value = event.target.value;
                      setIndividualDates((previous) => ({ ...previous, [index]: value }));
                    }} />
                </label>
              </li>
            ))}
          </ol>
          {Object.keys(individualDates).length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={() => setIndividualDates({})}>
              Restaurar fechas sugeridas
            </Button>
          )}
        </fieldset>
      )}
    </div>
  );
}
