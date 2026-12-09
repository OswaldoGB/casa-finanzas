import { formatUSD } from "@/lib/format";
import type { projectCashCalendar } from "../logic";

const dateFormat = new Intl.DateTimeFormat("es-SV", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const dateLabel = (value: string) =>
  dateFormat.format(new Date(`${value}T00:00:00Z`));
const labels = {
  recurring: "Recurrente",
  card: "Pago de tarjeta",
  installment: "Cuota de tarjeta",
  scenario: "Escenario",
  staged: "Abono staged programado",
};

export function CashCalendar({
  calendar,
  reserved,
}: {
  calendar: ReturnType<typeof projectCashCalendar>;
  reserved?: number;
}) {
  return (
    <section className="space-y-4" aria-labelledby="cash-calendar">
      <header>
        <h2 id="cash-calendar" className="font-semibold">
          Calendario de caja
        </h2>
        <p className="text-muted-foreground text-sm">
          Hasta el {dateLabel(calendar.end)}. Incluye movimientos con fecha
          prevista.
        </p>
      </header>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="bg-card rounded-xl border p-4">
          <dt className="text-muted-foreground text-sm">Efectivo hoy</dt>
          <dd className="text-xl font-semibold tabular-nums">
            {formatUSD(calendar.initial)}
          </dd>
          {reserved !== undefined && (
            <dd className="text-muted-foreground text-xs">
              {formatUSD(reserved)} apartados en metas
            </dd>
          )}
        </div>
        <div className="bg-card rounded-xl border p-4">
          <dt className="text-muted-foreground text-sm">
            Saldo más bajo · {dateLabel(calendar.lowest.date)}
          </dt>
          <dd
            className={`text-xl font-semibold tabular-nums ${calendar.lowest.balance < 0 ? "text-destructive" : ""}`}
          >
            {formatUSD(calendar.lowest.balance)}
          </dd>
        </div>
        <div className="bg-card rounded-xl border p-4">
          <dt className="text-muted-foreground text-sm">
            Saldo al final del período
          </dt>
          <dd className="text-xl font-semibold tabular-nums">
            {formatUSD(calendar.final)}
          </dd>
        </div>
      </dl>
      <div className="bg-card rounded-2xl border p-4">
        {calendar.days.length ? (
          <ol className="divide-y">
            {calendar.days.map((day) => (
              <li key={day.date} className="py-3">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <time dateTime={day.date} className="font-semibold">
                    {dateLabel(day.date)}
                  </time>
                  <span>
                    Saldo del día{" "}
                    <strong
                      className={day.balance < 0 ? "text-destructive" : ""}
                    >
                      {formatUSD(day.balance)}
                    </strong>
                  </span>
                </div>
                <ul className="mt-2 space-y-2">
                  {day.events.map((event, index) => (
                    <li
                      key={`${event.kind}:${index}`}
                      className="flex justify-between gap-2 text-sm"
                    >
                      <div className="min-w-0 break-words">
                        {event.name}
                        <span className="text-muted-foreground block text-xs">
                          {labels[event.kind]}
                        </span>
                      </div>
                      <strong
                        className={`shrink-0 tabular-nums ${event.amount < 0 ? "text-destructive" : "text-income"}`}
                      >
                        {event.amount > 0 ? "+" : "−"}
                        {formatUSD(Math.abs(event.amount))}
                      </strong>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-muted-foreground text-sm">
            No hay movimientos previstos para estos días.
          </p>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        Los gastos de presupuesto sin fecha se muestran en la vista mensual. Los
        cobros de préstamos entran al calendario al simularlos o al recibirse.
      </p>
    </section>
  );
}
