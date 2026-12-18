"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { decimalToCents } from "@/features/finance/balances";
import { formatUSD } from "@/lib/format";
import { loadCategoryExpenses } from "../category-expenses-action";

const dates = new Intl.DateTimeFormat("es-SV", { dateStyle: "medium", timeZone: "UTC" });
const displayDate = (value: string) => dates.format(new Date(`${value}T00:00:00Z`));

export function CategoryExpenseDialog({
  category, name, from, to, amount, period,
}: {
  category: string;
  name: string;
  from: string;
  to: string;
  amount: number;
  period: "Actual" | "Anterior";
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof loadCategoryExpenses>>>();
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  function load() {
    setFailed(false);
    setRows(undefined);
    start(async () => {
      try {
        setRows(await loadCategoryExpenses({ category, from, to }));
      } catch {
        setFailed(true);
      }
    });
  }

  const total = rows?.reduce((sum, row) => sum + decimalToCents(row.amount), 0);

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) load(); }}>
      <DialogTrigger aria-label={`Ver desglose de ${name}, período ${period.toLowerCase()}, ${formatUSD(amount)}`}
        className="text-primary hover:bg-primary/15 active:bg-primary/25 data-[state=open]:bg-primary/15 -mx-1 inline-flex cursor-pointer rounded-md px-1 text-sm font-semibold underline underline-offset-2 transition motion-safe:active:scale-95 focus-visible:ring-2 focus-visible:ring-ring">
        {formatUSD(amount)}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogTitle className="pr-8">{name}</DialogTitle>
        <DialogDescription>Período {period.toLowerCase()} · {displayDate(from)} al {displayDate(to)}</DialogDescription>
        <div className="bg-muted/50 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2">
          <span className="text-muted-foreground">{rows ? `${rows.length} ${rows.length === 1 ? "gasto publicado" : "gastos publicados"}` : "Total de gastos"}</span>
          <strong className="text-lg tabular-nums">{formatUSD(total === undefined ? amount : total / 100)}</strong>
        </div>
        {pending ? <p role="status">Cargando movimientos…</p>
          : failed ? <div><p role="alert" className="text-destructive">No se pudo cargar el desglose.</p><button type="button" onClick={load} className="text-primary underline">Reintentar</button></div>
          : rows?.length === 0 ? <p className="text-muted-foreground">No hay gastos en este período.</p>
          : rows && (
            <ul className="divide-y rounded-xl border">
              {rows.map((row) => {
                const context = [displayDate(row.date), row.account?.name, row.method?.name, row.purchase_place].filter(Boolean).join(" · ");
                return (
                  <li key={row.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <Link href={`/transactions/${row.id}`} prefetch={false} scroll={false} onNavigate={() => setOpen(false)} className="break-words font-medium hover:underline">
                        {row.description || "Gasto"}
                      </Link>
                      <p className="text-muted-foreground break-words text-xs">{context}</p>
                      {row.notes && <p className="text-muted-foreground mt-1 break-words whitespace-pre-wrap text-xs">{row.notes}</p>}
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">{formatUSD(row.amount)}</span>
                  </li>
                );
              })}
            </ul>
          )}
      </DialogContent>
    </Dialog>
  );
}
