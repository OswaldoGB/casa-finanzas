"use client";
import { useConfirmedAction } from "@/components/ui/use-confirmed-action";

import { MoneyInput } from "@/components/ui/money-input";

import { startTransition, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { FormState } from "@/features/auth/schemas";
import {
  saveGoal,
  operateGoal,
  deleteGoal,
  restartProvision,
  redeemGoalExpense,
  searchExpenses,
  type ExpenseOption,
} from "../actions";
import { ProvisionScheduleFields } from "./income-provision-panel";
import type { getSavings } from "../queries";
import type { SavingsGoal } from "../schemas";
import { formatUSD } from "@/lib/format";
const field =
  "border-input bg-background h-11 w-full rounded-lg border px-3 text-sm";
const button =
  "bg-primary text-primary-foreground h-11 rounded-lg px-4 text-sm font-medium disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-ring";
const provisionTemplates = {
  groceries: { name: "Súper del mes", cadence: "mensual", icon: "house", color: "#0891b2" },
  emergency: { name: "Emergencias", cadence: "", icon: "shield", color: "#16a34a" },
  pickup: { name: "Mantenimiento del pickup", cadence: "", icon: "car", color: "#ea580c" },
} as const;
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
export function GoalForm({
  goal,
  accounts,
  today,
  fixedType,
  scheduleData,
  onSaved,
}: {
  goal?: SavingsGoal;
  accounts: { id: string; name: string }[];
  today: string;
  fixedType?: SavingsGoal["type"];
  scheduleData?: Pick<Awaited<ReturnType<typeof getSavings>>, "incomeRules" | "provisionAvailable">;
  onSaved?: () => void;
}) {
  const [state, action, pending] = useConfirmedAction(saveGoal, undefined);
  useEffect(() => {
    if (state?.error) toast.error(state.error);
    if (state?.ok) onSaved?.();
  }, [state, onSaved]);
  const [type, setType] = useState(goal?.type ?? fixedType ?? "goal");
  const [cadence, setCadence] = useState<string>(goal?.cadence ?? (goal || scheduleData ? "" : "quincenal"));
  const [name, setName] = useState(goal?.name ?? "");
  const [color, setColor] = useState(goal?.color ?? "#10b981");
  const [icon, setIcon] = useState(goal?.icon ?? "piggy-bank");
  const [monthlyMode, setMonthlyMode] = useState(goal?.monthly_cycle_mode ?? "");
  const [account, setAccount] = useState(goal?.account_id ?? "");
  const [target, setTarget] = useState(String(goal?.target_amount ?? ""));
  const [targetDate, setTargetDate] = useState(goal?.target_date ?? "");
  const [uncapped, setUncapped] = useState(false);
  const scheduled = type === "provision" && cadence !== "";
  const prefix = goal?.id ?? "new-goal";
  const choices =
    goal?.account_id && !accounts.some((a) => a.id === goal.account_id)
      ? [
          ...accounts,
          { id: goal.account_id, name: "Cuenta vinculada archivada" },
        ]
      : accounts;
  return (
    <form
      action={action}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const form = new FormData(event.currentTarget);
        startTransition(() => action(form));
      }}
      className="grid gap-3"
    >
      {goal && <input type="hidden" name="id" value={goal.id} />}
      {!goal && fixedType !== "goal" && (
        <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-template`}>
          Plantilla de provisión (opcional)
          <select id={`${prefix}-template`} className={field} defaultValue=""
            onChange={(event) => {
              const template = provisionTemplates[event.target.value as keyof typeof provisionTemplates];
              if (!template) return;
              setType("provision");
              setName(template.name);
              setCadence(template.cadence);
              setIcon(template.icon);
              setColor(template.color);
              setMonthlyMode(template.cadence === "mensual" ? "carry" : "");
            }}>
            <option value="">Configurar por mi cuenta</option>
            {Object.entries(provisionTemplates).map(([id, template]) => (
              <option key={id} value={id}>{template.name}</option>
            ))}
          </select>
        </label>
      )}
      <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-name`}>
        Nombre
        <input
          id={`${prefix}-name`}
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={100}
          className={field}
        />
      </label>
      {fixedType ? <input type="hidden" name="type" value={fixedType} /> : <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-type`}>
        Tipo
        <select
          id={`${prefix}-type`}
          name="type"
          value={type}
          onChange={(e) => setType(e.target.value as typeof type)}
          className={field}
        >
          <option value="goal">Meta de ahorro (viaje, carro…)</option>
          <option value="provision">Reserva para una compra que se repite</option>
        </select>
      </label>}
      {type === "provision" && (
        <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-cadence`}>
          Frecuencia prevista de la provisión
          <select
            id={`${prefix}-cadence`}
            name="cadence"
            value={cadence}
            onChange={(e) => setCadence(e.target.value)}
            className={field}
          >
            <option value="quincenal">Cada quincena (15 y fin de mes)</option>
            <option value="mensual">Cada mes (fin de mes)</option>
            <option value="">Sin calendario, cuando yo quiera</option>
          </select>
          <span className="text-muted-foreground text-xs">
            {scheduleData ? "Calendario para sugerir aportes. Configura los aportes recurrentes abajo." : "Para apartar automáticamente, configura una regla en Provisiones."}
          </span>
        </label>
      )}
      {type === "provision" && cadence === "mensual" && targetDate && (
        <label className="grid gap-1.5 text-sm">
          Sobrante al empezar otro mes
          <select name="monthly_cycle_mode" className={field} value={monthlyMode}
            onChange={(event) => setMonthlyMode(event.target.value as typeof monthlyMode)}>
            <option value="">Reiniciar manualmente</option>
            <option value="carry">Conservarlo en la provisión</option>
            <option value="release">Devolverlo al saldo libre</option>
          </select>
        </label>
      )}
      <input type="hidden" name="cycle_start" value={goal?.cycle_start ?? today} />
      {!uncapped && <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-target`}>
        Objetivo (USD)
        <MoneyInput
          id={`${prefix}-target`}
          name="target_amount"
          type="number"
          min="0.01"
          max="999999999999.99"
          step="0.01"
          inputMode="decimal"
          required
          value={target}
          onChange={(event) => setTarget(event.target.value)}
          className={field}
        />
      </label>}
      <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-date`}>
        {scheduled ? "¿Para cuándo lo vas a necesitar? (opcional)" : "Fecha objetivo (opcional)"}
        <input
          id={`${prefix}-date`}
          name="target_date"
          type="date"
          min={scheduled ? today : undefined}
          value={targetDate}
          onChange={(event) => setTargetDate(event.target.value)}
          className={field}
        />
      </label>
      <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-account`}>
        Dónde apartas el dinero
        <select
          id={`${prefix}-account`}
          name="account_id"
          value={account}
          onChange={(event) => {
            setAccount(event.target.value);
            setUncapped(false);
          }}
          className={field}
        >
          <option value="">Apartado virtual</option>
          {choices.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-muted-foreground text-xs">
        La cuenta y el tipo quedan fijos al registrar movimientos. Un apartado
        virtual no mueve dinero entre cuentas.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-color`}>
          Color
          <input
            id={`${prefix}-color`}
            name="color"
            type="color"
            value={color}
            onChange={(event) => setColor(event.target.value)}
            className={field}
          />
        </label>
        <label className="grid gap-1.5 text-sm" htmlFor={`${prefix}-icon`}>
          Ícono
          <select
            id={`${prefix}-icon`}
            name="icon"
            value={icon}
            onChange={(event) => setIcon(event.target.value)}
            className={field}
          >
            <option value="piggy-bank">Ahorro</option>
            <option value="plane">Viaje</option>
            <option value="car">Carro</option>
            <option value="shield">Reserva</option>
            <option value="house">Hogar</option>
          </select>
        </label>
      </div>
      {scheduleData && (
        <fieldset className="grid gap-3 rounded-xl border p-3 text-sm">
          <legend className="px-1 font-medium">Programar aportes</legend>
          <ProvisionScheduleFields
            key={account}
            today={today}
            data={scheduleData}
            goal={{ account_id: account || null, target_amount: Number(target), target_date: targetDate || null, balance: 0 }}
            onUncappedChange={setUncapped}
          />
        </fieldset>
      )}
      <Feedback state={state} />
      <button className={button} disabled={pending}>
        {pending
          ? "Guardando…"
          : goal
            ? "Guardar cambios"
            : type === "provision" ? "Crear provisión" : "Crear meta"}
      </button>
    </form>
  );
}
export function GoalOperationForm({
  goal,
  today,
  accounts,
}: {
  goal: SavingsGoal;
  today: string;
  accounts: { id: string; name: string }[];
}) {
  const [state, action, pending] = useConfirmedAction(operateGoal, undefined);
  const [selectedAccount, setSelectedAccount] = useState("");
  const choices = accounts;
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={goal.id} />
      <label className="grid gap-1.5 text-sm" htmlFor={`${goal.id}-operation`}>
        Operación
        <select id={`${goal.id}-operation`} name="type" className={field}>
          <option value="goal_contribution">Aportar</option>
          <option value="goal_withdrawal">Retirar</option>
        </select>
      </label>
      <label className="grid gap-1.5 text-sm" htmlFor={`${goal.id}-amount`}>
        Monto (USD)
        <MoneyInput
          id={`${goal.id}-amount`}
          name="amount"
          type="number"
          min="0.01"
          max="999999999999.99"
          step="0.01"
          inputMode="decimal"
          required
          className={field}
        />
      </label>
      <label className="grid gap-1.5 text-sm" htmlFor={`${goal.id}-opdate`}>
        Fecha
        <input
          id={`${goal.id}-opdate`}
          name="date"
          type="date"
          defaultValue={today}
          required
          className={field}
        />
      </label>
      {goal.account_id ? (
        <label
          className="grid gap-1.5 text-sm"
          htmlFor={`${goal.id}-counterparty`}
        >
          Cuenta (origen al aportar / destino al retirar)
          <select
            id={`${goal.id}-counterparty`}
            name="counterparty_account_id"
            defaultValue=""
            onChange={(event) => setSelectedAccount(event.target.value)}
            required
            className={field}
          >
            <option value="" disabled>
              Elige una cuenta
            </option>
            {choices.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}{a.id === goal.account_id ? " · Cuenta vinculada" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="counterparty_account_id" value="" />
      )}
      <p className="text-muted-foreground text-xs">
        {goal.account_id
          ? selectedAccount === goal.account_id
            ? "Se registra el apartado sin cambiar el saldo ni bloquear fondos en el banco."
            : "Entre cuentas distintas se registra una transferencia. El retiro no puede superar lo aportado."
          : "Se actualiza el apartado virtual sin cambiar los saldos de cuentas."}
      </p>
      <Feedback state={state} />
      <button
        className={button}
        disabled={pending || Boolean(goal.account_id && !choices.length)}
      >
        {pending ? "Registrando…" : "Registrar operación"}
      </button>
    </form>
  );
}
export function DeleteGoalForm({ goal }: { goal: SavingsGoal }) {
  const [state, action, pending] = useConfirmedAction(deleteGoal, undefined);
  return (
    <form
      id={`delete-goal-${goal.id}`}
      action={action}
      className="mt-4 space-y-2"
    >
      <input type="hidden" name="id" value={goal.id} />
      <ConfirmDialog
        title={`¿Eliminar ${goal.name}?`}
        description="Solo se eliminan metas sin movimientos."
        confirmLabel="Eliminar meta"
        trigger={
          <button
            type="button"
            disabled={pending}
            className="text-destructive min-h-11 text-sm underline"
          >
            Eliminar meta sin movimientos
          </button>
        }
        actionProps={{
          type: "submit",
          form: `delete-goal-${goal.id}`,
          disabled: pending,
        }}
      />
      <Feedback state={state} />
    </form>
  );
}

/** "Ya lo compré": liga el gasto, usa lo apartado y reinicia la reserva desde $0. */
/** Buscador de gastos: recientes al abrir; al escribir, busca en todo el historial. */
export function ExpenseChooser({
  expenses,
  selected,
  onSelect,
  exclude,
}: {
  expenses: ExpenseOption[];
  selected: string;
  onSelect: (expense: ExpenseOption) => void;
  exclude?: Set<string>;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ExpenseOption[] | null>(null);
  const [searching, startSearch] = useTransition();
  useEffect(() => {
    const term = query.trim();
    if (!term) return;
    const t = setTimeout(
      () => startSearch(async () => setResults(await searchExpenses(term))),
      300,
    );
    return () => clearTimeout(t);
  }, [query]);
  const list = (query.trim() ? (results ?? []) : expenses).filter((e) => !exclude?.has(e.id));
  return (
    <>
      <label className="grid gap-1.5 text-sm">
        ¿Cuál fue el gasto?
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!e.target.value.trim()) setResults(null);
          }}
          placeholder="Buscar en todos tus gastos: maleta, 24.50…"
          className={field}
        />
      </label>
      <div
        role="radiogroup"
        aria-label="Gastos"
        aria-busy={searching}
        className="max-h-64 overflow-y-auto rounded-lg border"
      >
        {list.length ? (
          list.map((e) => (
            <label
              key={e.id}
              className="has-[:checked]:bg-primary/10 flex cursor-pointer items-center gap-3 border-b px-3 py-2.5 text-sm last:border-b-0"
            >
              <input
                type="radio"
                name="expense_choice"
                value={e.id}
                checked={selected === e.id}
                onChange={() => onSelect(e)}
                className="accent-primary size-4"
              />
              <span className="min-w-0 flex-1 truncate">{e.description || "Gasto"}</span>
              <span className="text-muted-foreground text-xs tabular-nums">{e.date}</span>
              <span className="tabular-nums">${Number(e.amount).toFixed(2)}</span>
            </label>
          ))
        ) : (
          <p className="text-muted-foreground p-3 text-sm">
            {searching
              ? "Buscando…"
              : query.trim()
                ? "Ningún gasto coincide. Prueba con otra palabra o el monto."
                : "Aún no hay gastos registrados."}
          </p>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        {query.trim()
          ? "Buscando en todo tu historial."
          : "Mostrando los más recientes; escribe para buscar en todo el historial."}
      </p>
    </>
  );
}

export function RestartProvisionForm({
  goal,
  expenses,
}: {
  goal: SavingsGoal;
  expenses: ExpenseOption[];
}) {
  const [state, action, pending] = useConfirmedAction(restartProvision, undefined);
  const [selected, setSelected] = useState("");
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={goal.id} />
      <input type="hidden" name="transaction_id" value={selected} />
      <ExpenseChooser expenses={expenses} selected={selected} onSelect={(e) => setSelected(e.id)} />
      <p className="text-muted-foreground text-xs">
        Lo apartado se usa para esa compra y la reserva vuelve a empezar desde $0
        {goal.cadence && goal.cycle_start && goal.target_date ? ", con la misma duración" : ""}.
      </p>
      <Feedback state={state} />
      <button className={button} disabled={pending || !selected}>
        {pending ? "Guardando…" : "Ya lo compré"}
      </button>
    </form>
  );
}

/** Aviso de quincena: aparta lo sugerido con un toque (el monto se puede ajustar). */
export function QuickReserveForm({
  goal,
  amount,
  today,
}: {
  goal: SavingsGoal;
  amount: number;
  today: string;
}) {
  const [state, action, pending] = useConfirmedAction(operateGoal, undefined);
  if (state?.ok)
    return (
      <p role="status" className="text-income text-sm">
        {goal.name}: apartado ✓
      </p>
    );
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={goal.id} />
      <input type="hidden" name="type" value="goal_contribution" />
      <input type="hidden" name="date" value={today} />
      <span className="min-w-0 flex-1 truncate text-sm">{goal.name}</span>
      <MoneyInput
        name="amount"
        type="number"
        min="0.01"
        step="0.01"
        inputMode="decimal"
        defaultValue={amount}
        aria-label={`Monto a apartar para ${goal.name}`}
        className="border-input bg-background h-9 w-24 rounded-lg border px-2 text-right text-sm tabular-nums"
      />
      <button
        disabled={pending}
        className="bg-primary text-primary-foreground h-9 shrink-0 rounded-lg px-3 text-sm font-medium disabled:opacity-50"
      >
        {pending ? "…" : "Apartar"}
      </button>
      {state?.error && (
        <span role="alert" className="text-destructive text-xs">
          {state.error}
        </span>
      )}
    </form>
  );
}

/** Carga un gasto ya registrado a la meta: baja lo apartado sin mover cuentas. */
export function RedeemExpenseForm({
  goal,
  expenses,
  exclude,
}: {
  goal: SavingsGoal;
  expenses: ExpenseOption[];
  exclude: string[];
}) {
  const [state, action, pending] = useConfirmedAction(redeemGoalExpense, undefined);
  const [selected, setSelected] = useState<ExpenseOption | null>(null);
  const max = selected ? Math.min(Number(selected.amount), goal.balance) : goal.balance;
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={goal.id} />
      <input type="hidden" name="transaction_id" value={selected?.id ?? ""} />
      <ExpenseChooser
        expenses={expenses}
        selected={selected?.id ?? ""}
        onSelect={setSelected}
        exclude={new Set(exclude)}
      />
      {selected && (
        <label className="grid gap-1.5 text-sm">
          ¿Cuánto de ese gasto fue para «{goal.name}»?
          <MoneyInput
            name="amount"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            max={max}
            required
            key={selected.id}
            defaultValue={max.toFixed(2)}
            className={field}
          />
          <span className="text-muted-foreground text-xs">
            Tienes {formatUSD(goal.balance)} apartado. El avance de la meta no baja: el gasto queda en
            «Gastado» y sale de lo apartado, sin mover tus cuentas.
          </span>
        </label>
      )}
      <Feedback state={state} />
      <button className={button} disabled={pending || !selected}>
        {pending ? "Guardando…" : "Cargar a la meta"}
      </button>
    </form>
  );
}
