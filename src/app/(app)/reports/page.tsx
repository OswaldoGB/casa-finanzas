import Link from "next/link";
import { ReportComparison } from "@/features/reports/components/report-comparison";
import { getReportComparison } from "@/features/reports/comparison-query";
import Form from "next/form";
import { FilterPanel } from "@/components/ui/filter-panel";
import { ExportButtons } from "@/features/exports/components/export-buttons";
import { getAnalytics } from "@/features/analytics/queries";
import {
  CategoryDonut,
  IncomeExpenseChart,
  NetWorthChart,
} from "@/features/reports/components/report-charts";
import { CategoryIcon } from "@/features/catalogs/components/category-icon";

export const metadata = { title: "Reportes" };
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const inputClass =
  "border-input bg-background h-10 rounded-lg border px-3 text-sm";

function AmountTable({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: { id: string; name: string; amount: number }[];
  empty: string;
}) {
  return (
    <section className="bg-card min-w-0 rounded-2xl border p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {rows.length ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full table-fixed text-sm">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="border-b">
                <th scope="col" className="py-2 text-left font-medium">
                  Nombre
                </th>
                <th scope="col" className="w-24 py-2 text-right font-medium">
                  Gastos
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id} className="border-b last:border-0">
                  <th scope="row" className="py-3 text-left font-normal">
                    <span className="block truncate">{item.name}</span>
                  </th>
                  <td className="w-24 py-3 text-right whitespace-nowrap tabular-nums">
                    {money.format(item.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-muted-foreground py-8 text-sm">{empty}</p>
      )}
    </section>
  );
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const from = typeof params.from === "string" ? params.from : undefined;
  const to = typeof params.to === "string" ? params.to : undefined;
  const [data, comparison] = await Promise.all([
    getAnalytics("reports", from, to),
    getReportComparison(from, to),
  ]);
  const previousMonthEnd = new Date(`${data.today.slice(0, 7)}-01T00:00:00Z`);
  previousMonthEnd.setUTCDate(0);
  const end = previousMonthEnd.toISOString().slice(0, 10);
  return (
    <div className="mx-auto w-full max-w-6xl min-w-0 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reportes</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Entiende cómo entra y sale el dinero del hogar.
          </p>
        </div>
        <FilterPanel id="report-filters">
          <Form action="/reports" className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-xs" htmlFor="report-from">
              Desde
              <input
                id="report-from"
                name="from"
                type="date"
                defaultValue={data.from}
                className={inputClass}
                required
              />
            </label>
            <label className="grid gap-1 text-xs" htmlFor="report-to">
              Hasta
              <input
                id="report-to"
                name="to"
                type="date"
                defaultValue={data.to}
                className={inputClass}
                required
              />
            </label>
            <button className="bg-primary text-primary-foreground h-10 rounded-lg px-4 text-sm font-medium">
              Aplicar
            </button>
          </Form>
        </FilterPanel>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/reports"
          className="hover:bg-accent rounded-lg border px-3 py-2 text-sm"
        >
          Mes en curso
        </Link>
        <Link
          href={`/reports?from=${end.slice(0, 7)}-01&to=${end}`}
          className="hover:bg-accent rounded-lg border px-3 py-2 text-sm"
        >
          Mes pasado completo
        </Link>
      </div>
      <ExportButtons
        target="reports"
        filters={{ from: data.from, to: data.to }}
      />
      <p className="text-muted-foreground text-xs">
        Los totales incluyen solo ingresos y gastos publicados. Las
        transferencias y los movimientos pendientes se excluyen.
      </p>
      <ReportComparison data={data} prior={comparison} />
      <section className="bg-card min-w-0 rounded-2xl border p-5">
        <h2 className="text-base font-semibold">Gastos por categoría</h2>
        <div className="mt-3 grid min-w-0 items-center gap-6 lg:grid-cols-2">
          <CategoryDonut categories={data.categories} />
          {data.categories.length ? (
            <div className="min-w-0">
              <table className="w-full table-fixed text-sm">
                <caption className="sr-only">
                  Gastos por categoría en el rango seleccionado
                </caption>
                <thead>
                  <tr className="border-b">
                    <th scope="col" className="py-2 text-left font-medium">
                      Categoría
                    </th>
                    <th
                      scope="col"
                      className="w-24 py-2 text-right font-medium"
                    >
                      Monto
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.categories.map((item) => (
                    <tr key={item.id} className="border-b last:border-0">
                      <th scope="row" className="py-3 text-left font-normal">
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden
                            className="grid size-6 shrink-0 place-items-center rounded-md"
                            style={{ backgroundColor: `${item.color}20` }}
                          >
                            <CategoryIcon
                              icon={item.icon}
                              color={item.color}
                              className="size-3.5"
                            />
                          </span>
                          <span className="truncate">{item.name}</span>
                        </span>
                      </th>
                      <td className="w-24 py-3 text-right whitespace-nowrap tabular-nums">
                        {money.format(item.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              Los gastos publicados aparecerán aquí al registrarlos.
            </p>
          )}
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="bg-card min-w-0 rounded-2xl border p-5">
          <h2 className="text-base font-semibold">
            Ingresos y gastos · 12 meses
          </h2>
          <p className="text-muted-foreground mt-1 mb-4 text-xs">
            Tendencia mensual hasta el final del rango seleccionado.
          </p>
          <IncomeExpenseChart trend={data.trend} />
        </section>
        <section className="bg-card min-w-0 rounded-2xl border p-5">
          <h2 className="text-base font-semibold">Evolución del patrimonio</h2>
          <p className="text-muted-foreground mt-1 mb-4 text-xs">
            Cuentas menos tarjetas, más lo que te deben y menos lo que debes.
          </p>
          <NetWorthChart netWorth={data.accounts.length ? data.netWorth : []} />
        </section>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <AmountTable
          title="Gastos por método de pago"
          rows={data.methods}
          empty="No hay gastos por método de pago en este período."
        />
        <section className="bg-card rounded-2xl border p-5">
          <h2 className="text-base font-semibold">Movimientos por usuario</h2>
          {data.users.length ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">
                  Ingresos y gastos por usuario en el rango seleccionado
                </caption>
                <thead>
                  <tr className="border-b text-left">
                    <th scope="col" className="py-2 font-medium">
                      Usuario
                    </th>
                    <th scope="col" className="text-right font-medium">
                      Ingresos
                    </th>
                    <th scope="col" className="text-right font-medium">
                      Gastos
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((item) => (
                    <tr key={item.id} className="border-b last:border-0">
                      <th scope="row" className="py-3 text-left font-normal">
                        {item.name}
                      </th>
                      <td className="text-right tabular-nums">
                        {money.format(item.income)}
                      </td>
                      <td className="text-right tabular-nums">
                        {money.format(item.expense)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-muted-foreground py-8 text-sm">
              No hay movimientos por usuario en este período.
            </p>
          )}
        </section>
      </div>
      <AmountTable
        title="Gastos por proyecto"
        rows={data.projects}
        empty="No hay gastos vinculados a proyectos en este período."
      />
    </div>
  );
}
