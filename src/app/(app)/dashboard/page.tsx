import { requireModule } from "@/features/permissions/queries";
import { PriorityDialog } from "@/features/dashboard/components/priority-dialog";
import { contributed } from "@/features/savings/schemas";
import { provisionPlan } from "@/features/savings/paydays";
import { QuickReserveForm } from "@/features/savings/components/savings-forms";
import { CountUp } from "@/components/count-up";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  GitCommitHorizontal,
  HandCoins,
  Landmark,
  ReceiptText,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { getAnalytics, getAnalyticsToday } from "@/features/analytics/queries";
import {
  CashFlowChart,
  MonthlyTrendChart,
} from "@/features/dashboard/components/dashboard-charts";
import { accountNetWorth, availableNetWorth, cashFlowPoints, spendableBalance } from "@/features/dashboard/summary";
import { dashboardPriorities } from "@/features/dashboard/priorities";
import { getDashboardBudgets } from "@/features/budgets/queries";
import { budgetProgress } from "@/features/budgets/schemas";
import { getDashboardSavings } from "@/features/dashboard/queries";
import { CardArtwork } from "@/features/accounts/components/card-artwork";
import { UpcomingReminders } from "@/features/dashboard/components/upcoming-reminders";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export const metadata = { title: "Inicio" };
const buildCommit = process.env.NEXT_PUBLIC_BUILD_COMMIT_SHA?.slice(0, 7);
const buildCommitMessage = process.env.NEXT_PUBLIC_BUILD_COMMIT_MESSAGE;
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const month = new Intl.DateTimeFormat("es", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const day = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const summaryCard = "row-span-3 grid min-w-0 grid-rows-subgrid gap-y-2 rounded-2xl border p-3 sm:p-5";
const summaryHeading = "flex items-start justify-between gap-2 text-sm font-medium";
const summaryAmount = "text-xl font-semibold leading-tight tracking-tight tabular-nums wrap-anywhere sm:text-2xl xl:text-3xl";

export default async function DashboardPage() {
  const { supabase } = await requireModule("dashboard");
  const [data, budgets, savings, staged] = await Promise.all([
    getAnalytics("dashboard"),
    getAnalyticsToday().then((today) =>
      getDashboardBudgets(`${today.slice(0, 7)}-01`),
    ),
    getDashboardSavings(),
    supabase.rpc("staged_purchase_totals"),
  ]);
  // Lo que me deben suma; lo que debo resta.
  const pendingLoans =
    savings.loans.reduce(
      (sum, loan) =>
        sum + (loan.direction === "borrowed" ? -1 : 1) * Math.round(loan.pending * 100),
      0,
    ) / 100;
  const owedDebts =
    savings.loans
      .filter((loan) => loan.direction === "borrowed")
      .reduce((sum, loan) => sum + Math.round(loan.pending * 100), 0) / 100;
  const accountsForAvailableWorth = data.accounts.map((account) => ({
    ...account,
    futureInstallments: data.futureInstallmentsByCard.get(account.id),
  }));
  const recordedWorth =
    Math.round((accountNetWorth(accountsForAvailableWorth) + pendingLoans + owedDebts) * 100) / 100;
  const stagedExposure = Math.round(accountsForAvailableWorth.reduce((total, account) => {
    if (account.type !== "credit_card") return total;
    const debtIncluded = Math.max(0, account.balance - (account.futureInstallments ?? 0));
    return total + Math.round(Math.min(debtIncluded, staged.data?.[account.id] ?? 0) * 100);
  }, 0)) / 100;
  const worth = (Math.round(recordedWorth * 100) + Math.round(stagedExposure * 100)) / 100;
  const monthlyNet = data.totals.income - data.totals.expense;
  const until = new Date(`${data.today}T00:00:00Z`);
  until.setUTCDate(until.getUTCDate() + 14);
  const end = until.toISOString().slice(0, 10);
  const upcoming = data.upcoming
    .filter((item) => item.date >= data.today && item.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcomingPayments = upcoming.filter((item) => item.amount < 0);
  const funds = spendableBalance(data.accounts, savings.goals);
  const availableWorth = availableNetWorth(worth, funds.reserved);
  const availableWorthAfterDebts = availableNetWorth(availableWorth, owedDebts);
  const cashFlow = cashFlowPoints(data.today, data.accounts, upcoming);
  const projected = cashFlow.at(-1)?.balance ?? 0;
  const lowest = Math.min(...cashFlow.map((point) => point.balance));
  const overdueLoans = savings.loans.filter(
    (loan) => loan.overdue && loan.direction === "lent",
  );
  const dueReserves = savings.goals.flatMap((goal) => {
    const plan = goal.account_id
      ? null
      : provisionPlan({ ...goal, balance: contributed(goal) }, data.today);
    return plan?.due ? [{ goal, plan }] : [];
  });
  const atRiskBudgets = budgets.filter((budget) => {
    const status = budgetProgress(budget.available, budget.spent).status;
    return status === "danger" || status === "exceeded";
  });
  const priorities = dashboardPriorities({
    overdueLoans: {
      count: overdueLoans.length,
      amount: overdueLoans.reduce((sum, loan) => sum + loan.pending, 0),
    },
    atRiskBudgets: {
      count: atRiskBudgets.length,
      amount: atRiskBudgets.reduce((sum, budget) => sum + budget.spent, 0),
    },
    lowestProjectedCash: lowest,
    upcomingCount: upcomingPayments.length,
    nextUpcomingDate: upcomingPayments[0]?.date,
  });
  const cardDebt = data.accounts
    .filter((account) => account.type === "credit_card")
    .reduce((sum, account) => sum + account.balance, 0);
  const openLoans = savings.loans
    .filter((loan) => loan.pending > 0)
    .sort(
      (a, b) => Number(b.overdue) - Number(a.overdue) || b.pending - a.pending,
    );
  const hasActivity = data.trend.some(
    (item) => item.income !== 0 || item.expense !== 0,
  );
  return (
    <div className="mx-auto w-full max-w-6xl min-w-0 space-y-6">
      <header>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-muted-foreground text-sm capitalize">
            {month.format(new Date(`${data.today}T00:00:00Z`))}
          </p>
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" size="sm" variant="outline">
                <GitCommitHorizontal aria-hidden /> Commit
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" aria-label="Commit de esta versión">
              <p className="font-medium">Commit de esta versión</p>
              {buildCommit ? (
                <div className="grid gap-1">
                  {buildCommitMessage && <p className="wrap-anywhere text-sm">{buildCommitMessage}</p>}
                  <code className="text-muted-foreground text-xs select-all">{buildCommit}</code>
                </div>
              ) : (
                <p className="text-muted-foreground">Commit no disponible.</p>
              )}
            </PopoverContent>
          </Popover>
        </div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          Tu hogar, de un vistazo
        </h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Tus saldos, el movimiento del mes y lo que viene.
        </p>
      </header>
      <UpcomingReminders />
      <section
        aria-label="Resumen financiero"
        className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <Link href="/accounts" className={`${summaryCard} border-transparent bg-primary text-primary-foreground transition-opacity hover:opacity-90`}>
          <h2 className={summaryHeading}>
            Patrimonio neto disponible
            <Wallet className="size-4 shrink-0 opacity-75" aria-hidden />
          </h2>
          <p className={summaryAmount}>
            <CountUp value={availableWorth} />
          </p>
          <p className="text-xs">
            Patrimonio incluyendo metas: <strong>{money.format(worth)}</strong>
          </p>
        </Link>
        <Link href="/loans?tab=debo" className={`${summaryCard} bg-card transition-colors hover:border-primary`}>
          <h2 className={`${summaryHeading} text-muted-foreground`}>
            Patrimonio después de deudas
            <HandCoins className="size-4 shrink-0" aria-hidden />
          </h2>
          <p className={summaryAmount}>
            <CountUp value={availableWorthAfterDebts} />
          </p>
          <p className="text-muted-foreground text-xs">
            {owedDebts > 0
              ? `Restando ${money.format(owedDebts)} que debes`
              : "No tienes deudas en «Debo»"}
          </p>
        </Link>
        <Link href="/transactions" className={`${summaryCard} bg-card transition-colors hover:border-primary`}>
          <h2 className={`${summaryHeading} text-muted-foreground`}>
            Ingresos del mes
            <ArrowDownLeft className="text-income size-4 shrink-0" aria-hidden />
          </h2>
          <p className={summaryAmount}>
            <CountUp value={data.totals.income} />
          </p>
          <p className="text-muted-foreground text-xs">
            Solo movimientos publicados
          </p>
        </Link>
        <Link href="/transactions" className={`${summaryCard} bg-card transition-colors hover:border-primary`}>
          <h2 className={`${summaryHeading} text-muted-foreground`}>
            Gastos del mes
            <ArrowUpRight className="text-expense size-4 shrink-0" aria-hidden />
          </h2>
          <p className={summaryAmount}>
            <CountUp value={data.totals.expense} />
          </p>
          <p className="text-muted-foreground text-xs">
            Balance del mes:{" "}
            <strong className={monthlyNet < 0 ? "text-expense" : "text-income"}>
              {money.format(monthlyNet)}
            </strong>
          </p>
        </Link>
      </section>
        <section
          aria-labelledby="balances-title"
          className="bg-card min-w-0 rounded-2xl border p-5 sm:p-6"
        >
          <h2 id="balances-title" className="font-semibold">
            Tu billetera
          </h2>
          <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <span>Disponible: {money.format(funds.available)}</span>
            <span>Total apartado: {money.format(funds.reserved)}</span>
            <span>Tarjetas: {money.format(cardDebt)}</span>
          </div>
          <p className="text-muted-foreground mt-2 text-xs">El disponible descuenta metas vinculadas a efectivo y cuentas bancarias; los apartados virtuales no están asociados a una cuenta.</p>
          {data.accounts.length === 0 ? (
            <div className="text-muted-foreground py-12 text-center text-sm">
              <Wallet className="mx-auto mb-3 size-8 opacity-50" aria-hidden />
              <p>Aún no tienes cuentas registradas.</p>
            </div>
          ) : (
            <ul className="divide-border mt-4 divide-y">
              {data.accounts.slice(0, 6).map((account) => (
                <li key={account.id}>
                <Link href={`/accounts/${account.id}`} className="hover:bg-muted/50 focus-visible:ring-ring flex items-center gap-3 rounded-lg py-3 transition-colors focus-visible:ring-2">
                  {account.type === "credit_card" ? (
                    <CardArtwork account={account} compact />
                  ) : (
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: account.color }}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {account.name}
                    </p>
                    {account.type === "credit_card" && (
                      <p className="text-muted-foreground text-xs">
                        Deuda de tarjeta
                      </p>
                    )}
                  </div>
                  <strong className="shrink-0 text-right text-sm tabular-nums">
                    {money.format(account.balance)}
                  </strong>
                </Link>
                </li>
              ))}
            </ul>
          )}
          {data.accounts.length > 0 && (
            <Link
              href="/accounts"
              className="text-primary mt-3 inline-flex items-center gap-1 text-xs font-medium"
            >
              Ver billetera <ChevronRight className="size-3.5" aria-hidden />
            </Link>
          )}
        </section>
      {stagedExposure > 0 && (
        <Link href="/accounts" className="bg-card hover:border-primary focus-visible:ring-ring block rounded-2xl border p-5 transition-colors focus-visible:ring-2">
          <h2 className="font-semibold">Patrimonio y compras staged</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 tabular-nums">
            <div>
              <dt className="text-muted-foreground text-xs">Patrimonio con toda la deuda registrada</dt>
              <dd className="mt-1 text-lg font-semibold">{money.format(recordedWorth - owedDebts)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">Patrimonio según pagos</dt>
              <dd className="mt-1 text-lg font-semibold">{money.format(worth - owedDebts)}</dd>
            </div>
          </dl>
          <p className="text-muted-foreground mt-2 text-sm">Compras staged por cubrir: {money.format(stagedExposure)}</p>
        </Link>
      )}
      <section
        aria-labelledby="priorities-title"
        className="bg-card rounded-2xl border p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="priorities-title" className="font-semibold">
              Lo importante ahora
            </h2>
            <p className="text-muted-foreground mt-1 text-xs">
              Prioridades que merecen una mirada hoy.
            </p>
          </div>
          <span className="text-muted-foreground text-xs">
            {day.format(new Date(`${data.today}T00:00:00Z`))}
          </span>
        </div>
        <div className="stagger mt-4 grid gap-3 lg:grid-cols-2">
          {priorities.map((priority) => {
            if (priority.kind === "clear")
              return (
                <div
                  key="clear"
                  className="border-income/30 bg-income/10 flex items-center gap-3 rounded-xl border p-4 text-sm"
                >
                  <CheckCircle2
                    className="text-income size-5 shrink-0"
                    aria-hidden
                  />
                  <div>
                    <p className="font-medium">Todo al día</p>
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      No hay vencimientos, presupuestos críticos ni saldo
                      previsto negativo.
                    </p>
                  </div>
                </div>
              );
            const content =
              priority.kind === "loan"
                ? {
                    title: `${priority.count} préstamo${priority.count === 1 ? "" : "s"} vencido${priority.count === 1 ? "" : "s"}`,
                    detail: `${money.format(priority.amount)} pendiente por recuperar`,
                    icon: Landmark,
                    tone: "border-expense/30 bg-expense/10",
                  }
                : priority.kind === "budget"
                  ? {
                      title: `${priority.count} presupuesto${priority.count === 1 ? "" : "s"} al límite`,
                      detail: "Ya alcanzó o superó el 90% de lo disponible",
                      icon: ReceiptText,
                      tone: "border-warning/30 bg-warning/10",
                    }
                  : priority.kind === "cash"
                    ? {
                        title: "El saldo previsto se vuelve negativo",
                        detail: `Podría bajar hasta ${money.format(priority.amount)}`,
                        icon: AlertTriangle,
                        tone: "border-expense/30 bg-expense/10",
                      }
                    : {
                        title: `${priority.count} pago${priority.count === 1 ? "" : "s"} próximo${priority.count === 1 ? "" : "s"}`,
                        detail: `El primero vence ${day.format(new Date(`${priority.date}T00:00:00Z`))}`,
                        icon: CalendarDays,
                        tone: "border-primary/30 bg-primary/10",
                      };
            const Icon = content.icon;
            const className = `${content.tone} group flex w-full items-center gap-3 rounded-xl border p-4 text-left transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-sm`;
            const trigger = <>
                <Icon className="size-5 shrink-0" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{content.title}</p>
                  <p className="text-muted-foreground mt-0.5 truncate text-xs">
                    {content.detail}
                  </p>
                </div>
                <ChevronRight
                  className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
            </>;
            if (priority.kind === "loan" || priority.kind === "upcoming") {
              return (
                <PriorityDialog key={priority.kind} title={priority.kind === "loan" ? "Préstamos vencidos" : "Pagos de los próximos 14 días"} trigger={trigger} className={className}>
                  <ul className="divide-y">
                    {priority.kind === "loan" ? overdueLoans.map((loan) => (
                      <li key={loan.id} className="grid gap-2 py-3">
                        <p className="font-semibold">{loan.debtor}</p>
                        <p className="text-expense">Pendiente {money.format(loan.pending)}</p>
                        {loan.expected_payment_date && <p>Venció el {day.format(new Date(`${loan.expected_payment_date}T00:00:00Z`))}</p>}
                        <p className="text-muted-foreground">Prestado {money.format(loan.amount)} · Abonado {money.format(loan.recovered)}</p>
                        {loan.notes && <p className="whitespace-pre-wrap break-words">{loan.notes}</p>}
                      </li>
                    )) : upcomingPayments.map((item) => (
                      <li key={`${item.kind}-${item.id}-${item.date}`} className="grid gap-1 py-3">
                        <div className="flex justify-between gap-3">
                          <p className="min-w-0 break-words font-semibold">{item.name}</p>
                          <strong className="shrink-0 tabular-nums">{money.format(Math.abs(item.amount))}</strong>
                        </div>
                        <p className="text-muted-foreground">{day.format(new Date(`${item.date}T00:00:00Z`))} · {item.kind === "card" ? "Pago de tarjeta" : "Pago recurrente"}</p>
                      </li>
                    ))}
                  </ul>
                </PriorityDialog>
              );
            }
            return <Link key={priority.kind} href={priority.href} className={className}>{trigger}</Link>;
          })}
        </div>
      </section>
      <section
        className="bg-card rounded-2xl border p-5 sm:p-6"
        aria-label="Presupuestos del mes"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Presupuestos del mes</h2>
            <p className="text-muted-foreground mt-1 text-xs">
              Mira de cerca lo que se acerca al límite.
            </p>
          </div>
          <Link
            href="/budgets"
            className="text-primary inline-flex items-center gap-1 text-xs font-medium"
          >
            Ver todos <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        </div>
        {budgets.length ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {budgets.map((budget) => {
              const progress = budgetProgress(budget.available, budget.spent);
              return (
                <Link href="/budgets" key={budget.id} className="rounded-lg transition-opacity hover:opacity-75">
                  <div className="mb-2 flex justify-between gap-2 text-sm">
                    <span>{budget.name}</span>
                    <span className="tabular-nums">
                      {money.format(budget.spent)} /{" "}
                      {money.format(budget.available)}
                    </span>
                  </div>
                  <progress
                    aria-label={budget.name}
                    max={100}
                    value={Math.min(100, progress.percent)}
                    className={`h-2 w-full ${progress.status === "exceeded" || progress.status === "danger" ? "accent-destructive" : progress.status === "warning" ? "accent-warning" : "accent-income"}`}
                  />
                  <p className="text-muted-foreground mt-1 text-xs">
                    {progress.percent.toFixed(0)}% utilizado
                  </p>
                </Link>
              );
            })}
          </div>
        ) : (
          <p className="text-muted-foreground mt-3 text-sm">
            Aún no hay presupuestos para este mes.
          </p>
        )}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="bg-card rounded-2xl border p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">Préstamos por cobrar</h2>
              <p className="mt-3 text-2xl font-semibold tabular-nums">
                {money.format(pendingLoans)}
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                {openLoans.length} activo{openLoans.length === 1 ? "" : "s"} ·{" "}
                {overdueLoans.length} vencido
                {overdueLoans.length === 1 ? "" : "s"}
              </p>
            </div>
            <Link
              href="/loans"
              className="text-primary inline-flex items-center gap-1 text-xs font-medium"
            >
              Ver préstamos <ChevronRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          {openLoans.length > 0 && (
            <ul className="divide-border mt-4 divide-y border-t">
              {openLoans.slice(0, 3).map((loan) => (
                <li key={loan.id}><Link href={`/loans${loan.direction === "borrowed" ? "?tab=debo" : ""}#${loan.id}`} className="hover:bg-muted/50 flex items-center gap-3 rounded-lg py-2.5">
                  <span
                    className={`size-2 shrink-0 rounded-full ${loan.overdue ? "bg-expense" : "bg-primary"}`}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {loan.direction === "borrowed" ? `Debes a ${loan.debtor}` : loan.debtor}
                  </span>
                  <strong className="text-sm tabular-nums">
                    {money.format(loan.pending)}
                  </strong>
                </Link></li>
              ))}
            </ul>
          )}
        </section>
        <section className="bg-card rounded-2xl border p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">Metas y reservas</h2>
            <Link
              href="/savings"
              className="text-primary inline-flex items-center gap-1 text-xs font-medium"
            >
              Ver metas <ChevronRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          {dueReserves.length > 0 && (
            <div className="border-primary/30 bg-primary/5 mt-3 rounded-xl border p-3">
              <p className="text-sm font-medium">Reservas de esta quincena</p>
              <ul className="mt-2 space-y-2">
                {dueReserves.map(({ goal, plan }) => (
                  <li key={goal.id}>
                    <QuickReserveForm goal={goal} amount={plan.perPayday} today={data.today} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {savings.goals.length ? (
            <ul className="mt-3 space-y-3">
              {savings.goals.slice(0, 4).map((goal) => (
                <li key={goal.id}>
                  <Link href={`/${goal.type === "provision" ? "provisions" : "savings"}#${goal.id}`} className="block rounded-lg transition-opacity hover:opacity-75">
                  <div className="flex justify-between gap-3 text-sm">
                    <span>{goal.name}</span>
                    <span>
                      {money.format(contributed(goal))} /{" "}
                      {money.format(goal.target_amount)}
                    </span>
                  </div>
                  <progress
                    aria-label={goal.name}
                    max={goal.target_amount}
                    value={Math.min(goal.target_amount, contributed(goal))}
                    className="accent-primary mt-1 h-2 w-full"
                  />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground mt-3 text-sm">
              Aún no hay metas o provisiones.
            </p>
          )}
        </section>
      </div>
      <div className="grid min-w-0 gap-6 lg:grid-cols-3">
        <section
          aria-labelledby="monthly-trend-title"
          className="bg-card min-w-0 rounded-2xl border p-5 sm:p-6 lg:col-span-3"
        >
          <h2 id="monthly-trend-title" className="font-semibold">
            Ingresos y gastos
          </h2>
          <p className="text-muted-foreground mt-1 mb-5 text-xs">
            La tendencia de los últimos 12 meses.
          </p>
          {hasActivity ? (
            <MonthlyTrendChart trend={data.trend} />
          ) : (
            <div className="text-muted-foreground grid min-h-64 place-content-center text-center text-sm">
              <Wallet className="mx-auto mb-3 size-8 opacity-50" aria-hidden />
              <p>Tu tendencia aparecerá al registrar movimientos.</p>
              <p className="mt-1 text-xs">
                Los pendientes no cuentan hasta confirmarse.
              </p>
            </div>
          )}
        </section>

      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="upcoming-title"
          className="bg-card rounded-2xl border p-5 sm:p-6"
        >
          <div className="flex items-center gap-2">
            <CalendarDays
              className="text-muted-foreground size-4"
              aria-hidden
            />
            <h2 id="upcoming-title" className="font-semibold">
              Próximos 14 días
            </h2>
          </div>
          <p className="text-muted-foreground mt-1 text-xs">
            Recurrentes y vencimientos de tarjetas.
          </p>
          {upcoming.length === 0 ? (
            <p className="text-muted-foreground py-10 text-center text-sm">
              No hay movimientos programados para estos días.
            </p>
          ) : (
            <ul className="divide-border mt-4 divide-y">
              {upcoming.map((item) => (
                <li
                  key={`${item.kind}-${item.id}-${item.date}`}
                >
                  <Link href={item.kind === "card" ? `/accounts/${item.id.split(":")[0]}` : "/settings"} className="hover:bg-muted/50 flex items-center gap-3 rounded-lg py-3">
                  <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-xl">
                    {item.kind === "card" ? (
                      <CreditCard className="size-4" aria-hidden />
                    ) : (
                      <CalendarDays className="size-4" aria-hidden />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.name}</p>
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      {day.format(new Date(`${item.date}T00:00:00Z`))} ·{" "}
                      {item.kind === "card" ? "Pago de tarjeta" : "Recurrente"}
                    </p>
                  </div>
                  <strong
                    className={`shrink-0 text-sm tabular-nums ${item.amount > 0 ? "text-income" : "text-expense"}`}
                  >
                    {item.amount > 0 ? "+" : "−"}
                    {money.format(Math.abs(item.amount))}
                  </strong>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {upcoming.some((item) => item.kind === "card") && (
            <p className="text-muted-foreground mt-3 text-xs">
              Tarjetas: según el estado de cuenta y los pagos registrados.
            </p>
          )}
        </section>
        <section
          aria-labelledby="cash-flow-title"
          className="bg-card rounded-2xl border p-5 sm:p-6"
        >
          <h2 id="cash-flow-title" className="font-semibold">
            Saldo previsto después de lo programado
          </h2>
          <p className="text-muted-foreground mt-1 text-xs">
            Efectivo y bancos con los movimientos de los próximos 14 días; no descuenta lo apartado para metas.
          </p>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p
                className={`text-2xl font-semibold tracking-tight tabular-nums ${projected < 0 ? "text-expense" : ""}`}
              >
                {money.format(projected)}
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                Saldo previsto
              </p>
            </div>
            <p className="text-muted-foreground text-xs tabular-nums">
              Hoy: {money.format(cashFlow[0]?.balance ?? 0)}
            </p>
          </div>
          {cashFlow.length > 1 ? (
            <div className="mt-4">
              <CashFlowChart points={cashFlow} />
            </div>
          ) : (
            <p className="text-muted-foreground mt-8 mb-6 text-sm">
              No hay cambios programados en tu efectivo o cuentas bancarias.
            </p>
          )}
          {lowest < 0 && (
            <p className="text-expense mt-3 text-xs" role="status">
              El saldo previsto baja hasta {money.format(lowest)}. Revisa los
              próximos pagos.
            </p>
          )}
          <p className="text-muted-foreground mt-3 text-xs">
            Este cálculo no incluye gastos o ingresos que aún no has programado.
          </p>
        </section>
      </div>
    </div>
  );
}
