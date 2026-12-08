"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatUSD } from "@/lib/format";
import { getLoanRepaymentHistory } from "../actions";

export function LoanRepaymentHistory({
  id,
  name,
  timezone,
  borrowed,
}: {
  id: string;
  name: string;
  timezone: string;
  borrowed: boolean;
}) {
  const [history, setHistory] =
    useState<Awaited<ReturnType<typeof getLoanRepaymentHistory>>>();
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const recorded = new Intl.DateTimeFormat("es-SV", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  });

  function load() {
    setError(false);
    startTransition(async () => {
      try {
        setHistory(await getLoanRepaymentHistory(id));
      } catch {
        setError(true);
      }
    });
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) load();
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className="text-primary hover:bg-accent mt-3 rounded-lg border px-3 py-2 text-sm"
        >
          Ver abonos
        </button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[85dvh] overflow-y-auto sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle className="pr-8">Abonos · {name}</DialogTitle>
        </DialogHeader>
        {pending ? (
          <p role="status">Cargando abonos…</p>
        ) : error ? (
          <p role="alert">
            No se pudieron cargar los abonos.{" "}
            <button
              type="button"
              className="text-primary underline"
              onClick={load}
            >
              Reintentar
            </button>
          </p>
        ) : history === null ? (
          <p>Necesitas permiso para consultar movimientos y ver sus abonos.</p>
        ) : history?.length === 0 ? (
          <p className="text-muted-foreground">
            Todavía no hay abonos registrados.
          </p>
        ) : (
          <ul className="divide-y">
            {history?.map((payment) => (
              <li key={payment.id} className="space-y-2 py-3">
                <div className="flex justify-between gap-2">
                  <p className="font-semibold break-words">
                    {payment.description || "Abono"}
                  </p>
                  <strong className="shrink-0 tabular-nums">
                    {formatUSD(Number(payment.amount))}
                  </strong>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <dt>Fecha del abono</dt>
                  <dd>{payment.date}</dd>
                  <dt>Fecha y hora de registro</dt>
                  <dd>{recorded.format(new Date(payment.created_at))}</dd>
                  <dt>
                    {borrowed ? "Cuenta de origen" : "Cuenta de depósito"}
                  </dt>
                  <dd>{payment.account?.name ?? "Sin dato"}</dd>
                  <dt>Registrado por</dt>
                  <dd>{payment.author?.full_name ?? "Sin dato"}</dd>
                  {payment.method && (
                    <>
                      <dt>Método de pago</dt>
                      <dd>{payment.method.name}</dd>
                    </>
                  )}
                  <dt>Estado</dt>
                  <dd>
                    {payment.status === "pending" ? "Pendiente" : "Publicado"}
                  </dd>
                </dl>
                {payment.notes && (
                  <p className="break-words whitespace-pre-wrap">
                    {payment.notes}
                  </p>
                )}
                {payment.loan_item_repayments.length > 0 && (
                  <ul className="rounded-lg border px-3 py-2">
                    {payment.loan_item_repayments.map((line) => (
                      <li
                        key={line.loan_item_id}
                        className="flex justify-between gap-2 py-1"
                      >
                        <span>{line.loan_purchase_items?.name ?? "Ítem"}</span>
                        <span>{formatUSD(line.amount_cents / 100)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <DialogClose asChild>
                  <Link
                    href={`/transactions/${payment.id}`}
                    className="text-primary inline-block underline"
                  >
                    Ver movimiento y comprobantes
                  </Link>
                </DialogClose>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
