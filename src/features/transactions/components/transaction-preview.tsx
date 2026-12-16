"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatUSD } from "@/lib/format";
import { transactionTypeLabel } from "../details";
import { loadTransactionPreview } from "../preview-action";

type Preview = Awaited<ReturnType<typeof loadTransactionPreview>>;

const dateFormat = new Intl.DateTimeFormat("es-SV", { dateStyle: "medium", timeZone: "UTC" });
const formatDate = (iso: string) => dateFormat.format(new Date(`${iso}T12:00:00Z`));

export function TransactionPreview({
  id, title, onBack, onOpenFull,
}: {
  id: string;
  title: string;
  onBack: () => void;
  onOpenFull: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    let active = true;
    loadTransactionPreview(id).then((result) => {
      if (active) setPreview(result);
    }).catch(() => {
      if (active) setError("No se pudo cargar el movimiento.");
    });
    return () => { active = false; };
  }, [id, attempt]);

  const fields = preview ? [
    { label: "Fecha", value: formatDate(preview.date) },
    { label: "Cuenta de origen", value: preview.source?.name },
    { label: "Cuenta de destino", value: preview.destination?.name },
    { label: "Método de pago", value: preview.method?.name },
    { label: "Categoría", value: preview.category?.name },
    { label: "Lugar de compra", value: preview.purchase_place },
    { label: "Registrado por", value: preview.author?.full_name },
    { label: "Préstamo vinculado", value: preview.loan ? `${preview.loan.debtor} · ${formatDate(preview.loan.date)}` : null },
  ].filter((field) => field.value) : [];

  return (
    <div className="grid gap-3 p-4 sm:p-5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1.5 text-sm">
        <ArrowLeft className="size-4" aria-hidden /> Volver a resultados
      </button>
      <div className="min-w-0">
        <DialogTitle ref={heading} tabIndex={-1} className="break-words pr-8 text-lg outline-none">
          {preview?.description || title || "Detalle del movimiento"}
        </DialogTitle>
        <DialogDescription className="sr-only">Vista rápida del movimiento desde la búsqueda.</DialogDescription>
      </div>
      {error ? (
        <div className="grid gap-2">
          <p role="alert" className="text-destructive">{error}</p>
          <button type="button" className="text-primary w-fit underline" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Reintentar</button>
        </div>
      ) : preview === undefined ? (
        <p role="status" className="text-muted-foreground py-3">Cargando detalle…</p>
      ) : preview === null ? (
        <p role="status" className="text-muted-foreground py-3">Este movimiento ya no está disponible.</p>
      ) : (
        <>
          <div className="bg-muted/50 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5">
            <span className="text-muted-foreground text-xs">{transactionTypeLabel(preview.type)}{preview.status === "pending" && " · Pendiente"}</span>
            <strong className="text-xl tabular-nums">{formatUSD(preview.amount)}</strong>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            {fields.map(({ label, value }) => (
              <div key={label} className="min-w-0">
                <dt className="text-muted-foreground text-xs">{label}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
            {preview.notes && <div className="col-span-2"><dt className="text-muted-foreground text-xs">Notas</dt><dd className="whitespace-pre-wrap break-words">{preview.notes}</dd></div>}
          </dl>
          <Link href={`/transactions/${id}`} prefetch={false} scroll={false} onClick={onOpenFull} className="text-primary inline-flex w-fit items-center gap-1 text-sm hover:underline">
            Abrir detalle completo <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </>
      )}
    </div>
  );
}
