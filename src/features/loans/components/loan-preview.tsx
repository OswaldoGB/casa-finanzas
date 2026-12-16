"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { formatUSD } from "@/lib/format";
import { decimalToCents } from "@/features/finance/balances";
import { loadLoanPreview } from "../preview-action";

type Preview = Awaited<ReturnType<typeof loadLoanPreview>>;
const dates = new Intl.DateTimeFormat("es-SV", { dateStyle: "medium", timeZone: "UTC" });
const formatDate = (day: string) => dates.format(new Date(`${day}T12:00:00Z`));

export function LoanPreview({ id, title, onBack }: { id: string; title: string; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    let active = true;
    loadLoanPreview(id).then((result) => {
      if (active) setPreview(result);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => { active = false; };
  }, [id, attempt]);

  const borrowed = preview?.direction === "borrowed";
  const pending = preview && preview.status !== "written_off"
    ? Math.max(0, decimalToCents(preview.amount) - decimalToCents(preview.recovered_amount)) / 100 : 0;

  return (
    <div className="grid gap-3 p-4 sm:p-5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1.5 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> Volver a resultados
      </button>
      <h2 ref={heading} tabIndex={-1} className="break-words pr-8 text-lg font-semibold outline-none">{preview?.debtor || title || "Detalle del préstamo"}</h2>
      {error ? (
        <div className="grid gap-2">
          <p role="alert" className="text-destructive">No se pudo cargar el préstamo.</p>
          <button type="button" className="text-primary w-fit underline" onClick={() => { setError(false); setAttempt((value) => value + 1); }}>Reintentar</button>
        </div>
      ) : preview === undefined ? (
        <p role="status" className="text-muted-foreground py-3">Cargando préstamo…</p>
      ) : preview === null ? (
        <p role="status" className="text-muted-foreground py-3">Este préstamo ya no está disponible.</p>
      ) : (
        <>
          <div className="bg-muted/50 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5">
            <div>
              <p className="text-muted-foreground text-xs">{borrowed ? "Por pagar" : "Por cobrar"}</p>
              <p className="text-xs">{preview.status === "written_off" ? "Incobrable" : preview.status === "paid" ? "Saldado" : "Activo"}</p>
            </div>
            <strong className="text-xl tabular-nums">{formatUSD(pending)}</strong>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-muted-foreground text-xs">Importe original</dt><dd>{formatUSD(preview.amount)}</dd></div>
            <div><dt className="text-muted-foreground text-xs">Abonado</dt><dd>{formatUSD(preview.recovered_amount)}</dd></div>
            <div><dt className="text-muted-foreground text-xs">Fecha del préstamo</dt><dd>{formatDate(preview.date)}</dd></div>
            {preview.expected_payment_date && <div><dt className="text-muted-foreground text-xs">Vencimiento</dt><dd>{formatDate(preview.expected_payment_date)}</dd></div>}
            {preview.source && <div className="col-span-2"><dt className="text-muted-foreground text-xs">Cuenta o tarjeta de origen</dt><dd className="break-words">{preview.source.name}{preview.already_recorded && " · Ya incluido en el saldo"}</dd></div>}
            {preview.notes && <div className="col-span-2"><dt className="text-muted-foreground text-xs">Notas</dt><dd className="whitespace-pre-wrap break-words">{preview.notes}</dd></div>}
          </dl>
        </>
      )}
    </div>
  );
}
