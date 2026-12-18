import Link from "next/link";
import { ArrowDownToLine, CalendarClock, Car, ChevronRight, Clock3, House, PiggyBank, Plane, Shield, Wallet, type LucideIcon } from "lucide-react";
import { getSavings } from "@/features/savings/queries";
import { provisionPlan } from "@/features/savings/paydays";
import { provisionPreview } from "@/features/savings/provision-preview";
import { approveIncomeProvision } from "@/features/savings/income-provision-actions";
import { IncomeProvisionPanel } from "@/features/savings/components/income-provision-panel";
import { AdvanceProvisionDialog } from "@/features/savings/components/advance-provision-dialog";
import { NewProvisionDialog } from "@/features/savings/components/new-provision-dialog";
import { ProvisionHistory } from "@/features/savings/components/provision-history";
import { DeleteGoalForm, GoalForm, GoalOperationForm, RedeemExpenseForm, RestartProvisionForm } from "@/features/savings/components/savings-forms";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionForm } from "@/features/projects/components/action-form";
import { formatUSD } from "@/lib/format";

export const metadata = { title: "Provisiones" };
const shortDate = new Intl.DateTimeFormat("es-SV", { day: "numeric", month: "short", timeZone: "UTC" });
const dateLabel = (date: string) => shortDate.format(new Date(`${date}T12:00:00Z`));
const fundIcons = new Map<string, LucideIcon>([
  ["piggy-bank", PiggyBank],
  ["plane", Plane],
  ["car", Car],
  ["shield", Shield],
  ["house", House],
]);

export default async function ProvisionsPage() {
  const data = await getSavings("provision");
  const funds = data.goals;
  const byId = new Map(funds.map((fund) => [fund.id, fund]));
  const accounts = new Map(data.accounts.map((account) => [account.id, account.name]));
  const pending = data.provisionEntries.filter((entry) => byId.has(entry.goal_id))
    .sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on));
  const month = data.today.slice(0, 7);
  const limit = new Date(`${data.today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + 30);
  const through = limit.toISOString().slice(0, 10);
  const schedule = funds.flatMap((fund) => {
    const rule = data.provisionRules.find((item) => item.goal_id === fund.id);
    if (!rule) {
      const plan = provisionPlan(fund, data.today);
      return plan && plan.perPayday > 0 ? [{
        fund, date: plan.due ? plan.payday : plan.nextPayday, amount: plan.perPayday, label: "Sugerido",
      }] : [];
    }
    const income = data.incomeRules.find((item) => item.id === rule.income_rule_id && item.is_active);
    const first = rule.next_date ?? income?.next_run_date;
    const frequency = rule.frequency ?? income?.frequency;
    if (!first || !frequency) return [];
    return provisionPreview({
      first, starts: rule.starts_on > data.today ? rule.starts_on : data.today,
      anchor: income?.start_date ?? rule.starts_on, end: income?.end_date ?? null,
      frequency, interval: income?.interval_count ?? 1, calculation: rule.calculation,
      value: rule.value, missing: rule.uncapped ? Infinity : fund.target_amount - fund.balance, targetDate: fund.target_date,
      income: income?.amount ?? null, available: undefined,
      through: first > through ? first : through,
      advanceOn: rule.next_advance_on,
    }).map(({ date, requested }) => ({
      fund, date, amount: requested, label: date === rule.next_advance_on
        ? `Adelantado del ${dateLabel(first)} · ${rule.automatic ? "Automático" : "Por confirmar"}`
        : income ? `Al recibir ${income.name}` : rule.automatic ? "Automático" : "Por confirmar",
    }));
  }).sort((a, b) => a.date.localeCompare(b.date) || a.fund.name.localeCompare(b.fund.name));
  const upcoming = schedule.filter((item) => item.date <= through);
  const metrics = [
    { label: "Apartado en fondos", amount: funds.reduce((sum, fund) => sum + fund.balance, 0), icon: Wallet },
    { label: "Aportes pendientes", amount: pending.reduce((sum, entry) => sum + entry.pending, 0), icon: Clock3 },
    { label: "Estimado próximos 30 días", amount: upcoming.filter((item) => item.date >= data.today).reduce((sum, item) => sum + item.amount, 0), icon: CalendarClock },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Provisiones</h1>
          <p className="text-muted-foreground mt-1 text-sm">Aparta dinero para gastos previstos y consulta lo disponible en cada fondo.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/savings" className="rounded-lg border px-3 py-2 text-sm">Ver ahorros</Link>
          {data.canEdit && (
            <NewProvisionDialog
              accounts={data.accounts}
              today={data.today}
              scheduleData={data.canOperate && !data.provisionsUnavailable ? { incomeRules: data.incomeRules, provisionAvailable: data.provisionAvailable } : undefined}
            />
          )}
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {metrics.map(({ label, amount, icon: Icon }, index) => (
          <div key={label} className={`bg-card rounded-2xl border p-3 sm:p-5 ${index === 0 ? "col-span-2 sm:col-span-1" : ""}`}>
            <dt className="text-muted-foreground flex items-center justify-between gap-2 text-sm">{label}<Icon className="text-primary size-4 shrink-0" aria-hidden /></dt>
            <dd className="mt-2 text-xl font-semibold tabular-nums sm:text-2xl">{formatUSD(amount)}</dd>
          </div>
        ))}
      </dl>

      {data.provisionsUnavailable && <p role="status" className="text-muted-foreground text-sm">La programación no está disponible por ahora. Puedes consultar tus fondos y sus saldos.</p>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        <section aria-labelledby="pending-provisions" className="bg-card rounded-2xl border p-4 sm:p-5">
          <h2 id="pending-provisions" className="font-semibold">Pendientes de apartar {pending.length > 0 && <span className="text-muted-foreground text-sm">· {pending.length}</span>}</h2>
          {pending.length === 0 ? <p className="text-muted-foreground mt-2 text-sm">No hay aportes pendientes.</p> : (
            <ul className="mt-2 max-h-80 divide-y overflow-auto">
              {pending.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div className="min-w-0">
                    <Link href={`#${entry.goal_id}`} className="break-words font-medium hover:underline">{byId.get(entry.goal_id)?.name}</Link>
                    <p className="text-muted-foreground text-xs">{dateLabel(entry.scheduled_on)} · {formatUSD(entry.pending)} pendientes
                      {entry.applied > 0 && ` · ${formatUSD(entry.applied)} apartados`}</p>
                  </div>
                  {data.canOperate && <ActionForm action={approveIncomeProvision} className="shrink-0" label="Apartar">
                    <input type="hidden" name="id" value={entry.id} />
                  </ActionForm>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="upcoming-provisions" className="bg-card rounded-2xl border p-4 sm:p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <h2 id="upcoming-provisions" className="font-semibold">Próximos aportes</h2>
          {upcoming.length === 0 ? <p className="text-muted-foreground mt-2 text-sm">No hay aportes previstos en los próximos 30 días.</p> : (
            <ul className="mt-2 max-h-80 divide-y overflow-auto">
              {upcoming.map(({ fund, date, amount, label }) => (
                <li key={`${fund.id}:${date}`} className="py-2.5">
                  <Link href={`#${fund.id}`} className="hover:text-primary flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{fund.name}</p>
                      <p className="text-muted-foreground text-xs">{date < data.today ? "Vencido · " : ""}{dateLabel(date)} · {label}</p>
                    </div>
                    <span className="flex shrink-0 items-center gap-1 font-semibold tabular-nums">{formatUSD(amount)}<ChevronRight className="size-4" aria-hidden /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="provision-funds" className="min-w-0 space-y-3 lg:col-start-1 lg:row-start-2">
          <h2 id="provision-funds" className="text-lg font-semibold">Tus fondos</h2>
          {funds.length === 0 && <p className="bg-card text-muted-foreground rounded-2xl border p-6 text-sm">Todavía no hay provisiones.</p>}
          <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {funds.map((fund) => {
              const FundIcon = fundIcons.get(fund.icon) ?? PiggyBank;
              const rule = data.provisionRules.find((item) => item.goal_id === fund.id);
              const uncapped = rule?.uncapped;
              const next = schedule.find((entry) => entry.fund.id === fund.id);
              const spent = data.goalExpenses
                .filter((expense) => expense.goalId === fund.id && expense.date.startsWith(month))
                .reduce((sum, expense) => sum + expense.amount, 0);
              return (
                <article id={fund.id} key={fund.id} className="bg-card min-w-0 scroll-mt-4 space-y-4 rounded-2xl border p-4 sm:p-5">
                  <header className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted" style={{ color: fund.color }}><FundIcon className="size-5" aria-hidden /></span>
                      <div className="min-w-0">
                        <h3 className="break-words font-semibold">{fund.name}</h3>
                        <p className="text-muted-foreground text-xs">{fund.account_id ? accounts.get(fund.account_id) ?? "Cuenta vinculada" : "Apartado virtual"}</p>
                      </div>
                    </div>
                    <div className="shrink-0">
                      <p className="text-muted-foreground text-xs">Disponible en el fondo</p>
                      <p className="text-xl font-semibold tabular-nums">{formatUSD(fund.balance)}</p>
                    </div>
                  </header>
                  {!uncapped && <progress className="accent-primary block h-2 w-full" max={fund.target_amount} value={Math.max(0, Math.min(fund.target_amount, fund.balance))} aria-label={`Reserva de ${fund.name}`} />}
                  <dl className="grid grid-cols-2 gap-3 border-b pb-3 text-xs tabular-nums sm:grid-cols-3">
                    <div><dt className="text-muted-foreground">Tope de aportes</dt><dd className="mt-1 font-semibold">{uncapped ? "Sin tope" : formatUSD(fund.target_amount)}</dd></div>
                    <div><dt className="text-muted-foreground">Gastado este mes</dt><dd className="mt-1 font-semibold">{formatUSD(spent)}</dd></div>
                    <div><dt className="text-muted-foreground">Próximo aporte</dt><dd className="mt-1 font-semibold">{next ? `${dateLabel(next.date)} · ${formatUSD(next.amount)}` : "Sin fecha prevista"}</dd></div>
                  </dl>
                  {data.canOperate && (
                    <div className="flex flex-wrap gap-2">
                      <Dialog>
                        <DialogTrigger className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm"><ArrowDownToLine className="size-4" aria-hidden /> Apartar o retirar</DialogTrigger>
                        <DialogContent className="max-h-[85svh] overflow-y-auto"><DialogTitle>{fund.name}</DialogTitle>
                          <GoalOperationForm goal={fund} accounts={data.accounts} today={data.today} />
                        </DialogContent>
                      </Dialog>
                      {rule?.frequency && !rule.income_rule_id && rule.next_date && rule.next_date > data.today && (
                        <AdvanceProvisionDialog goal={fund.id} name={fund.name} today={data.today} slot={rule.next_date}
                          advanceOn={rule.next_advance_on} automatic={rule.automatic} />
                      )}
                      {fund.balance > 0 && (
                        <Dialog>
                          <DialogTrigger className="rounded-lg border px-3 py-2 text-sm">Cargar gasto</DialogTrigger>
                          <DialogContent className="max-h-[85svh] overflow-y-auto"><DialogTitle>Cargar gasto · {fund.name}</DialogTitle>
                            <RedeemExpenseForm goal={fund} expenses={data.expenses} exclude={data.goalExpenses.map((expense) => expense.expenseId)} />
                          </DialogContent>
                        </Dialog>
                      )}
                    </div>
                  )}
                  <IncomeProvisionPanel goal={fund} data={data} today={data.today} />
                  <ProvisionHistory id={fund.id} canOperate={data.canOperate} />
                  {data.canEdit && (
                    <details className="rounded-xl border px-3 py-2">
                      <summary className="cursor-pointer text-sm font-medium">Editar fondo</summary>
                      <div className="mt-3 space-y-3">
                        <GoalForm goal={fund} fixedType="provision" accounts={data.accounts} today={data.today} />
                        {data.canOperate && <RestartProvisionForm goal={fund} expenses={data.expenses} />}
                        <DeleteGoalForm goal={fund} />
                      </div>
                    </details>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
