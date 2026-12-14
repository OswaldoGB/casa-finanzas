"use client";

import { MoneyInput } from "@/components/ui/money-input";
import { ActionForm } from "@/features/projects/components/action-form";
import { formatUSD } from "@/lib/format";
import {
  applyExistingPurchasePayment,
  confirmStagedPurchasePlan,
  saveStagedPurchasePlan,
  setStagedPurchaseCut,
  setPurchaseStaged,
} from "../card-actions";
import type { TrackedPurchase, CardPaymentSummary } from "../queries";
import { AutomaticStagedPaymentField } from "./automatic-staged-payment-field";

const input =
  "border-input bg-background w-full rounded-lg border px-3 py-2 text-sm";

export function StagedPurchaseControls({
  cardId,
  track,
  remaining,
  accounts,
  payments,
  today,
  canTransact,
}: {
  cardId: string;
  track: TrackedPurchase;
  remaining: number;
  accounts: { id: string; name: string; type?: string }[];
  payments: CardPaymentSummary[];
  today: string;
  canTransact: boolean;
}) {
  const sources = accounts.filter(
    (account) =>
      !account.type || ["cash", "checking", "savings"].includes(account.type),
  );
  const future = track.plans.reduce(
    (sum, plan) => sum + Math.round(plan.amount * 100),
    0,
  );
  const unplanned = Math.max(0, Math.round(remaining * 100) - future) / 100;
  const soon = new Date(`${today}T00:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + 7);
  const late = track.plans.some((plan) => plan.planned_on > track.due.date);
  function fields(plan?: TrackedPurchase["plans"][number]) {
    return (
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="grid gap-1 text-sm">
          Fecha programada
          <input
            className={input}
            name="date"
            type="date"
            min={track.date}
            max={track.due.date}
            defaultValue={plan?.planned_on ?? today}
            required
          />
        </label>
        <label className="grid gap-1 text-sm">
          Importe
          <MoneyInput
            name="amount"
            min={0.01}
            max={unplanned + (plan?.amount ?? 0)}
            defaultValue={plan?.amount ?? unplanned}
            required
          />
        </label>
        <label className="grid gap-1 text-sm">
          Pagar desde
          <select
            className={input}
            name="account_id"
            defaultValue={plan?.account_id ?? ""}
            required
          >
            <option value="">Elige una cuenta</option>
            {sources.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </label>
      </div>
    );
  }

  return (
    <div className="space-y-3 border-t pt-3">
      {track.staged && (
        <div className="bg-primary/10 rounded-xl p-3 text-sm">
          <p className="font-medium">
            Staged · {track.due.bank ? "Pago del banco" : "Pago estimado"}{" "}
            {track.due.date}
          </p>
          <p className="text-muted-foreground">
            Corte {track.due.close} · Programado {formatUSD(future / 100)}
          </p>
          {track.due.settled && (
            <p className="text-success">Corte saldado según el banco.</p>
          )}
          {!track.due.settled && remaining > 0 && track.due.date <= today && (
            <p className="text-warning">
              Fecha de pago alcanzada · {formatUSD(remaining)} por cubrir
            </p>
          )}
          {!track.due.settled && remaining > 0 &&
            track.due.date > today &&
            track.due.date <= soon.toISOString().slice(0, 10) && (
              <p className="text-warning">
                Pago próximo · {formatUSD(remaining)} por cubrir
              </p>
            )}
          {!track.due.settled && remaining > 0 && late && (
            <p className="text-warning">
              Hay abonos programados después de la fecha de pago.
            </p>
          )}
        </div>
      )}
      {track.staged && canTransact && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Ajustar corte de la compra</summary>
          <ActionForm action={setStagedPurchaseCut} label="Guardar corte" className="mt-2 grid gap-2">
            <input type="hidden" name="card_id" value={cardId} />
            <input type="hidden" name="track_id" value={track.id} />
            <label className="grid gap-1 text-sm">
              Fecha de corte según el banco
              <input key={track.assignedClose} type="date" name="closes_on" min={track.date} defaultValue={track.assignedClose ?? ""} className={input} />
            </label>
            <p className="text-muted-foreground text-xs">Deja la fecha vacía para volver al corte estimado.</p>
          </ActionForm>
        </details>
      )}
      {canTransact && (
        <ActionForm
          action={setPurchaseStaged}
          label={track.staged ? "Salir de staged" : "Dejar staged"}
          className="space-y-2"
        >
          <input type="hidden" name="card_id" value={cardId} />
          <input
            type="hidden"
            name="transaction_id"
            value={track.transactionId}
          />
          <input type="hidden" name="staged" value={track.staged ? "0" : "1"} />
        </ActionForm>
      )}
      {track.staged && canTransact && payments.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Aplicar un pago ya registrado
          </summary>
          <ActionForm
            action={applyExistingPurchasePayment}
            label="Aplicar pago"
            className="mt-2 grid gap-2"
          >
            <input type="hidden" name="card_id" value={cardId} />
            <input type="hidden" name="track_id" value={track.id} />
            <label className="grid gap-1 text-sm">
              Pago de tarjeta
              <select
                name="payment_id"
                className={input}
                defaultValue=""
                required
              >
                <option value="">Seleccionar pago</option>
                {payments
                  .filter((payment) => payment.date >= track.date)
                  .map((payment) => {
                    const previous = track.applied.find(
                      (line) => line.paymentId === payment.id,
                    );
                    return (
                      <option key={payment.id} value={payment.id}>
                        {payment.date} · {formatUSD(payment.amount)}
                        {previous
                          ? ` · Aplicado a esta compra ${formatUSD(previous.amount)}`
                          : ""}
                      </option>
                    );
                  })}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Cuánto aplicar
              <MoneyInput
                name="amount"
                min={0.01}
                defaultValue={remaining || undefined}
                required
              />
            </label>
          </ActionForm>
        </details>
      )}
      {track.staged && track.plans.length > 0 && (
        <details open>
          <summary className="cursor-pointer text-sm font-medium">
            Abonos programados
          </summary>
          <ul className="mt-2 divide-y">
            {track.plans.map((plan) => (
              <li key={plan.id} className="space-y-2 py-3 text-sm">
                <p className="font-medium">
                  {plan.planned_on} · {formatUSD(plan.amount)} ·{" "}
                  {sources.find((a) => a.id === plan.account_id)?.name ??
                    "Cuenta de origen"}{plan.automatic_by ? " · Registro automático" : plan.fixed ? " · Débito al patrimonio" : ""}
                </p>
                {plan.automatic_error && <p role="status" className="text-warning text-sm">{plan.automatic_error}</p>}
                {plan.automatic_transfer_id && <p className="text-muted-foreground">Transferencia registrada. Confirma el pago real desde la cuenta de destino.</p>}
                {canTransact && (
                  <>
                    {plan.amount <= remaining && (
                      <ActionForm
                        action={confirmStagedPurchasePlan}
                        label="Confirmar pago real"
                        className="space-y-2"
                      >
                        <input type="hidden" name="id" value={plan.id} />
                        <input type="hidden" name="card_id" value={cardId} />
                        <label className="grid gap-1">
                          Fecha real
                          <input
                            className={input}
                            name="date"
                            type="date"
                            min={track.date}
                            max={today}
                            defaultValue={
                              plan.planned_on <= today ? plan.planned_on : today
                            }
                            required
                          />
                        </label>
                      </ActionForm>
                    )}
                    {!plan.automatic_transfer_id && <><details>
                      <summary className="text-primary cursor-pointer">
                        Editar fecha o importe
                      </summary>
                      <ActionForm
                        action={saveStagedPurchasePlan}
                        label="Guardar cambios"
                        className="mt-2 space-y-2"
                      >
                        <input type="hidden" name="id" value={plan.id} />
                        <input type="hidden" name="track_id" value={track.id} />
                        <input type="hidden" name="card_id" value={cardId} />
                        {fields(plan)}
                        <AutomaticStagedPaymentField accounts={sources} destination={plan.automatic_to} />
                      </ActionForm>
                    </details>
                    <ActionForm
                      action={saveStagedPurchasePlan}
                      label="Quitar del calendario"
                      className="space-y-2"
                    >
                      <input type="hidden" name="operation" value="remove" />
                      <input type="hidden" name="id" value={plan.id} />
                      <input type="hidden" name="track_id" value={track.id} />
                      <input type="hidden" name="card_id" value={cardId} />
                    </ActionForm>
                    </>}
                  </>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {track.staged && canTransact && unplanned > 0 && sources.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Programar abono
          </summary>
          <ActionForm
            action={saveStagedPurchasePlan}
            label="Guardar abono programado"
            className="mt-2 space-y-2"
          >
            <input type="hidden" name="track_id" value={track.id} />
            <input type="hidden" name="card_id" value={cardId} />
            {fields()}
            <AutomaticStagedPaymentField accounts={sources} />
          </ActionForm>
        </details>
      )}
    </div>
  );
}
