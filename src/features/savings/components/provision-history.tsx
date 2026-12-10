"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { formatUSD } from "@/lib/format";
import { getProvisionHistory, unredeemGoalExpense } from "../actions";

export function ProvisionHistory({ id, canOperate }: { id: string; canOperate: boolean }) {
  const [history, setHistory] = useState<Awaited<ReturnType<typeof getProvisionHistory>>>();
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();

  function load(offset = 0) {
    setError(false);
    start(async () => {
      try {
        const batch = await getProvisionHistory(id, offset);
        setHistory((previous) => batch && { ...batch, rows: offset ? [...(previous?.rows ?? []), ...batch.rows] : batch.rows });
      } catch {
        setError(true);
      }
    });
  }

  return (
    <details className="rounded-xl border px-3 py-2"
      onToggle={(event) => {
        if (event.target === event.currentTarget && event.currentTarget.open) load();
      }}>
      <summary className="cursor-pointer text-sm font-medium">Historial del fondo</summary>
      {pending && <p role="status" className="text-muted-foreground mt-2 text-sm">Cargando historial…</p>}
      {error && <p role="alert" className="text-destructive mt-2 text-sm">No se pudo cargar. <button className="underline" type="button" onClick={() => load()}>Reintentar</button></p>}
      {history === null && <p className="text-muted-foreground mt-2 text-sm">Se requiere acceso a Movimientos para consultar el historial.</p>}
      {history?.rows.length === 0 && <p className="text-muted-foreground mt-2 text-sm">Todavía no hay aportes, retiros ni gastos.</p>}
      {history && history.rows.length > 0 && (
        <ul className="mt-2 divide-y">
          {history.rows.map((row) => {
            const contribution = row.type === "goal_contribution";
            const label = row.expense ? "Gasto cargado" : contribution ? "Aporte" : "Retiro";
            return (
              <li key={row.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <Link className="block break-words font-medium hover:underline" href={`/transactions/${row.expense?.expense_transaction_id ?? row.id}`}>
                    {row.description || label}
                  </Link>
                  <p className="text-muted-foreground text-xs">{row.date} · {label}</p>
                  {row.expense && canOperate && (
                    <form action={async (form) => {
                      await unredeemGoalExpense(form);
                      load();
                    }}>
                      <input type="hidden" name="link_id" value={row.expense.id} />
                      <button disabled={pending} className="text-muted-foreground mt-1 text-xs underline">Quitar vínculo</button>
                    </form>
                  )}
                </div>
                <strong className={`shrink-0 tabular-nums ${contribution ? "text-income" : ""}`}>
                  {contribution ? "+" : "−"}{formatUSD(row.amount)}
                </strong>
              </li>
            );
          })}
        </ul>
      )}
      {history?.next != null && <button type="button" disabled={pending} onClick={() => load(history.next ?? 0)} className="text-primary mt-2 text-sm underline">Ver más movimientos</button>}
      {history && <button type="button" disabled={pending} onClick={() => load()} className="text-muted-foreground mt-2 block text-xs underline">Actualizar historial</button>}
    </details>
  );
}
