"use client";

import { useState } from "react";
import { MoneyInput } from "@/components/ui/money-input";

import { ActionForm } from "@/features/projects/components/action-form";
import { formatUSD } from "@/lib/format";
import {
  approveIncomeProvision,
  configureIncomeProvision,
} from "../income-provision-actions";
import type { SavingsGoal } from "../schemas";
import type { getSavings } from "../queries";
import { firstEarlyPayday, type RecurrenceFrequency } from "@/features/finance/recurrence";
import { provisionPreview } from "../provision-preview";


export function IncomeProvisionPanel({
  goal,
  today,
  data,
}: {
  goal: SavingsGoal;
  today: string;
  data: Pick<
    Awaited<ReturnType<typeof getSavings>>,
    | "incomeRules"
    | "provisionRules"
    | "provisionEntries"
    | "provisionsUnavailable"
    | "provisionAvailable"
    | "canOperate"
  >;
}) {
  const rule = data.provisionRules.find((row) => row.goal_id === goal.id);
  const entries = data.provisionEntries.filter(
    (row) => row.goal_id === goal.id,
  );
  if (data.provisionsUnavailable)
    return (
      <p className="text-muted-foreground mt-3 text-xs">
        La programación no está disponible por ahora.
      </p>
    );
  if (!data.canOperate && !rule && !entries.length) return null;

  return (
    <details className="mt-4 rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        Programar aportes a la provisión
        {entries.length > 0 ? ` · ${entries.length} pendientes` : ""}
      </summary>
      {entries.map(
        (entry) =>
          data.canOperate && (
            <ActionForm
              key={entry.id}
              action={approveIncomeProvision}
              label={`Apartar hasta ${formatUSD(entry.pending)}`}
              className="mt-3 space-y-2 border-b pb-2"
            >
              <input type="hidden" name="id" value={entry.id} />
              <p className="text-muted-foreground text-xs">Fecha prevista {entry.scheduled_on}</p>
              {entry.applied > 0 && (
                <p className="text-muted-foreground text-xs">
                  Ya apartado {formatUSD(entry.applied)} de {formatUSD(entry.requested)}
                </p>
              )}
            </ActionForm>
          ),
      )}
      {data.canOperate && (
        <ActionForm
          action={configureIncomeProvision}
          label="Guardar programación"
          className="mt-3 grid gap-2 text-sm"
        >
          <input type="hidden" name="goal" value={goal.id} />
          <ProvisionScheduleFields goal={goal} today={today} data={data} rule={rule} />
        </ActionForm>
      )}
    </details>
  );
}

const field = "border-input bg-background w-full rounded-lg border px-3 py-2";

export function ProvisionScheduleFields({
  goal, today, data, rule, onUncappedChange,
}: {
  goal: Pick<SavingsGoal, "account_id" | "target_amount" | "balance" | "target_date">;
  today: string;
  data: Pick<Awaited<ReturnType<typeof getSavings>>, "incomeRules" | "provisionAvailable">;
  rule?: Awaited<ReturnType<typeof getSavings>>["provisionRules"][number];
  onUncappedChange?: (enabled: boolean) => void;
}) {
  const choices = data.incomeRules.filter(
    (income) =>
      income.account_id === goal.account_id &&
      (income.is_active || income.id === rule?.income_rule_id),
  );
  const [method, setCalculation] = useState(rule?.calculation ?? "fixed");
  const [income, setIncome] = useState(rule?.income_rule_id ?? (rule?.frequency ? "calendar" : ""));
  const [frequency, setFrequency] = useState<RecurrenceFrequency>(rule?.frequency ?? "monthly");
  const [startDate, setStartDate] = useState(rule?.starts_on ?? today);
  const [value, setValue] = useState(String(rule?.value ?? ""));
  const [uncapped, setUncapped] = useState(rule?.uncapped ?? false);
  const source = income === "calendar" || choices.some((choice) => choice.id === income) ? income : "";
  const calendar = source === "calendar";
  const calculation = method === "target" && !goal.target_date ? "fixed" : method;
  const next = choices.find((choice) => choice.id === income);
  let nextDate = next?.next_run_date;
  if (calendar) {
    nextDate = rule && rule.frequency === frequency && rule.starts_on === startDate
      ? rule.next_date ?? undefined
      : startDate;
    if (nextDate === startDate && (frequency === "early_payday" || frequency === "semi_monthly") && /^\d{4}-\d{2}-\d{2}$/.test(startDate))
      nextDate = firstEarlyPayday(startDate, frequency);
  }
  const amount = Number(value);
  const preview = nextDate && startDate && (calendar || next?.is_active) &&
    (calculation === "target" || Number.isFinite(amount) && amount > 0 && amount <= 999999999999.99)
    ? provisionPreview({
        first: nextDate, starts: startDate, anchor: next?.start_date ?? startDate,
        end: next?.end_date ?? null, frequency: next?.frequency ?? frequency,
        interval: next?.interval_count ?? 1, calculation, value: amount,
        missing: uncapped && calculation === "fixed" ? Infinity : goal.target_amount - goal.balance, targetDate: goal.target_date,
        income: next?.amount ?? null,
        available: goal.account_id ? data.provisionAvailable[goal.account_id] : undefined,
        advanceOn: calendar && rule && rule.frequency === frequency && rule.starts_on === startDate ? rule.next_advance_on : undefined,
      })
    : [];
  return (
    <>
      <label className="grid gap-1">
        Cuándo apartar
        <select
          className={field}
          name="income"
          value={source}
          onChange={(event) => {
            const source = event.target.value;
            setIncome(source);
            if (!source) {
              setUncapped(false);
              onUncappedChange?.(false);
            }
            if (source === "calendar" && calculation === "percent") setCalculation("fixed");
          }}
        >
          <option value="">Sin programación</option>
          <option value="calendar">En fechas programadas</option>
          {choices.map((choice) => (
            <option key={choice.id} value={choice.id}>
              Al recibir {choice.name}
              {choice.is_active ? "" : " (inactivo)"}
            </option>
          ))}
        </select>
      </label>
      {source ? (
        <>
          <label className="grid gap-1">
            {calendar ? "Primera fecha" : "Primer ingreso elegible a partir de"}
            <input
              className={field}
              type="date"
              name="starts"
              required
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </label>
          {calendar && (
            <label className="grid gap-1">
              Frecuencia
              <select className={field} name="frequency" value={frequency} onChange={(event) => setFrequency(event.target.value as RecurrenceFrequency)}>
                <option value="weekly">Semanal</option>
                <option value="biweekly">Cada 14 días</option>
                <option value="monthly">Mensual</option>
                <option value="semi_monthly">El 15 y el último día del mes</option>
                <option value="early_payday">Quincena anticipada</option>
                <option value="yearly">Anual</option>
              </select>
            </label>
          )}
          <label className="grid gap-1">
            Cómo calcular el aporte
            <select
              className={field}
              name="calculation"
              value={calculation}
              onChange={(event) => {
                setCalculation(event.target.value as typeof method);
                if (event.target.value !== "fixed") {
                  setUncapped(false);
                  onUncappedChange?.(false);
                }
              }}
            >
              <option value="fixed">Monto fijo</option>
              {!calendar && <option value="percent">Porcentaje del ingreso</option>}
              {goal.target_date && (
                <option value="target">
                  Completar para la fecha objetivo
                </option>
              )}
            </select>
          </label>
          {calculation === "target" ? (
            <input type="hidden" name="value" value={1} />
          ) : (
            <label className="grid gap-1">
              {calculation === "percent" ? "Porcentaje" : "Monto (USD)"}
              <MoneyInput
                name="value"
                min={0.01}
                max={calculation === "percent" ? 100 : 999999999999.99}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                required
              />
            </label>
          )}
          <label className="grid gap-1">
            Registro
            <select
              className={field}
              name="mode"
              defaultValue={rule?.automatic ? "auto" : "confirm"}
            >
              <option value="confirm">Pedir confirmación</option>
              <option value="auto">Apartar automáticamente</option>
            </select>
          </label>
          {calculation === "fixed" && (
            <label className="flex items-start gap-2">
              <input type="checkbox" name="uncapped" checked={uncapped} onChange={(event) => {
                setUncapped(event.target.checked);
                onUncappedChange?.(event.target.checked);
              }} className="mt-1" />
              <span>
                <span className="block font-medium">Sin tope</span>
                <span className="text-muted-foreground text-xs">Sigue apartando el monto fijo en cada fecha aunque el fondo haya alcanzado su objetivo.</span>
              </span>
            </label>
          )}
          <label className="grid gap-1">
            Prioridad (1 se procesa primero)
            <input
              className={field}
              type="number"
              min={1}
              max={1000}
              name="priority"
              defaultValue={rule?.priority ?? 100}
              required
            />
          </label>
          {preview.length > 0 && (
            <section className="bg-muted/50 rounded-lg p-3 text-xs">
              <h4 className="font-medium">Próximos aportes estimados</h4>
              <ul className="mt-2 space-y-2 tabular-nums">
                {preview.map((row) => (
                  <li key={row.date} className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                    <span>{row.date} · {formatUSD(row.requested)} previsto</span>
                    {row.availableAfter !== undefined && (
                      <span className="text-muted-foreground">{formatUSD(row.availableAfter)} quedaría libre</span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground mt-2">
                Estimación con el saldo de la cuenta y este plan. Los demás movimientos pueden modificar el dinero disponible.
              </p>
            </section>
          )}
        </>
      ) : (
        <>
          <input type="hidden" name="starts" value={today} />
          <input type="hidden" name="calculation" value="fixed" />
          <input type="hidden" name="value" value={1} />
          <input type="hidden" name="mode" value="confirm" />
          <input type="hidden" name="priority" value={100} />
        </>
      )}
    </>
  );
}
