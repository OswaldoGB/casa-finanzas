"use client";

import { LoanPurchasePicker } from "./loan-purchase-picker";
import { formatUSD } from "@/lib/format";
import type { LoanItem } from "../queries";
import { toast } from "sonner";
import { CircleCheck } from "lucide-react";
import { MoneyInput } from "@/components/ui/money-input";

import { useActionState, useId, useRef, useState } from "react";
import { useConfirmedAction } from "@/components/ui/use-confirmed-action";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormSelect } from "@/components/ui/form-select";
import type { FormState } from "@/features/auth/schemas";
import {
  createLoan,
  deleteLoan,
  payDebt,
  repayLoan,
  saveDebt,
  updateLoan,
  writeOffLoan,
} from "../actions";
import type { Loan, LoanPerson } from "../schemas";
import { PersonAvatar } from "./person-form";
import { useCloseOnSuccess } from "./new-loan-dialog";
const field =
  "border-input bg-background h-11 w-full rounded-lg border px-3 text-sm";
const button =
  "bg-primary text-primary-foreground h-11 rounded-lg px-4 text-sm font-medium disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-ring";
function Feedback({ state }: { state: FormState }) {
  return (
    <>
      {state?.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-income text-sm">
          {state.ok}
        </p>
      )}
    </>
  );
}
function MoneyDateAccount({
  prefix,
  today,
  accounts,
  max,
  showAmount = true,
  accountLabel = "Cuenta",
}: {
  prefix: string;
  today: string;
  accounts: { id: string; name: string; type?: string }[];
  max?: number;
  showAmount?: boolean;
  accountLabel?: string;
}) {
  const amount = useRef<HTMLInputElement>(null);
  return (
    <>
      {showAmount && (
        <div className="grid gap-1.5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={`${prefix}-amount`}>Monto (USD)</label>
            {max !== undefined && max > 0 && (
              <button type="button" className="text-primary hover:bg-muted rounded-md border px-2 py-1 text-xs font-medium"
                onClick={() => { if (amount.current) amount.current.value = max.toFixed(2); }}>
                Saldar 100%
              </button>
            )}
          </div>
          <MoneyInput
            ref={amount}
            id={`${prefix}-amount`}
            name="amount"
            type="number"
            min="0.01"
            max={max ?? 999999999999.99}
            step="0.01"
            inputMode="decimal"
            required
            className={field}
          />
        </div>
      )}
      <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-date`}>
        Fecha
        <input
          id={`${prefix}-date`}
          name="date"
          type="date"
          defaultValue={today}
          required
          className={field}
        />
      </label>
      <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-account`}>
        {accountLabel}
        <select
          id={`${prefix}-account`}
          name="account_id"
          defaultValue=""
          required
          className={field}
        >
          <option value="" disabled>
            Selecciona una cuenta
          </option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {a.type === "credit_card" ? " · Tarjeta de crédito" : ""}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
function LoanPersonField({
  people,
  name,
}: {
  people: LoanPerson[];
  name: "debtor" | "creditor";
}) {
  const id = useId();
  const [selected, setSelected] = useState("");
  const person = people.find((entry) => entry.id === selected);
  const label =
    name === "debtor" ? "Persona a quien prestas" : "¿A quién le debes?";
  return (
    <div className="grid gap-2">
      {people.length > 0 && (
        <>
          <label htmlFor={id} className="text-sm">
            {label}
          </label>
          <FormSelect
            id={id}
            name="person_id"
            value={selected}
            onValueChange={setSelected}
            placeholder="Elige una persona"
            options={[
              ...people.map(({ id, name, emoji, color }) => ({
                value: id,
                label: name,
                leading: <PersonAvatar emoji={emoji} color={color} />,
              })),
              { value: "manual", label: "Escribir nombre sin vincular" },
            ]}
          />
        </>
      )}
      {person ? (
        <input type="hidden" name={name} value={person.name} />
      ) : (
        <label className="grid gap-1.5 text-sm">
          {people.length ? "Nombre sin vincular" : label}
          <input name={name} maxLength={100} required className={field} />
        </label>
      )}
    </div>
  );
}

export function CreateLoanForm({
  today,
  sourceAccounts,
  people,
}: {
  today: string;
  sourceAccounts: { id: string; name: string; type: string }[];
  people: LoanPerson[];
}) {
  const [state, action, pending] = useConfirmedAction(createLoan, undefined);
  useCloseOnSuccess(state);
  const [linked, setLinked] = useState(false);
  return (
    <form action={action} className="grid gap-4">
      <LoanPersonField people={people} name="debtor" />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={linked}
          onChange={(event) => setLinked(event.target.checked)}
        />
        Vincular compras registradas
      </label>
      {linked ? (
        <>
          <LoanPurchasePicker />
          <label className="grid gap-1.5 text-sm">
            Fecha del préstamo
            <input
              type="date"
              name="date"
              required
              defaultValue={today}
              className={field}
            />
          </label>
        </>
      ) : (
        <>
          <MoneyDateAccount
            prefix="new-loan"
            today={today}
            accounts={sourceAccounts}
            accountLabel="Cuenta o tarjeta desde la que prestaste"
          />
          <label className="grid gap-1.5 text-sm" htmlFor="loan-effect">
            ¿Cómo debe afectar el saldo?
            <select
              id="loan-effect"
              name="balance_effect"
              defaultValue="record_now"
              className={field}
            >
              <option value="record_now">Registrar la salida ahora</option>
              <option value="already_recorded">
                Ya estaba incluido en el saldo actual
              </option>
            </select>
          </label>
        </>
      )}
      <label className="grid gap-1.5 text-sm" htmlFor="loan-expected">
        Fecha esperada de pago (opcional)
        <input
          id="loan-expected"
          name="expected_payment_date"
          type="date"
          className={field}
        />
      </label>
      <label className="grid gap-1.5 text-sm" htmlFor="loan-notes">
        Notas
        <textarea
          id="loan-notes"
          name="notes"
          maxLength={2000}
          className={`${field} h-20 py-2`}
        />
      </label>
      <p className="text-muted-foreground text-xs">
        {linked
          ? "El gasto ya está registrado. El préstamo solo agrega el saldo por cobrar."
          : "Si ya estaba incluido, se conserva como préstamo por cobrar sin volver a cambiar el saldo."}
      </p>
      <Feedback state={state} />
      <button
        className={button}
        disabled={pending || (!linked && !sourceAccounts.length)}
      >
        {pending ? "Registrando…" : "Registrar préstamo"}
      </button>
    </form>
  );
}
export function RepayLoanForm({
  loan,
  today,
  accounts,
  items,
  references = false,
}: {
  loan: Loan;
  items: LoanItem[];
  references?: boolean;
  today: string;
  accounts: { id: string; name: string }[];
}) {
  const [payments, setPayments] = useState<Record<string, string>>({});
  const [state, action, pending] = useActionState(
    async (previous: FormState, form: FormData) => {
      const scroll = window.scrollY;
      const result = await repayLoan(previous, form);
      if (result?.ok) {
        setPayments({});
        toast.success(result.ok, { icon: <CircleCheck className="size-5" aria-hidden /> });
        if (result.ok === "Préstamo saldado.") requestAnimationFrame(() => window.scrollTo({ top: scroll, behavior: "instant" }));
      }
      return result;
    },
    undefined,
  );
  const pendingCents = Math.round(loan.pending * 100);
  const itemPending = items.reduce((sum, item) => sum + item.pendingCents, 0);
  function fillItemPayments() {
    let remaining = pendingCents;
    const filled: Record<string, string> = {};
    for (const item of items) {
      const cents = Math.min(item.pendingCents, remaining);
      if (cents > 0) filled[item.id] = (cents / 100).toFixed(2);
      remaining -= cents;
    }
    setPayments(filled);
  }
  const entries = items
    .map((item) => ({
      loan_item_id: item.id,
      amount_cents: Math.round(Number(payments[item.id] || 0) * 100),
    }))
    .filter((item) => item.amount_cents > 0);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={loan.id} />
      {references && <input type="hidden" name="reference_items" value="1" />}
      {items.length > 0 && (
        <fieldset className="space-y-2 rounded-xl border p-3">
          <legend className="px-1 text-sm">Ítems a abonar</legend>
          {itemPending > 0 && pendingCents > 0 && (
            <button type="button" onClick={fillItemPayments} className="text-primary hover:bg-muted rounded-md border px-2 py-1 text-xs font-medium">
              {itemPending >= pendingCents ? "Saldar 100%" : "Saldar ítems"}
            </button>
          )}
          <input
            type="hidden"
            name="selected_repayments"
            value={JSON.stringify(entries)}
          />
          {items
            .filter((item) => item.pendingCents > 0)
            .map((item) => (
              <div
                key={item.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 rounded-lg border p-2"
              >
                <label className="grid min-w-0 gap-1 text-sm">
                  {item.name} · Pendiente {formatUSD(item.pendingCents / 100)}
                  <MoneyInput
                    value={payments[item.id] ?? ""}
                    min={0}
                    max={item.pendingCents / 100}
                    step="0.01"
                    className={field}
                    onChange={(event) =>
                      setPayments((current) => ({
                        ...current,
                        [item.id]: event.target.value,
                      }))
                    }
                  />
                </label>
                <button
                  type="button"
                  className="hover:bg-accent rounded-lg border px-2 py-2 text-xs"
                  onClick={() =>
                    setPayments((current) => ({
                      ...current,
                      [item.id]: (item.pendingCents / 100).toFixed(2),
                    }))
                  }
                >
                  Saldar ítem
                </button>
              </div>
            ))}
          <p className="text-sm font-medium">
            Total ·{" "}
            {formatUSD(
              entries.reduce((sum, item) => sum + item.amount_cents, 0) / 100,
            )}
          </p>
        </fieldset>
      )}
      <MoneyDateAccount
        showAmount={items.length === 0}
        prefix={loan.id}
        today={today}
        accounts={accounts}
        max={loan.pending}
        accountLabel="Cuenta donde recibiste el dinero"
      />
      <p className="text-muted-foreground text-xs">
        El abono entra en la cuenta elegida. No cuenta como ingreso.
      </p>
      <Feedback state={state?.error || state?.fieldErrors ? state : undefined} />
      <button
        className={button}
        disabled={
          pending || !accounts.length || (items.length > 0 && !entries.length)
        }
      >
        {pending ? "Registrando…" : "Registrar abono"}
      </button>
    </form>
  );
}
export function EditLoanForm({
  loan,
  accounts,
  linked = false,
}: {
  loan: Loan;
  linked?: boolean;
  accounts: { id: string; name: string; type: string }[];
}) {
  const [state, action, pending] = useConfirmedAction(updateLoan, undefined);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={loan.id} />
      <label
        className="grid gap-1.5 text-sm"
        htmlFor={`edit-${loan.id}-debtor`}
      >
        Persona a quien prestas
        <input
          id={`edit-${loan.id}-debtor`}
          name="debtor"
          defaultValue={loan.debtor}
          maxLength={100}
          required
          className={field}
        />
      </label>
      <label
        className="grid gap-1.5 text-sm"
        htmlFor={`edit-${loan.id}-amount`}
      >
        Monto prestado (USD)
        <MoneyInput
          id={`edit-${loan.id}-amount`}
          name="amount"
          type="number"
          min={loan.recovered || 0.01}
          step="0.01"
          inputMode="decimal"
          defaultValue={loan.amount}
          readOnly={linked}
          required
          className={field}
        />
      </label>
      <label className="grid gap-1.5 text-sm" htmlFor={`edit-${loan.id}-date`}>
        Fecha del préstamo
        <input
          id={`edit-${loan.id}-date`}
          name="date"
          type="date"
          defaultValue={loan.date}
          required
          className={field}
        />
      </label>
      <label
        className="grid gap-1.5 text-sm"
        htmlFor={`edit-${loan.id}-expected`}
      >
        Fecha esperada de pago (opcional)
        <input
          id={`edit-${loan.id}-expected`}
          name="expected_payment_date"
          type="date"
          defaultValue={loan.expected_payment_date ?? ""}
          className={field}
        />
      </label>
      {linked ? (
        <>
          <input
            type="hidden"
            name="account_id"
            value={loan.source_account_id ?? ""}
          />
          <input type="hidden" name="balance_effect" value="already_recorded" />
          <p className="text-muted-foreground text-xs">
            El origen y el monto vienen de las compras vinculadas.
          </p>
        </>
      ) : (
        <>
          <label className="grid gap-1.5 text-sm">
            Cuenta o tarjeta de origen
            <select
              name="account_id"
              required
              defaultValue={loan.source_account_id ?? ""}
              className={field}
            >
              <option value="" disabled>
                Selecciona una cuenta
              </option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                  {account.type === "credit_card"
                    ? " · Tarjeta de crédito"
                    : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm">
            Estado del saldo al prestar
            <select
              name="balance_effect"
              defaultValue={
                loan.already_recorded ? "already_recorded" : "record_now"
              }
              className={field}
            >
              <option value="record_now">
                La salida debe afectar el saldo
              </option>
              <option value="already_recorded">
                La salida ya estaba incluida en el saldo
              </option>
            </select>
          </label>
        </>
      )}
      <label className="grid gap-1.5 text-sm" htmlFor={`edit-${loan.id}-notes`}>
        Notas
        <textarea
          id={`edit-${loan.id}-notes`}
          name="notes"
          defaultValue={loan.notes ?? ""}
          maxLength={2000}
          className={`${field} h-20 py-2`}
        />
      </label>
      <p className="text-muted-foreground text-xs">
        Los abonos registrados se conservan. El monto no puede ser menor que lo
        ya recuperado ({loan.recovered.toFixed(2)} USD).
      </p>
      <Feedback state={state} />
      <button className={button} disabled={pending || !accounts.length}>
        {pending ? "Guardando…" : "Guardar cambios"}
      </button>
    </form>
  );
}
export function DeleteLoanForm({ loan }: { loan: Loan }) {
  const formId = `delete-loan-${loan.id}`;
  const [state, action, pending] = useActionState(
    async (previous: FormState, form: FormData) => {
      const result = await deleteLoan(previous, form);
      if (result?.ok) toast.success(result.ok);
      return result;
    },
    undefined,
  );

  return (
    <form id={formId} action={action} className="mt-2">
      <input type="hidden" name="id" value={loan.id} />
      <ConfirmDialog
        title={`¿Eliminar el registro de ${loan.debtor}?`}
        description="Se borrarán sus movimientos y abonos, se recalcularán los saldos y se liberarán los ítems asignados. Las compras originales se conservan."
        confirmLabel="Eliminar definitivamente"
        trigger={
          <button
            type="button"
            disabled={pending}
            className="text-destructive min-h-11 text-sm underline"
          >
            {pending
              ? "Eliminando…"
              : loan.direction === "borrowed"
                ? "Eliminar deuda"
                : "Eliminar préstamo"}
          </button>
        }
        actionProps={{ type: "submit", form: formId, disabled: pending }}
      />
      {state?.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function WriteOffLoanForm({ loan }: { loan: Loan }) {
  const [state, action, pending] = useConfirmedAction(writeOffLoan, undefined);
  return (
    <form
      id={`write-off-loan-${loan.id}`}
      action={action}
      className="mt-4 space-y-2"
    >
      <input type="hidden" name="id" value={loan.id} />
      <ConfirmDialog
        title={`¿Cerrar el préstamo a ${loan.debtor} como incobrable?`}
        description="Lo pendiente dejará de sumar al patrimonio y no se creará un gasto."
        confirmLabel="Cerrar préstamo"
        trigger={
          <button
            type="button"
            disabled={pending}
            className="text-destructive min-h-11 text-sm underline"
          >
            {pending ? "Cerrando…" : "Cerrar como incobrable"}
          </button>
        }
        actionProps={{
          type: "submit",
          form: `write-off-loan-${loan.id}`,
          disabled: pending,
        }}
      />
      <Feedback state={state} />
    </form>
  );
}

/** Deuda que debo: a quién, cuánto y para cuándo. No mueve dinero al guardarla. */
export function DebtForm({
  today,
  debt,
  people = [],
}: {
  today: string;
  debt?: Loan;
  people?: LoanPerson[];
}) {
  const [state, action, pending] = useConfirmedAction(saveDebt, undefined);
  useCloseOnSuccess(state);
  const prefix = debt?.id ?? "new-debt";
  return (
    <form action={action} className="grid gap-3">
      {debt && <input type="hidden" name="id" value={debt.id} />}
      {debt ? (
        <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-creditor`}>
          ¿A quién le debes?
          <input
            id={`${prefix}-creditor`}
            name="creditor"
            required
            maxLength={100}
            defaultValue={debt.debtor}
            placeholder="Mi hermano"
            className={field}
          />
        </label>
      ) : (
        <LoanPersonField people={people} name="creditor" />
      )}
      <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-amount`}>
        ¿Cuánto? (USD)
        <MoneyInput
          id={`${prefix}-amount`}
          name="amount"
          type="number"
          min="0.01"
          step="0.01"
          inputMode="decimal"
          required
          defaultValue={debt?.amount}
          className={field}
        />
      </label>
      <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-date`}>
        Fecha
        <input
          id={`${prefix}-date`}
          name="date"
          type="date"
          required
          defaultValue={debt?.date ?? today}
          className={field}
        />
      </label>
      <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-expected`}>
        ¿Para cuándo quieres terminar de pagar? (opcional)
        <input
          id={`${prefix}-expected`}
          name="expected_payment_date"
          type="date"
          defaultValue={debt?.expected_payment_date ?? ""}
          className={field}
        />
      </label>
      <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-notes`}>
        Nota (opcional)
        <input
          id={`${prefix}-notes`}
          name="notes"
          maxLength={2000}
          defaultValue={debt?.notes ?? ""}
          placeholder="Entrada del concierto"
          className={field}
        />
      </label>
      <p className="text-muted-foreground text-xs">
        Solo lleva la cuenta de lo que debes; no cuenta como gasto ni mueve tus
        saldos. Cada abono sí sale de la cuenta que elijas.
      </p>
      <Feedback state={state} />
      <button className={button} disabled={pending}>
        {pending ? "Guardando…" : debt ? "Guardar cambios" : "Registrar deuda"}
      </button>
    </form>
  );
}

export function PayDebtForm({
  debt,
  today,
  accounts,
}: {
  debt: Loan;
  today: string;
  accounts: { id: string; name: string; type?: string }[];
}) {
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const scroll = window.scrollY;
    const result = await payDebt(previous, form);
    if (result?.ok) {
      toast.success(result.ok, { icon: <CircleCheck className="size-5" aria-hidden /> });
      if (result.ok === "Deuda saldada.") requestAnimationFrame(() => window.scrollTo({ top: scroll, behavior: "instant" }));
    }
    return result;
  }, undefined);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={debt.id} />
      <MoneyDateAccount
        prefix={`pay-${debt.id}`}
        today={today}
        accounts={accounts}
        max={debt.pending}
        accountLabel="¿De qué cuenta sale el abono?"
      />
      <Feedback state={state?.error || state?.fieldErrors ? state : undefined} />
      <button className={button} disabled={pending}>
        {pending ? "Guardando…" : "Registrar abono"}
      </button>
    </form>
  );
}
