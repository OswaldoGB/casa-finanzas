"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatUSD } from "@/lib/format";
import { purchaseStatementTotals } from "../purchase-statement";
import { getPersonStatement } from "../statement-actions";
import { statementLabel, type PersonStatement } from "../statement-export";

export function PersonStatementDialog({
  person,
  today,
}: {
  person: string;
  today: string;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(today);
  const [includeClosed, setIncludeClosed] = useState(false);
  const [byPaymentMethod, setByPaymentMethod] = useState(false);
  const [group, setGroup] = useState("");
  const [report, setReport] = useState<PersonStatement>();
  const [pending, start] = useTransition();
  const [exporting, setExporting] = useState(false);
  const [showPrivate, setShowPrivate] = useState(false);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const matching =
    report && report.from === (from || null) && report.to === to && report.includeClosed === includeClosed && report.byPaymentMethod === byPaymentMethod
      ? report
      : undefined;

  const groups = matching ? purchaseStatementTotals(matching.purchases) : [];
  const current = matching && group && byPaymentMethod
    ? { ...matching, purchases: matching.purchases.filter((row) => row.groupId === group) }
    : matching;

  async function download(kind: "png" | "pdf") {
    if (!current) return;
    setExporting(true);
    try {
      const { renderStatement } = await import("../statement-export");
      const pages = renderStatement(current, showPrivate);
      setPageCount(pages.length);
      if (kind === "pdf") {
        const { jsPDF } = await import("jspdf");
        const pdf = new jsPDF({ compress: true });
        pages.forEach((image, index) => {
          if (index > 0) pdf.addPage();
          pdf.addImage(image, "PNG", 0, 0, 210, 297);
        });
        pdf.save(`estado-de-cuenta-${current.to}.pdf`);
      } else {
        const selected = Math.min(page, pages.length - 1);
        const anchor = document.createElement("a");
        anchor.href = pages[selected].toDataURL("image/png");
        anchor.download = `estado-de-cuenta-${current.to}-p${selected + 1}.png`;
        anchor.click();
      }
    } catch {
      toast.error("No se pudo descargar el estado de cuenta.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <Dialog>
      <DialogTrigger className="text-primary hover:bg-accent rounded-lg border px-3 py-2 text-sm">
        Estado de cuenta
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[85svh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>Estado de cuenta por persona</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setReport(undefined);
            setGroup("");
            setPage(0);
            setPageCount(1);
            start(async () => {
              try {
                setReport(
                  await getPersonStatement({ person, from: from || null, to, includeClosed, byPaymentMethod }),
                );
              } catch {
                toast.error("No se pudo cargar el estado de cuenta.");
              }
            });
          }}
        >
          <label className="grid w-full gap-1">
            Tipo de estado
            <select className="bg-background rounded-lg border px-2 py-2" value={byPaymentMethod ? "purchases" : "loans"}
              onChange={(event) => { setByPaymentMethod(event.target.value === "purchases"); setGroup(""); }}>
              <option value="loans">Préstamos y abonos</option>
              <option value="purchases">Compras por método de pago</option>
            </select>
          </label>
          <label className="grid gap-1">
            Desde (opcional)
            <input
              type="date"
              value={from}
              max={to}
              onChange={(event) => setFrom(event.target.value)}
              className="rounded-lg border px-2 py-2"
            />
          </label>
          <label className="grid gap-1">
            Al cierre del
            <input
              required
              type="date"
              value={to}
              max={today}
              onChange={(event) => setTo(event.target.value)}
              className="rounded-lg border px-2 py-2"
            />
          </label>
          <button
            className="bg-primary text-primary-foreground rounded-lg px-3 py-2"
            disabled={pending}
          >
            {pending ? "Calculando…" : "Ver estado"}
          </button>
          <label className="flex w-full items-center gap-2 text-sm">
            <input type="checkbox" checked={includeClosed} onChange={(event) => setIncludeClosed(event.target.checked)} />
            Incluir préstamos saldados e incobrables
          </label>
        </form>
        {current && (
          <section className="space-y-4">
            {current.byPaymentMethod && groups.length > 0 && (
              <label className="grid gap-1">
                Método o tarjeta
                <select className="bg-background rounded-lg border px-2 py-2" value={group}
                  onChange={(event) => { setGroup(event.target.value); setPage(0); setPageCount(1); }}>
                  <option value="">Todos los métodos y tarjetas</option>
                  {groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
            )}
            {!current.byPaymentMethod && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={showPrivate}
                onChange={(event) => {
                  setShowPrivate(event.target.checked);
                  setPage(0);
                  setPageCount(1);
                }}
              />
              Incluir cuentas y notas al compartir
            </label>
            )}
            <article className="rounded-md border border-slate-200 bg-white p-3 text-slate-950 sm:p-5">
              <header className="border-b-2 border-slate-900 pb-3">
                <p className="text-[10px] font-semibold tracking-widest text-slate-600 uppercase">Quipu · {current.byPaymentMethod ? "Compras por método de pago" : "Estado de cuenta"}</p>
                <h3 className="mt-1 break-words text-xl font-semibold">{current.name}</h3>
                <p className="text-xs text-slate-600">{current.from ? `${current.from} al ${current.to}` : `Al cierre del ${current.to}`} · USD</p>
                <p className="text-xs text-slate-600">{current.includeClosed ? "Historial completo" : "Préstamos con saldo al corte"}</p>
              </header>
              {current.byPaymentMethod ? (
                <>
                  <dl className="space-y-1 border-b border-slate-200 py-3 text-xs tabular-nums">
                    {purchaseStatementTotals(current.purchases).map((item) => (
                      <div key={item.id} className="flex justify-between gap-2">
                        <dt className="break-words">{item.name}</dt><dd className="shrink-0 font-semibold">{formatUSD(item.cents / 100)}</dd>
                      </div>
                    ))}
                    <div className="flex justify-between gap-2 border-t border-slate-200 pt-2 font-semibold">
                      <dt>Total asignado a esta persona</dt>
                      <dd className="shrink-0">{formatUSD(current.purchases.reduce((sum, row) => sum + row.cents, 0) / 100)}</dd>
                    </div>
                  </dl>
                  <p className="py-2 text-[11px] text-slate-600">Importes asignados de las compras vinculadas, antes de abonos.</p>
                  <table className="w-full table-fixed text-left text-xs tabular-nums">
                    <thead className="bg-slate-100 text-slate-700">
                      <tr><th scope="col" className="w-[5.2rem] p-1.5">Fecha</th><th scope="col" className="p-1.5">Compra</th><th scope="col" className="w-[5.75rem] p-1.5 text-right">Importe</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {current.purchases.length === 0 && <tr><td colSpan={3} className="p-2 text-slate-600">Sin compras vinculadas en el período.</td></tr>}
                      {current.purchases.map((row) => (
                        <tr key={row.id} className="align-top">
                          <td className="p-1.5 text-slate-600">{row.date}</td>
                          <td className="p-1.5 break-words"><p className="font-semibold">{row.label}</p><p className="text-slate-600">{row.method}</p></td>
                          <td className="p-1.5 text-right font-semibold">{formatUSD(row.cents / 100)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : (
                <>
              <dl className="grid grid-cols-2 gap-3 border-b border-slate-200 py-2.5 text-xs tabular-nums">
                <div><dt className="text-slate-600">Saldo por cobrar</dt><dd className="text-base font-semibold">{formatUSD(current.closing.lent / 100)}</dd></div>
                <div><dt className="text-slate-600">Saldo por pagar</dt><dd className="text-base font-semibold">{formatUSD(current.closing.borrowed / 100)}</dd></div>
                {current.from && <div className="col-span-2 text-slate-600">Saldo inicial · {formatUSD(current.opening.lent / 100)} por cobrar · {formatUSD(current.opening.borrowed / 100)} por pagar</div>}
              </dl>
              {current.groups.length === 0 && <p className="py-3 text-xs text-slate-600">Sin préstamos para este cierre.</p>}
              <div className="divide-y divide-slate-200 text-xs tabular-nums">
                {current.groups.map(({ principal, balanceCents, adjustments }) => (
                  <section key={principal.loanId} className="py-2.5">
                    <header className="flex items-start justify-between gap-2 rounded-sm bg-slate-100 p-2">
                      <div className="min-w-0 break-words">
                        <h4 className="font-semibold">{principal.label}</h4>
                        <p className="text-slate-600">
                          {principal.direction === "lent" ? "Por cobrar" : "Por pagar"} · {principal.date} · Original {formatUSD(principal.amount)}
                          {principal.due && ` · Vence ${principal.due}`}
                        </p>
                        {principal.items?.length ? <p className="text-slate-600">{principal.items.join(" · ")}</p> : null}
                        {showPrivate && principal.account && <p className="text-slate-600">{principal.account}</p>}
                        {showPrivate && principal.note && <p className="whitespace-pre-wrap text-slate-600">{principal.note}</p>}
                      </div>
                      <div className="shrink-0 text-right"><p className="text-slate-600">Saldo al cierre</p><p className="font-semibold">{formatUSD(balanceCents / 100)}</p></div>
                    </header>
                    {adjustments.length > 0 && (
                      <ul className="ml-2 divide-y divide-slate-100 border-l border-slate-200 pl-2" aria-label={`Abonos y ajustes de ${principal.label}`}>
                        {adjustments.map((line) => (
                          <li key={`${line.id}:${line.kind}`} className="flex justify-between gap-2 px-2 py-1.5">
                            <div className="min-w-0 break-words">
                              <span>{statementLabel[line.kind]} · {line.date}</span>
                              {current.from && line.date < current.from && <span className="text-slate-600"> · Anterior al período</span>}
                              {showPrivate && line.account && <p className="text-slate-600">{line.account}</p>}
                              {showPrivate && line.note && <p className="whitespace-pre-wrap text-slate-600">{line.note}</p>}
                            </div>
                            <span className="shrink-0">−{formatUSD(line.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
              </div>
                </>
              )}
              <footer className="border-t border-slate-300 pt-2 text-[10px] text-slate-600">Calculado con los registros al cierre del {current.to}.</footer>
            </article>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="rounded-lg border px-3 py-2"
                disabled={exporting}
                onClick={() => void download("pdf")}
              >
                Descargar PDF
              </button>
              {pageCount > 1 && (
                <label className="flex gap-2">
                  Página PNG
                  <select
                    className="rounded-lg border"
                    value={page}
                    onChange={(event) => setPage(Number(event.target.value))}
                  >
                    {Array.from({ length: pageCount }, (_, index) => (
                      <option key={index} value={index}>
                        {index + 1}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                className="rounded-lg border px-3 py-2"
                disabled={exporting}
                onClick={() => void download("png")}
              >
                Descargar PNG
              </button>
            </div>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
