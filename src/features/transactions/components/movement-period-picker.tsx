"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { endOfMonth, format, parseISO, startOfMonth, subDays } from "date-fns";
import type { DateRange } from "react-day-picker";
import { es } from "react-day-picker/locale";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Filters } from "../queries";

const shortDate = new Intl.DateTimeFormat("es-SV", { dateStyle: "medium" });
const iso = (date: Date) => format(date, "yyyy-MM-dd");

export function MovementPeriodPicker({ filters, today }: { filters: Filters; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"single" | "range">("single");
  const [day, setDay] = useState<Date>();
  const [range, setRange] = useState<DateRange>();
  const from = filters.from ? parseISO(filters.from) : undefined;
  const to = filters.to ? parseISO(filters.to) : undefined;
  const now = parseISO(today);
  const period = from && to
    ? filters.from === filters.to ? shortDate.format(from) : shortDate.formatRange(from, to)
    : from ? `Desde ${shortDate.format(from)}` : to ? `Hasta ${shortDate.format(to)}` : "Todas las fechas";
  const single = mode === "single";
  const draftFrom = single ? day : range?.from;
  const draftTo = single ? day : range?.to;

  function navigate(start?: string, end?: string) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...filters, from: start, to: end }))
      if (value) params.set(key, value);
    setOpen(false);
    startTransition(() => {
      router.push(params.size ? `/transactions?${params}` : "/transactions", { scroll: false });
    });
  }

  function changeOpen(next: boolean) {
    if (next) {
      setMode(from && to && filters.from !== filters.to ? "range" : "single");
      setDay(from ?? to);
      setRange(from ? { from, to } : undefined);
    }
    setOpen(next);
  }

  const shortcuts = [
    { label: "Hoy", from: today, to: today },
    { label: "Últimos 7 días", from: iso(subDays(now, 6)), to: today },
    { label: "Este mes", from: iso(startOfMonth(now)), to: iso(endOfMonth(now)) },
    { label: "Todas", from: undefined, to: undefined },
  ];
  const calendarProps = {
    locale: es,
    defaultMonth: from ?? to ?? now,
    today: now,
    captionLayout: "dropdown" as const,
    startMonth: new Date(Math.min(now.getFullYear() - 10, from?.getFullYear() ?? Infinity, to?.getFullYear() ?? Infinity), 0),
    endMonth: new Date(Math.max(now.getFullYear() + 2, from?.getFullYear() ?? 0, to?.getFullYear() ?? 0), 11),
    className: "mx-auto [--cell-size:--spacing(9)]",
  };

  return (
    <section aria-label="Período de movimientos" aria-busy={pending} className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger className="hover:bg-muted inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg border px-3 text-left text-sm font-medium disabled:opacity-60" disabled={pending}>
          <CalendarDays className="text-primary size-4 shrink-0" aria-hidden />
          <span>{period}</span>
          <span className="sr-only">. Cambiar fechas</span>
        </PopoverTrigger>
        <PopoverContent aria-label="Elegir fechas de movimientos" align="start" className="max-h-(--radix-popover-content-available-height) w-max max-w-[calc(100vw-1.5rem)] overflow-y-auto p-3">
          <div className="bg-muted grid grid-cols-2 gap-1 rounded-lg p-1">
            <button type="button" aria-pressed={single} onClick={() => setMode("single")} className="aria-pressed:bg-background rounded-md px-3 py-2 font-medium">Un día</button>
            <button type="button" aria-pressed={!single} onClick={() => setMode("range")} className="aria-pressed:bg-background rounded-md px-3 py-2 font-medium">Rango de días</button>
          </div>
          {single
            ? <Calendar {...calendarProps} mode="single" selected={day} onSelect={setDay} />
            : <Calendar {...calendarProps} mode="range" min={1} selected={range} onSelect={setRange} />}
          <p aria-live="polite" className="text-muted-foreground text-center text-xs">
            {draftFrom && draftTo
              ? single ? shortDate.format(draftFrom) : shortDate.formatRange(draftFrom, draftTo)
              : single ? "Elige un día." : draftFrom ? "Elige el último día del rango." : "Elige el primer día del rango."}
          </p>
          <button
            type="button"
            disabled={!draftFrom || !draftTo}
            onClick={() => draftFrom && draftTo && navigate(iso(draftFrom), iso(draftTo))}
            className="bg-primary text-primary-foreground rounded-lg px-3 py-2 font-medium disabled:opacity-50"
          >
            Ver movimientos
          </button>
        </PopoverContent>
      </Popover>
      <div className="flex flex-wrap items-center gap-1.5">
        {shortcuts.map((shortcut) => (
          <button
            key={shortcut.label}
            type="button"
            disabled={pending}
            aria-pressed={(filters.from || undefined) === shortcut.from && (filters.to || undefined) === shortcut.to}
            onClick={() => navigate(shortcut.from, shortcut.to)}
            className="hover:bg-muted aria-pressed:bg-primary/15 aria-pressed:text-primary min-h-9 rounded-lg px-2.5 text-xs font-medium disabled:opacity-60"
          >
            {shortcut.label}
          </button>
        ))}
      </div>
      <span className="sr-only" role="status">{pending ? "Cargando movimientos del período" : ""}</span>
    </section>
  );
}
