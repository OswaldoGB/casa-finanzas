"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { MoneyInput } from "@/components/ui/money-input";
import { ActionForm } from "@/features/projects/components/action-form";
import { formatUSD } from "@/lib/format";
import { applyExistingPurchasePayment, confirmStagedPurchasePlan, payTrackedPurchase, saveStagedPurchasePlan, setPurchaseStaged } from "../card-actions";
import { purchasePaymentBalance } from "../purchase-payment-balance";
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
  const { track, plans, paid, payments } = options;
  const { remaining, unplanned } = purchasePaymentBalance(purchase.amount, paid, plans.map((plan) => plan.amount));
  const planning = mode === "plan";
  const applying = mode === "apply";
  const max = planning ? unplanned : remaining;
  const canSubmit = max > 0 && (applying ? payments.length > 0 : accounts.length > 0)
    && (mode !== "pay" || purchase.date <= today);

  function finish() {
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" onClick={() => setMode("pay")}>
          <Wallet aria-hidden />
          {remaining > 0 ? "Abonar a esta compra" : "Ver estado de abonos"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto overscroll-contain sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>Abonos de la compra</DialogTitle>
          <DialogDescription className="break-words">{purchase.description || "Compra con tarjeta"}</DialogDescription>
        </DialogHeader>
        <dl className="bg-muted grid grid-cols-3 gap-2 rounded-lg p-3 text-xs sm:text-sm">
          <div><dt>Compra</dt><dd className="font-semibold">{formatUSD(purchase.amount)}</dd></div>
          <div><dt>Abonado</dt><dd className="font-semibold">{formatUSD(purchase.amount - remaining)}</dd></div>
          <div><dt>Pendiente</dt><dd className="font-semibold">{formatUSD(remaining)}</dd></div>
        </dl>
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
                label={planning ? "Guardar abono programado" : applying ? "Aplicar pago" : "Registrar abono"}
                onSuccess={finish}
              >
                <input type="hidden" name="card_id" value={cardId} />
                <input type="hidden" name="track_id" value={track.id} />
                <label className="grid gap-1">
                  Importe
                  <MoneyInput name="amount" min={0.01} max={max} defaultValue={max} required />
                </label>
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
                    <label className="grid gap-1">
                      {planning ? "Fecha programada" : "Fecha real del pago"}
                      <input type="date" name="date" min={purchase.date} max={planning ? undefined : today} defaultValue={purchase.date > today ? purchase.date : today} className={field} required />
                    </label>
                    <label className="grid gap-1">
                      Cuenta de origen
                      <select name="account_id" className={field} defaultValue="" required>
                        <option value="" disabled>Elige una cuenta</option>
                        {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                      </select>
                    </label>
                  </>
                )}
                <p className="text-muted-foreground text-xs">
                  {planning
                    ? "Aparecerá en Proyecciones. Confirma el pago cuando lo hagas."
                    : applying
                      ? "Se vincula un pago existente sin crear otro movimiento."
                      : "Crea un pago de tarjeta desde la cuenta elegida."}
                </p>
              </ActionForm>
            ) : (
              <p className="text-muted-foreground">
                {applying ? "No hay pagos de tarjeta registrados desde la fecha de compra."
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
                  <p>{plan.planned_on} · {formatUSD(plan.amount)} · {accounts.find((account) => account.id === plan.account_id)?.name ?? "Cuenta de origen"}</p>
                  {Number(plan.amount) <= remaining && purchase.date <= today && (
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
