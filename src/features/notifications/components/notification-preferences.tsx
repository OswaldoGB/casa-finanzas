"use client";
import { ReminderActionForm } from "@/features/reminders/components/reminder-dialog";
import { saveCardNotificationPreferences, saveNotificationPreferences } from "../actions";
import type { NotificationPreference } from "../types";
export function NotificationPreferences({
  preferences,
  reminders,
  cards,
}: {
  preferences: NotificationPreference | null;
  reminders: boolean;
  cards: boolean;
}) {
  return (
    <section className="bg-card rounded-2xl border p-5">
      <h2 className="mb-4 font-semibold">Tus preferencias</h2>
      <ReminderActionForm action={saveNotificationPreferences}>
        {reminders && <label className="flex gap-2 text-sm">
          <input
            type="checkbox"
            name="shared_enabled"
            defaultChecked={preferences?.shared_enabled ?? true}
          />
          Recibir avisos de recordatorios compartidos del hogar
        </label>}
        <label className="flex gap-2 text-sm">
          <input
            type="checkbox"
            name="push_enabled"
            defaultChecked={preferences?.push_enabled ?? false}
          />
          Permitir envíos a mis dispositivos activados
        </label>
        <p className="text-muted-foreground text-xs">
          Desactivar el teléfono no elimina los avisos dentro de la app.
        </p>
      </ReminderActionForm>
      {cards && (
        <div className="mt-5 border-t pt-5">
          <h3 className="mb-3 font-medium">Cortes y vencimientos de tarjetas</h3>
          <ReminderActionForm action={saveCardNotificationPreferences}>
            <label className="flex gap-2 text-sm">
              <input type="checkbox" name="card_notice_on_cut" defaultChecked={preferences?.card_notice_on_cut ?? true} />
              El día de corte
            </label>
            {([7, 2, 0] as const).map((days) => (
              <label className="flex gap-2 text-sm" key={days}>
                <input type="checkbox" name={`card_notice_${days}`} defaultChecked={(preferences?.card_notice_days ?? [7, 2, 0]).includes(days)} />
                {days === 0 ? "El día de pago" : `${days} días antes del pago`}
              </label>
            ))}
          </ReminderActionForm>
        </div>
      )}
    </section>
  );
}
