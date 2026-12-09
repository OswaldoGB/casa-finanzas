"use client";

import { useState, useTransition } from "react";
import { MoneyInput } from "@/components/ui/money-input";
import { ActionForm } from "@/features/projects/components/action-form";
import { formatUSD } from "@/lib/format";
import type { Database } from "@/lib/supabase/database.types";
import { editNextOccurrence, findOccurrenceMovements } from "../actions";

type Rule = Database["public"]["Tables"]["recurring_rules"]["Row"];
export type RuleWithOverride = Rule & {
  override?: Database["public"]["Tables"]["recurring_occurrence_overrides"]["Row"];
};
const field = "border-input bg-background rounded-lg border px-3 py-2";

export function OccurrenceEditor({ rule }: { rule: RuleWithOverride }) {
  const [operation, setOperation] = useState<
    "reschedule" | "skip" | "link" | "reset"
  >("reschedule");
  const [rows, setRows] =
    useState<Awaited<ReturnType<typeof findOccurrenceMovements>>>();
  const [failed, setFailed] = useState(false);
  const [loading, start] = useTransition();
  const override = rule.override;
  return (
    <details className="bg-muted/25 rounded-xl border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        Editar solo la próxima ocurrencia · {rule.next_run_date}
      </summary>
      {override && (
        <p className="mt-2 text-sm">
          {override.operation === "reschedule"
            ? `Reprogramada al ${override.effective_on}`
            : override.operation === "skip"
              ? "Se omitirá esta vez"
              : "Vinculada a un movimiento existente"}
        </p>
      )}
      <ActionForm
        action={editNextOccurrence}
        label="Guardar excepción"
        className="mt-3 grid gap-3 text-sm"
      >
        <input type="hidden" name="rule" value={rule.id} />
        <input type="hidden" name="slot" value={rule.next_run_date} />
        <label className="grid gap-1">
          Qué hacer
          <select
            name="operation"
            className={field}
            value={operation}
            onChange={(event) =>
              setOperation(event.target.value as typeof operation)
            }
          >
            <option value="reschedule">Cambiar fecha o importe</option>
            <option value="skip">Omitir esta vez</option>
            <option value="link">Vincular un movimiento publicado</option>
            {override && <option value="reset">Restaurar programación</option>}
          </select>
        </label>
        {operation === "reschedule" && (
          <>
            <label className="grid gap-1">
              Nueva fecha
              <input
                name="date"
                type="date"
                
                defaultValue={override?.effective_on ?? rule.next_run_date}
                required
                className={field}
              />
            </label>
            <label className="grid gap-1">
              Nuevo importe
              <MoneyInput
                name="amount"
                min={0.01}
                defaultValue={override?.amount ?? rule.amount}
                required
              />
            </label>
          </>
        )}
        {operation === "link" && (
          <>
            <button
              type="button"
              className={field}
              disabled={loading}
              onClick={() => {
                setFailed(false);
                start(async () => {
                  try {
                    setRows(await findOccurrenceMovements(rule.id));
                  } catch {
                    setFailed(true);
                  }
                });
              }}
            >
              {loading ? "Buscando…" : "Cargar movimientos compatibles"}
            </button>
            {failed && (
              <p role="alert">No se pudieron consultar los movimientos.</p>
            )}
            {rows && (
              <label className="grid gap-1">
                Movimiento existente
                <select
                  name="movement"
                  className={field}
                  defaultValue=""
                  required
                >
                  <option value="">
                    {rows.length
                      ? "Elige un movimiento"
                      : "No hay movimientos compatibles"}
                  </option>
                  {rows.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.date} · {row.description || "Movimiento"} ·{" "}
                      {formatUSD(row.amount)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
      </ActionForm>
    </details>
  );
}
