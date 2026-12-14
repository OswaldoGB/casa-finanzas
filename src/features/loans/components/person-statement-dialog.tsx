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
  const [report, setReport] = useState<PersonStatement>();
  const [pending, start] = useTransition();
  const [exporting, setExporting] = useState(false);
  const [showPrivate, setShowPrivate] = useState(false);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const current =
    report && report.from === (from || null) && report.to === to && report.includeClosed === includeClosed
      ? report
      : undefined;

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
            setPage(0);
            setPageCount(1);
            start(async () => {
              try {
                setReport(
                  await getPersonStatement({ person, from: from || null, to, includeClosed }),
                );
              } catch {
                toast.error("No se pudo cargar el estado de cuenta.");
              }
            });
          }}
        >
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
            <article className="rounded-md border border-slate-200 bg-white p-3 text-slate-950 sm:p-5">
              <header className="border-b-2 border-slate-900 pb-3">
                <p className="text-[10px] font-semibold tracking-widest text-slate-600 uppercase">Casa &amp; Finanzas · Estado de cuenta</p>
                <h3 className="mt-1 break-words text-xl font-semibold">{current.name}</h3>
                <p className="text-xs text-slate-600">{current.from ? `${current.from} al ${current.to}` : `Al cierre del ${current.to}`} · USD</p>
                <p className="text-xs text-slate-600">{current.includeClosed ? "Historial completo" : "Préstamos con saldo al corte"}</p>
              </header>
              <dl className="grid grid-cols-2 gap-3 border-b border-slate-200 py-2.5 text-xs tabular-nums">
                <div><dt className="text-slate-600">Saldo por cobrar</dt><dd className="text-base font-semibold">{formatUSD(current.closing.lent / 100)}</dd></div>
                <div><dt className="text-slate-600">Saldo por pagar</dt><dd className="text-base font-semibold">{formatUSD(current.closing.borrowed / 100)}</dd></div>
                {current.from && <div className="col-span-2 text-slate-600">Saldo inicial · {formatUSD(current.opening.lent / 100)} por cobrar · {formatUSD(current.opening.borrowed / 100)} por pagar</div>}
              </dl>
              <table className="w-full table-fixed text-left text-xs tabular-nums">
                <thead className="border-b border-slate-300 bg-slate-100 text-slate-700">
                  <tr><th scope="col" className="w-[5.2rem] p-1.5">Fecha</th><th scope="col" className="p-1.5">Concepto</th><th scope="col" className="w-[5.75rem] p-1.5 text-right">Importe</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {current.entries.length === 0 && <tr><td colSpan={3} className="px-1.5 py-3 text-slate-600">Sin movimientos en el período.</td></tr>}
                  {current.entries.map((line) => (
                    <tr key={`${line.id}:${line.kind}`} className="align-top">
                      <td className="px-1.5 py-2 text-slate-600">{line.date}</td>
                      <td className="px-1.5 py-2 break-words">
                        <p className="font-semibold">{line.label}</p>
                        <p className="text-[11px] text-slate-600">
                          {statementLabel[line.kind]} · {line.direction === "lent" ? "Por cobrar" : "Por pagar"}
                          {line.due && ` · Vence ${line.due}`}
                        </p>
                        {line.items?.length ? <p className="text-[11px] text-slate-600">{line.items.join(" · ")}</p> : null}
                        {showPrivate && line.account && <p className="text-[11px] text-slate-600">{line.account}</p>}
                        {showPrivate && line.note && <p className="text-[11px] whitespace-pre-wrap text-slate-600">{line.note}</p>}
                      </td>
                      <td className="px-1.5 py-2 text-right font-semibold">{formatUSD(line.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
