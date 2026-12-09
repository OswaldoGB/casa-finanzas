"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { ActionForm } from "@/features/projects/components/action-form";
import { MoneyInput } from "@/components/ui/money-input";
import { formatUSD } from "@/lib/format";
import { readPurchaseItems } from "@/features/transactions/purchase-items";
import {
  loadPurchaseReferences,
  savePurchaseReference,
  searchReferencePurchases,
} from "../purchase-reference-actions";

type Purchase = Awaited<ReturnType<typeof searchReferencePurchases>>[number];
type Reference = Awaited<ReturnType<typeof loadPurchaseReferences>>[number];
const field =
  "border-input bg-background w-full rounded-lg border px-3 py-2 text-sm";

export function LoanPurchaseReferences({
  loanId,
  principal,
  pending,
  alreadyRecorded,
  today,
  canEdit,
}: {
  loanId: string;
  principal: number;
  pending: number;
  alreadyRecorded: boolean;
  today: string;
  canEdit: boolean;
}) {
  const [state, setState] = useState<Reference[] | "error" | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Purchase[]>();
  const [selected, setSelected] = useState<Purchase>();
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const [searching, search] = useTransition();
  useEffect(() => {
    let active = true;
    loadPurchaseReferences(loanId).then(
      (rows) => {
        if (active) setState(rows);
      },
      () => {
        if (active) setState("error");
      },
    );
    return () => {
      active = false;
    };
  }, [loanId, version]);
  function refresh() {
    setSelected(undefined);
    setVersion((value) => value + 1);
  }

  const rows = Array.isArray(state) ? state : [];
  const soon = new Date(`${today}T00:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + 7);
  const alertThrough = soon.toISOString().slice(0, 10);
  const selectedReference = rows.find(
    (row) => row.purchase.id === selected?.id,
  );
  const items = readPurchaseItems(selected?.purchase_items).filter((item) => item.unitCents > 0);
  const assigned = rows.reduce(
    (sum, row) => sum + Math.round(row.amount * 100),
    0,
  );
  const available = Math.max(
    0,
    (Math.round(principal * 100) -
      assigned +
      Math.round((selectedReference?.amount ?? 0) * 100)) /
      100,
  );

  return (
    <div className="mt-3 space-y-3">
      {state === null && (
        <p role="status" className="text-muted-foreground text-sm">
          Cargando compras…
        </p>
      )}
      {state === "error" && (
        <p role="alert" className="text-sm">
          No se pudieron consultar las compras.{" "}
          <button
            type="button"
            onClick={refresh}
            className="text-primary underline"
          >
            Reintentar
          </button>
        </p>
      )}
      {rows.length > 0 && (
        <ul className="divide-y">
          {rows.map((row) => {
            const schedule = row.schedule;
            const purchasePending = pending > 0 && (row.pending === null || row.pending > 0);
            const title =
              row.purchase.description ||
              row.purchase.purchase_place ||
              "Compra";
            return (
              <li key={row.purchase.id} className="space-y-2 py-3 text-sm">
                <div className="flex justify-between gap-2">
                  <Link
                    href={`/transactions/${row.purchase.id}`}
                    className="text-primary min-w-0 break-words underline"
                  >
                    {title}
                  </Link>
                  <strong className="shrink-0">{formatUSD(row.amount)}</strong>
                </div>
                <p className="text-muted-foreground">
                  {row.purchase.date} ·{" "}
                  {row.purchase.account?.name ?? "Sin cuenta"}
                </p>
                {row.loan_purchase_reference_items.length > 0 && (
                  <ul className="text-muted-foreground text-xs">
                    {row.loan_purchase_reference_items.map((line) => (
                      <li key={line.item_id}>{line.quantity} × {readPurchaseItems(row.purchase.purchase_items).find((item) => item.id === line.item_id)?.name ?? "Ítem"}</li>
                    ))}
                  </ul>
                )}
                {schedule && (
                  <div className="rounded-lg border p-2">
                    <p className="font-semibold">
                      {schedule.bank
                        ? "Fecha de pago del corte"
                        : "Pago estimado"}{" "}
                      · {schedule.due}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      Corte {schedule.close}
                      {row.closes_on
                        ? " · Ajustado"
                        : " · Según fecha de compra"}
                    </p>
                    {purchasePending && schedule.settled && (
                      <p>Tarjeta pagada · Saldo de préstamo por recuperar</p>
                    )}
                    {purchasePending &&
                      !schedule.settled &&
                      schedule.due > today &&
                      schedule.due <= alertThrough && (
                        <p className="text-warning">
                          Pago próximo · Préstamo pendiente
                        </p>
                      )}
                    {purchasePending &&
                      !schedule.settled &&
                      schedule.due <= today && (
                        <p className="text-warning">
                          Fecha de pago alcanzada · Préstamo pendiente
                        </p>
                      )}
                  </div>
                )}
                {canEdit && !row.itemized && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSelected(row.purchase)}
                      className="text-primary underline"
                    >
                      Editar vínculo
                    </button>
                    <ActionForm
                      action={savePurchaseReference}
                      label="Quitar vínculo"
                      confirm="Se quitará la referencia a la compra. El préstamo y los movimientos se conservan."
                      onSuccess={refresh}
                    >
                      <input type="hidden" name="operation" value="remove" />
                      <input type="hidden" name="loan" value={loanId} />
                      <input
                        type="hidden"
                        name="purchase"
                        value={row.purchase.id}
                      />
                    </ActionForm>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {Array.isArray(state) && !rows.length && (
        <p className="text-muted-foreground text-sm">
          Aún no hay referencias a compras.
        </p>
      )}
      {canEdit && Array.isArray(state) && (
        <>
          {!alreadyRecorded && (
            <p className="text-warning text-xs">
              Este préstamo afectó una cuenta al registrarlo. Revisa si la
              compra y el préstamo representan el mismo cargo antes de
              vincularlos.
            </p>
          )}
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setError(false);
              search(async () => {
                try {
                  setResults(await searchReferencePurchases(query));
                } catch {
                  setError(true);
                }
              });
            }}
          >
            <label className="min-w-0 flex-1 text-sm">
              Buscar compra
              <input
                maxLength={120}
                className={field}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <button
              className="rounded-lg border px-3 py-2 text-sm"
              disabled={searching}
            >
              {searching ? "Buscando…" : "Buscar"}
            </button>
          </form>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              No se pudieron buscar las compras.
            </p>
          )}
          {results?.length === 0 && (
            <p className="text-muted-foreground text-sm">
              No se encontraron compras.
            </p>
          )}
          <ul className="max-h-44 space-y-1 overflow-y-auto">
            {results
              ?.filter(
                (purchase) =>
                  !rows.some((row) => row.purchase.id === purchase.id),
              )
              .map((purchase) => (
                <li key={purchase.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(purchase)}
                    className="hover:bg-accent w-full rounded-lg border p-2 text-left text-sm"
                  >
                    {purchase.description ||
                      purchase.purchase_place ||
                      "Compra"}{" "}
                    · {purchase.date} · {formatUSD(purchase.amount)}
                  </button>
                </li>
              ))}
          </ul>
          {selected && (
            <ActionForm
              key={selected.id}
              action={savePurchaseReference}
              label="Guardar vínculo"
              onSuccess={refresh}
              className="space-y-3 rounded-xl border p-3"
            >
              <p className="font-medium">
                {selected.description || selected.purchase_place || "Compra"}
              </p>
              <input type="hidden" name="operation" value="save" />
              <input type="hidden" name="loan" value={loanId} />
              <input type="hidden" name="purchase" value={selected.id} />
              {items.length > 0 ? (
                <fieldset className="space-y-2">
                  <legend className="text-sm">Unidades que corresponden al préstamo</legend>
                  {items.map((item) => (
                    <label key={item.id} className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-2 text-sm">
                      <span>{item.name} <span className="text-muted-foreground text-xs">· {formatUSD(item.unitCents / 100)} por unidad</span></span>
                      <input name={`item:${item.id}`} type="number" inputMode="decimal" min={0} max={item.quantity} step="0.001"
                        defaultValue={selectedReference?.loan_purchase_reference_items.find((line) => line.item_id === item.id)?.quantity ?? ""}
                        className={field} />
                    </label>
                  ))}
                </fieldset>
              ) : <label className="grid gap-1 text-sm">
                Importe de la compra asociado al préstamo
                <MoneyInput
                  name="amount"
                  min={0.01}
                  max={Math.min(available, selected.amount)}
                  required
                  defaultValue={
                    selectedReference?.amount ??
                    Math.min(available, selected.amount)
                  }
                />
              </label>}
              {selected.account?.type === "credit_card" && (
                <label className="grid gap-1 text-sm">
                  Ajustar corte (opcional)
                  <input
                    type="date"
                    name="closes"
                    min={selected.date}
                    defaultValue={selectedReference?.closes_on ?? ""}
                    className={field}
                  />
                </label>
              )}
              <button
                type="button"
                onClick={() => setSelected(undefined)}
                className="text-primary text-sm underline"
              >
                Cancelar
              </button>
            </ActionForm>
          )}
        </>
      )}
    </div>
  );
}
