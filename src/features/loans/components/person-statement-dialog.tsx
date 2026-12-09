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
import { statementEntry, type PersonStatement } from "../statement-export";

export function PersonStatementDialog({
  person,
  today,
}: {
  person: string;
  today: string;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<PersonStatement>();
  const [pending, start] = useTransition();
  const [exporting, setExporting] = useState(false);
  const [showPrivate, setShowPrivate] = useState(false);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const current =
    report && report.from === (from || null) && report.to === to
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
        className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"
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
                  await getPersonStatement({ person, from: from || null, to }),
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
        </form>
        {current && (
          <section className="space-y-4">
            <div className="bg-primary/10 space-y-2 rounded-xl border p-4">
              <h3 className="text-xl font-semibold">{current.name}</h3>
              <p>
                Por cobrar{" "}
                <strong>{formatUSD(current.closing.lent / 100)}</strong> · Por
                pagar{" "}
                <strong>{formatUSD(current.closing.borrowed / 100)}</strong>
              </p>
              {current.from && (
                <p className="text-muted-foreground">
                  Saldo inicial {formatUSD(current.opening.lent / 100)} por
                  cobrar · {formatUSD(current.opening.borrowed / 100)} por pagar
                </p>
              )}
            </div>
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
            {current.entries.length === 0 && (
              <p>Sin movimientos en el período.</p>
            )}
            <ul className="divide-y">
              {current.entries.map((line) => (
                <li key={`${line.id}:${line.kind}`} className="py-2">
                  <p className="text-muted-foreground">
                    {statementEntry(line)}
                  </p>
                  <p className="font-medium break-words">
                    {formatUSD(line.amount)} · {line.label}
                  </p>
                  {line.due && <p>Pago esperado {line.due}</p>}
                  {line.items?.length ? (
                    <p className="break-words">{line.items.join(" · ")}</p>
                  ) : null}
                  {showPrivate && line.account && <p>{line.account}</p>}
                  {showPrivate && line.note && (
                    <p className="break-words whitespace-pre-wrap">
                      {line.note}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground text-xs">
              Calculado con los registros actuales al cierre del {current.to}.
            </p>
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
