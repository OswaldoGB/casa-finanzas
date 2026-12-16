"use client";

import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionForm } from "@/features/projects/components/action-form";
import { advanceProvision } from "../income-provision-actions";

const dateLabel = new Intl.DateTimeFormat("es-SV", { dateStyle: "long", timeZone: "UTC" });

export function AdvanceProvisionDialog({
  goal, name, today, slot, advanceOn, automatic,
}: {
  goal: string;
  name: string;
  today: string;
  slot: string;
  advanceOn: string | null;
  automatic: boolean;
}) {
  const [open, setOpen] = useState(false);
  const dayBefore = new Date(`${slot}T00:00:00Z`);
  dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
  const max = dayBefore.toISOString().slice(0, 10);
  const original = dateLabel.format(new Date(`${slot}T12:00:00Z`));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className="hover:bg-muted inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm">
        <CalendarClock className="size-4" aria-hidden /> {advanceOn ? "Editar adelanto" : "Adelantar aporte"}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogTitle className="pr-8">Adelantar aporte</DialogTitle>
        <DialogDescription>
          {name} · aporte del {original}. El cambio aplica a ese aporte y la programación continúa en sus fechas habituales.
        </DialogDescription>
        <ActionForm action={advanceProvision} label="Guardar adelanto" onSuccess={() => setOpen(false)}>
          <input type="hidden" name="goal" value={goal} />
          <input type="hidden" name="slot" value={slot} />
          <label className="grid gap-1">
            Nueva fecha
            <input name="date" type="date" min={today} max={max} defaultValue={advanceOn && advanceOn >= today ? advanceOn : today} required
              className="border-input bg-background w-full rounded-lg border px-3 py-2" />
          </label>
          <p className="text-muted-foreground text-xs">
            {automatic ? "En la nueva fecha se apartará el importe que permita el saldo del fondo y de la cuenta, según tu regla." : "El aporte aparecerá pendiente de confirmación en la nueva fecha."}
          </p>
        </ActionForm>
        {advanceOn && (
          <ActionForm action={advanceProvision} label="Restaurar fecha habitual" className="border-t pt-3" onSuccess={() => setOpen(false)}>
            <input type="hidden" name="goal" value={goal} />
            <input type="hidden" name="slot" value={slot} />
            <input type="hidden" name="date" value="" />
          </ActionForm>
        )}
      </DialogContent>
    </Dialog>
  );
}
