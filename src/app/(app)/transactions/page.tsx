import Form from "next/form";
import { z } from "zod";
import { FilterPanel } from "@/components/ui/filter-panel";
import { ExportButtons } from "@/features/exports/components/export-buttons";
import Link from "next/link";
import { QuickEntry } from "@/features/transactions/components/quick-entry";
import { TransactionDialog } from "@/features/transactions/components/transaction-dialog";
import { BulkToolbar } from "@/features/transactions/components/bulk-toolbar";
import { MovementPeriodPicker } from "@/features/transactions/components/movement-period-picker";
import { PaymentMethodBadge } from "@/features/transactions/components/payment-method-badge";
import { CategoryIcon } from "@/features/catalogs/components/category-icon";
import { ConfirmScheduledMovement } from "@/features/transactions/components/confirm-scheduled-movement";
import {
  getTransactionOptions,
  getTransactions,
  type Filters,
} from "@/features/transactions/queries";

export const metadata = { title: "Movimientos" };
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const dateLabel = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const label = {
  income: "Ingreso",
  expense: "Gasto",
  transfer: "Transferencia",
  loan_out: "Préstamo",
  loan_repayment: "Abono",
  goal_contribution: "Aporte",
  goal_withdrawal: "Retiro",
};

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const first = (key: string) =>
    typeof raw[key] === "string" ? (raw[key] as string) : "";
  const date = z.string().date();
  const range = [date.safeParse(first("from")).data, date.safeParse(first("to")).data];
  if (range[0] && range[1] && range[0] > range[1]) range.reverse();
  const [from, to] = range;
  const filters: Filters = {
    from,
    to,
    type: first("type"),
    status: first("status"),
    account: first("account"),
    category: first("category"),
    method: first("method"),
    user: first("user"),
    project: first("project"),
    q: first("q"),
  };
  const openNew = first("new") === "1";
  const requestedPage = Number(first("page"));
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? Math.min(requestedPage, 10_000)
      : 1;
  function pageHref(next: number) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value) params.set(key, value);
    }
    if (next > 1) params.set("page", String(next));
    return params.size ? `/transactions?${params}` : "/transactions";
  }
  const [{ transactions, hasNextPage, patrimony }, options] = await Promise.all([
    getTransactions(filters, page),
    getTransactionOptions(),
  ]);
  const methods = new Map(options.methods.map((item) => [item.id, item]));
  const accounts = new Map(options.accounts.map((item) => [item.id, item.type]));
  const categories = new Map(options.categories.map((item) => [item.id, item]));
  const members = new Map(
    options.members.map((member) => [member.id, member.full_name]),
  );
  const transactionsByDay = Map.groupBy(transactions, (item) => item.date);
  const patrimonyByDay = Map.groupBy(patrimony, (item) => item.booked_on);
  const days = [...new Set([...transactionsByDay.keys(), ...patrimonyByDay.keys()])]
    .sort((a, b) => b.localeCompare(a));
  const selectClass =
    "border-input bg-background h-10 rounded-lg border px-2 text-sm";
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Movimientos</h1>
          <p className="text-muted-foreground text-sm">
            Ingresos, gastos y transferencias del hogar.
          </p>
        </div>
        {options.canEdit && (
          <div className="flex items-center gap-3">
            <div className="hidden md:block">
              <QuickEntry options={options} />
            </div>
            <TransactionDialog options={options} defaultOpen={openNew} />
          </div>
        )}
      </header>
      <MovementPeriodPicker filters={filters} today={options.today} />
      <ExportButtons target="transactions" />
      <FilterPanel>
        <Form
          action="/transactions"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="grid gap-1 text-xs">
            Desde
            <input
              className={selectClass}
              type="date"
              name="from"
              key={filters.from ?? "from"}
              defaultValue={filters.from}
            />
          </label>
          <label className="grid gap-1 text-xs">
            Hasta
            <input
              className={selectClass}
              type="date"
              name="to"
              key={filters.to ?? "to"}
              defaultValue={filters.to}
            />
          </label>
          <label className="grid gap-1 text-xs">
            Tipo
            <select
              className={selectClass}
              name="type"
              defaultValue={filters.type}
            >
              <option value="">Todos</option>
              <option value="income">Ingresos</option>
              <option value="expense">Gastos</option>
              <option value="transfer">Transferencias</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Estado
            <select
              name="status"
              defaultValue={filters.status}
              className={selectClass}
            >
              <option value="">Todos</option>
              <option value="posted">Publicados</option>
              <option value="pending">Pendientes</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Cuenta
            <select
              className={selectClass}
              name="account"
              defaultValue={filters.account}
            >
              <option value="">Todas</option>
              {options.accounts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Categoría
            <select
              className={selectClass}
              name="category"
              defaultValue={filters.category}
            >
              <option value="">Todas</option>
              {options.categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Método
            <select
              className={selectClass}
              name="method"
              defaultValue={filters.method}
            >
              <option value="">Todos</option>
              {options.methods.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Usuario
            <select
              className={selectClass}
              name="user"
              defaultValue={filters.user}
            >
              <option value="">Todos</option>
              {options.members.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.full_name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Proyecto
            <select
              name="project"
              defaultValue={filters.project}
              className={selectClass}
            >
              <option value="">Todos</option>
              {options.projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Buscar
            <input
              className={selectClass}
              name="q"
              defaultValue={filters.q}
              placeholder="Descripción"
            />
          </label>
          <button className="bg-secondary text-secondary-foreground rounded-lg px-4 py-2 text-sm font-medium sm:col-span-2 lg:col-span-4">
            Aplicar filtros
          </button>
        </Form>
      </FilterPanel>
      {options.canEdit && transactions.length > 0 && (
        <BulkToolbar categories={options.categories} />
      )}
      {days.length === 0 ? (
        <div className="bg-card rounded-2xl border border-dashed px-6 py-14 text-center">
          <p className="font-medium">No hay movimientos con estos filtros.</p>
          {options.canEdit && (
            <Link
              className="text-primary mt-2 inline-block text-sm underline"
              href="/transactions/new"
            >
              Registrar un movimiento
            </Link>
          )}
        </div>
      ) : (
        <div className="stagger space-y-5">
          {days.map((day) => {
            const items = transactionsByDay.get(day) ?? [];
            const income = items
              .filter(
                (item) => item.status === "posted" && item.type === "income",
              )
              .reduce((sum, item) => sum + Number(item.amount), 0);
            const expense = items
              .filter(
                (item) => item.status === "posted" && item.type === "expense",
              )
              .reduce((sum, item) => sum + Number(item.amount), 0);
            return (
              <section
                key={day}
                className="bg-card overflow-hidden rounded-2xl border"
              >
                <header className="bg-muted/40 flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <h2 className="font-medium capitalize">
                    {dateLabel.format(new Date(`${day}T00:00:00Z`))}
                  </h2>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    En esta página · Ingresos {money.format(income)} · Gastos{" "}
                    {money.format(expense)}
                  </p>
                </header>
                <ul className="divide-y">
                  {(patrimonyByDay.get(day) ?? []).map((row) => (
                    <li key={`${row.kind}:${row.plan_id}:${row.booked_on}`} className="bg-primary/5">
                      <details className="px-4 py-3">
                        <summary className="cursor-pointer text-sm">
                          <span className="inline-flex w-[calc(100%-1.25rem)] items-start justify-between gap-2 align-top">
                            <span className="min-w-0">
                              <span className="block break-words font-medium">{row.description || "Compra con tarjeta"}</span>
                              <span className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
                                <span className="bg-primary/15 text-primary rounded-full px-1.5 py-0.5 font-medium">Patrimonio</span>
                                <span>{row.kind === "installment" ? `Cuota ${row.installment}/${row.total_installments} al corte` : "Cuota staged"} · {row.card_name}</span>
                              </span>
                            </span>
                            <strong className="text-destructive shrink-0 tabular-nums">−{money.format(row.amount)}</strong>
                          </span>
                        </summary>
                        <p className="text-muted-foreground mt-3 text-xs">Ajuste informativo del patrimonio de Inicio.</p>
                        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                          <dt>Compra original</dt><dd>{row.purchase_on} · {money.format(row.purchase_amount)}</dd>
                          <dt>{row.kind === "installment" ? "Fecha de corte" : "Fecha del débito previsto"}</dt><dd>{row.booked_on}</dd>
                          <dt>Tarjeta</dt><dd>{row.card_name}</dd>
                          {row.kind === "installment" && <><dt>Monto de la cuota</dt><dd>{money.format(row.installment_amount)}</dd></>}
                          {row.kind === "staged" && row.source_name && <><dt>Cuenta prevista para el pago</dt><dd>{row.source_name}</dd></>}
                          {row.due_on && <><dt>Fecha de pago del corte</dt><dd>{row.due_on}</dd></>}
                        </dl>
                        {row.purchase_id && <Link href={`/transactions/${row.purchase_id}`} scroll={false} className="text-primary mt-3 inline-block text-sm underline">{row.kind === "installment" ? "Ver compra original" : "Ver compra y abonos"}</Link>}
                      </details>
                    </li>
                  ))}
                  {items.map((item) => {
                    const category = item.category_id
                      ? categories.get(item.category_id)
                      : undefined;
                    return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        {options.canEdit && (
                          <input
                            type="checkbox"
                            name="ids"
                            value={item.id}
                            form="bulk-transactions"
                            aria-label={`Seleccionar ${item.description || label[item.type]}`}
                            className="size-4 shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/transactions/${item.id}`}
                            prefetch={false}
                            scroll={false}
                            className="block truncate text-sm font-medium hover:underline"
                          >
                            {item.display ||
                              item.description ||
                              label[item.type]}
                          </Link>
                          <p className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
                            <span
                              className={`rounded-full px-1.5 py-0.5 font-medium ${item.type === "income" || item.type === "loan_repayment" ? "bg-income/15 text-income" : item.type === "expense" ? "bg-destructive/15 text-destructive" : item.type === "loan_out" ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground"}`}
                            >
                              {item.isProvision ? "Provisión" : label[item.type]}
                            </span>
                            <PaymentMethodBadge
                              transactionType={item.type}
                              method={item.payment_method_id ? methods.get(item.payment_method_id) : undefined}
                              accountType={accounts.get(item.account_id ?? item.destination_account_id ?? "")}
                            />
                            {item.isStaged && (
                              <span className="bg-primary/15 text-primary rounded-full px-1.5 py-0.5 font-medium">Staged</span>
                            )}
                            {category && (
                              <span className="flex items-center gap-1.5">
                                <CategoryIcon
                                  icon={category.icon}
                                  color={category.color}
                                  className="size-3.5"
                                />
                                {category.name}
                              </span>
                            )}
                            {item.status === "pending" ? "Pendiente ·" : ""}
                            {members.get(item.created_by) ?? "Usuario"}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          {options.canEdit &&
                            !item.card_payment_id &&
                            item.status === "posted" &&
                            ["income", "expense", "transfer"].includes(
                              item.type,
                            ) && (
                              <TransactionDialog
                                options={options}
                                transaction={item}
                                compact
                              />
                            )}
                          <span
                            className={`text-sm font-semibold tabular-nums ${item.type === "income" || item.type === "loan_repayment" ? "text-income" : item.type === "expense" || item.isProvision ? "text-destructive" : item.type === "loan_out" ? "text-warning" : "text-info"}`}
                          >
                            {item.type === "expense" || item.type === "loan_out" || item.isProvision
                              ? "−"
                              : item.type === "income" ||
                                  item.type === "loan_repayment"
                                ? "+"
                                : ""}
                            {money.format(Number(item.amount))}
                          </span>
                          {item.status === "pending" && options.canEdit && (
                            <ConfirmScheduledMovement
                              id={item.id}
                              date={item.date}
                              amount={Number(item.amount)}
                              editable={[
                                "income",
                                "expense",
                                "transfer",
                              ].includes(item.type)}
                            />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {(page > 1 || hasNextPage) && (
        <nav
          aria-label="Páginas de movimientos"
          className="flex flex-wrap items-center justify-center gap-3 text-sm"
        >
          {page > 1 && (
            <Link
              href={pageHref(page - 1)}
              className="hover:bg-accent rounded-lg border px-3 py-2"
            >
              Anterior
            </Link>
          )}
          <span className="text-muted-foreground">Página {page}</span>
          {hasNextPage && page < 10_000 && (
            <Link
              href={pageHref(page + 1)}
              className="hover:bg-accent rounded-lg border px-3 py-2"
            >
              Siguiente
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
