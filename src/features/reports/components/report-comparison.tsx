import Link from "next/link";
import { CategoryIcon } from "@/features/catalogs/components/category-icon";
import type { getAnalytics } from "@/features/analytics/queries";
import type { getReportComparison } from "../comparison-query";
import { compareCategories } from "../comparison";
import { formatUSD } from "@/lib/format";

const difference = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  signDisplay: "exceptZero",
});
const percentage = new Intl.NumberFormat("es-SV", {
  style: "percent",
  maximumFractionDigits: 1,
});
const signedPercentage = new Intl.NumberFormat("es-SV", {
  style: "percent",
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});
const date = new Intl.DateTimeFormat("es-SV", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const displayDate = (value: string) =>
  date.format(new Date(`${value}T00:00:00Z`));

export function ReportComparison({
  data,
  prior,
}: {
  data: Awaited<ReturnType<typeof getAnalytics>>;
  prior: Awaited<ReturnType<typeof getReportComparison>>;
}) {
  const metrics = [
    {
      label: "Ingresos",
      now: data.totals.income,
      previous: prior.income,
      color: "text-income",
    },
    {
      label: "Gastos",
      now: data.totals.expense,
      previous: prior.expense,
      color: "text-destructive",
    },
    {
      label: "Balance",
      now: data.totals.income - data.totals.expense,
      previous: prior.income - prior.expense,
      color: "",
    },
  ];
  const categories = compareCategories(
    data.categories,
    prior.categories,
    data.totals.expense,
  );
  const max = Math.max(
    1,
    ...categories.map((row) => Math.max(row.actual, row.prior)),
  );
  const increases = categories
    .filter((row) => row.change > 0)
    .sort((a, b) => b.change - a.change)
    .slice(0, 3);
  const reductions = categories
    .filter((row) => row.change < 0)
    .sort((a, b) => a.change - b.change)
    .slice(0, 3);
  const exceeded = prior.budgets.filter(
    (budget) => budget.spent > budget.available,
  );
  const savingsRate =
    data.totals.income > 0
      ? (data.totals.income - data.totals.expense) / data.totals.income
      : null;

  function href(id: string, range: { from: string; to: string }) {
    return `/transactions?${new URLSearchParams({
      ...range,
      type: "expense",
      status: "posted",
      category: id,
    })}`;
  }

  return (
    <>
      <section aria-labelledby="period-comparison" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="period-comparison" className="font-semibold">
              Comparación con el período anterior
            </h2>
            <p className="text-muted-foreground text-xs">
              {displayDate(data.from)} – {displayDate(data.to)} frente a{" "}
              {displayDate(prior.previous.from)} –{" "}
              {displayDate(prior.previous.to)}
            </p>
          </div>
          {savingsRate !== null && (
            <p className="text-muted-foreground text-xs">
              Margen del período{" "}
              <strong className="text-foreground">
                {percentage.format(savingsRate)}
              </strong>
            </p>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {metrics.map(({ label, now, previous, color }) => {
            const delta = Math.round((now - previous) * 100) / 100;
            return (
              <div
                key={label}
                className="bg-card min-w-0 rounded-2xl border p-5"
              >
                <h3 className="text-muted-foreground text-sm">{label}</h3>
                <p
                  className={`mt-2 text-2xl font-semibold tabular-nums ${color}`}
                >
                  {formatUSD(now)}
                </p>
                <p className="text-muted-foreground mt-2 text-xs">
                  Anterior {formatUSD(previous)}
                </p>
                <p className="mt-1 text-sm font-medium tabular-nums">
                  {difference.format(delta)}
                  {previous !== 0
                    ? ` · ${signedPercentage.format(delta / Math.abs(previous))}`
                    : delta !== 0
                      ? " · Sin base porcentual"
                      : ""}
                </p>
              </div>
            );
          })}
        </div>
      </section>
      <section
        className="bg-card min-w-0 space-y-4 rounded-2xl border p-4 sm:p-5"
        aria-label="Comparativo de categorías"
      >
        <div>
          <h2 className="font-semibold">En qué se fue el dinero</h2>
          <p className="text-muted-foreground text-xs">
            Gasto actual, gasto anterior y participación en el total del
            período.
          </p>
        </div>
        {(increases.length > 0 || reductions.length > 0) && (
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              { label: "Mayores aumentos", rows: increases },
              { label: "Mayores reducciones", rows: reductions },
            ].map(
              ({ label, rows }) =>
                rows.length > 0 && (
                  <div
                    key={label}
                    className="bg-muted/50 space-y-1 rounded-xl p-3 text-sm"
                  >
                    <h3 className="font-medium">{label}</h3>
                    {rows.map((row) => (
                      <p key={row.id} className="flex justify-between gap-2">
                        <span>{row.name}</span>
                        <span className="shrink-0 tabular-nums">
                          {difference.format(row.change)}
                        </span>
                      </p>
                    ))}
                  </div>
                ),
            )}
          </div>
        )}
        {exceeded.length > 0 && (
          <div className="bg-warning/10 rounded-xl p-3 text-sm">
            <h3 className="font-medium">Presupuestos del mes excedidos</h3>
            <ul className="mt-1">
              {exceeded.map((budget) => (
                <li key={budget.id}>
                  {budget.name} · {formatUSD(budget.spent - budget.available)}{" "}
                  por encima
                </li>
              ))}
            </ul>
          </div>
        )}
        {categories.length === 0 && (
          <p className="text-muted-foreground text-sm">
            Sin gastos publicados en estos períodos.
          </p>
        )}
        <ul className="divide-y">
          {categories.map((row) => (
            <li
              key={row.id}
              className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center"
            >
              <div className="min-w-0">
                <h3 className="flex items-center gap-2 text-sm font-medium">
                  <CategoryIcon
                    icon={row.icon}
                    color={row.color}
                    className="size-4 shrink-0"
                  />
                  <span className="break-words">{row.name}</span>
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {percentage.format(row.share)}
                  </span>
                </h3>
                <div aria-hidden className="mt-2 space-y-1">
                  <div className="bg-muted h-1.5 rounded-full">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${(100 * row.actual) / max}%`,
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                  <div className="bg-muted h-1.5 rounded-full">
                    <div
                      className="bg-muted-foreground/55 h-full rounded-full"
                      style={{ width: `${(100 * row.prior) / max}%` }}
                    />
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-x-2 text-xs tabular-nums sm:text-right">
                <span>
                  Actual{" "}
                  <strong className="block text-sm">
                    {prior.canDrillDown && row.actual > 0 ? (
                      <Link
                        href={href(row.id, { from: data.from, to: data.to })}
                        className="text-primary underline"
                      >
                        {formatUSD(row.actual)}
                      </Link>
                    ) : (
                      formatUSD(row.actual)
                    )}
                  </strong>
                </span>
                <span>
                  Anterior{" "}
                  <strong className="block text-sm">
                    {prior.canDrillDown && row.prior > 0 ? (
                      <Link
                        href={href(row.id, prior.previous)}
                        className="text-primary underline"
                      >
                        {formatUSD(row.prior)}
                      </Link>
                    ) : (
                      formatUSD(row.prior)
                    )}
                  </strong>
                </span>
                <span>
                  Cambio{" "}
                  <strong className="block text-sm">
                    {difference.format(row.change)}
                  </strong>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
