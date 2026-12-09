import { IncomeProvisionPanel } from "@/features/savings/components/income-provision-panel";
import Link from "next/link";
import { ExportButtons } from "@/features/exports/components/export-buttons";
import { unredeemGoalExpense } from "@/features/savings/actions";
import { getSavings } from "@/features/savings/queries";
import { contributed, suggestedMonthly } from "@/features/savings/schemas";
import {
  GoalForm,
  GoalOperationForm,
  DeleteGoalForm,
  RestartProvisionForm,
  RedeemExpenseForm,
} from "@/features/savings/components/savings-forms";
import { provisionPlan } from "@/features/savings/paydays";
import { formatUSD } from "@/lib/format";
import { ActionForm } from "@/features/projects/components/action-form";
import { linkProjectGoal } from "@/features/projects/funding-actions";
export const metadata = { title: "Ahorros y reservas" };
export default async function SavingsPage() {
  const data = await getSavings();
  const reserved = data.goals
    .filter((g) => g.type === "provision" && !g.account_id)
    .reduce((sum, g) => sum + g.balance, 0);
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Ahorros y reservas</h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Aparta para tus metas y para compras que ya sabes que vendrán.
          {reserved > 0 &&
            ` Tienes ${formatUSD(reserved)} reservado dentro de tus cuentas.`}
        </p>
      </header>
      <ExportButtons target="savings" />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <section
          className="stagger grid gap-4 sm:grid-cols-2"
          aria-label="Metas y provisiones"
        >
          {data.goals.length ? (
            data.goals.map((goal) => {
              // Avance = lo aportado; lo gastado en la meta no la hace retroceder.
              const saved = contributed(goal);
              const project = data.goalProjects.get(goal.id);
              const percent = Math.min(
                100,
                Math.max(0, (saved / goal.target_amount) * 100),
              );
              const monthly = suggestedMonthly(
                goal.target_amount,
                saved,
                data.today,
                goal.target_date,
              );
              const hasIncomeRule = data.provisionRules.some((rule) => rule.goal_id === goal.id);
              const plan = hasIncomeRule ? null : provisionPlan({ ...goal, balance: saved }, data.today);
              const period = goal.cadence === "mensual" ? "este mes" : "esta quincena";
              return (
                <article
                  key={goal.id}
                  id={goal.id}
                  className="bg-card min-w-0 rounded-2xl border p-5"
                >
                  <div className="flex items-center gap-4">
                    <svg
                      viewBox="0 0 44 44"
                      className="size-16 shrink-0 -rotate-90"
                      role="img"
                      aria-label={`${percent.toFixed(0)}% de la meta`}
                    >
                      <circle
                        cx="22"
                        cy="22"
                        r="18"
                        fill="none"
                        stroke="currentColor"
                        className="text-muted"
                        strokeWidth="4"
                      />
                      <circle
                        cx="22"
                        cy="22"
                        r="18"
                        fill="none"
                        stroke={goal.color}
                        strokeWidth="4"
                        pathLength="100"
                        strokeDasharray={`${percent} 100`}
                      />
                    </svg>
                    <div>
                      <p className="text-muted-foreground text-xs">
                        {goal.type === "provision"
                          ? "Provisión"
                          : "Meta de ahorro"}
                      </p>
                      <h2 className="mt-1 font-semibold">{goal.name}</h2>
                      {project && <Link href={`/projects/${project.id}`} className="text-primary text-xs underline">{project.name}</Link>}
                      <p className="text-sm">{percent.toFixed(0)}%</p>
                    </div>
                  </div>
                  <p className="mt-4 text-xl font-semibold tabular-nums">
                    {formatUSD(saved)}{" "}
                    <span className="text-muted-foreground text-sm font-normal">
                      aportado de {formatUSD(goal.target_amount)}
                    </span>
                  </p>
                  {goal.spent > 0 && (
                    <p className="text-muted-foreground mt-1 text-sm tabular-nums">
                      Gastado {formatUSD(goal.spent)} · Queda apartado{" "}
                      <strong className="text-foreground">{formatUSD(goal.balance)}</strong>
                    </p>
                  )}
                  {plan ? (
                    <p
                      className={`mt-2 text-sm ${plan.due ? "text-primary font-medium" : "text-muted-foreground"}`}
                    >
                      {plan.missing === 0
                        ? "Reserva completa. Cuando lo compres, ligas el gasto y vuelve a empezar."
                        : plan.due
                          ? `Te toca apartar ${formatUSD(plan.perPayday)} ${period}.`
                          : `Al día. Próximo aporte: ${formatUSD(plan.perPayday)} el ${plan.nextPayday}.`}
                    </p>
                  ) : (
                  <p className="text-muted-foreground mt-2 text-sm">
                    {monthly === null
                      ? "Agrega una fecha para calcular el aporte mensual."
                      : monthly === 0
                        ? "Objetivo alcanzado."
                        : `Aporte sugerido: ${formatUSD(monthly)} al mes`}
                  </p>
                  )}
                  {goal.last_purchase_date && (
                    <p className="text-muted-foreground mt-1 text-xs">
                      Última compra: {goal.last_purchase_date}
                    </p>
                  )}
                  {goal.target_date && (
                    <p className="text-muted-foreground mt-1 text-xs">
                      Fecha objetivo: {goal.target_date}
                    </p>
                  )}
                  <p className="text-muted-foreground mt-2 text-xs">
                    {goal.account_id
                      ? "Dinero en cuenta vinculada"
                      : "Apartado virtual; no altera el saldo bancario"}
                  </p>
                  {goal.type === "provision" && goal.account_id && (
                    <IncomeProvisionPanel goal={goal} today={data.today} data={data} />
                  )}
                  {goal.type === "goal" && !project && data.availableProjects.length > 0 && (
                    <details className="mt-4">
                      <summary className="cursor-pointer text-sm font-medium">Vincular a un viaje o proyecto</summary>
                      <ActionForm action={linkProjectGoal} label="Vincular meta" className="mt-2 space-y-2">
                        <input type="hidden" name="goal" value={goal.id} />
                        <input type="hidden" name="from_savings" value="1" />
                        <label className="grid gap-1 text-sm">
                          Viaje o proyecto
                          <select name="project" defaultValue="" required className="bg-background w-full rounded-lg border px-3 py-2">
                            <option value="">Elige un proyecto</option>
                            {data.availableProjects.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                          </select>
                        </label>
                      </ActionForm>
                    </details>
                  )}
                  {data.canOperate && (
                    <details className="mt-4">
                      <summary className="cursor-pointer text-sm">
                        Aportar o retirar
                      </summary>
                      <div className="mt-3">
                        <GoalOperationForm
                          goal={goal}
                          today={data.today}
                          accounts={data.accounts}
                        />
                      </div>
                    </details>
                  )}
                  {(() => {
                    const spent = data.goalExpenses.filter((e) => e.goalId === goal.id);
                    if (!spent.length) return null;
                    const total = spent.reduce((sum, e) => sum + Math.round(e.amount * 100), 0) / 100;
                    return (
                      <details className="mt-4">
                        <summary className="cursor-pointer text-sm">
                          Gastado en esta meta: <strong className="tabular-nums">{formatUSD(total)}</strong> ({spent.length})
                        </summary>
                        <ul className="mt-3 divide-y rounded-lg border text-sm">
                          {spent.map((e) => (
                            <li key={e.id} className="flex items-center gap-3 px-3 py-2">
                              <span className="min-w-0 flex-1 truncate">{e.description}</span>
                              <span className="text-muted-foreground text-xs tabular-nums">{e.date}</span>
                              <span className="tabular-nums">{formatUSD(e.amount)}</span>
                              {data.canOperate && (
                                <form action={unredeemGoalExpense}>
                                  <input type="hidden" name="link_id" value={e.id} />
                                  <button
                                    className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline"
                                    aria-label={`Quitar ${e.description} de la meta`}
                                  >
                                    Quitar
                                  </button>
                                </form>
                              )}
                            </li>
                          ))}
                        </ul>
                      </details>
                    );
                  })()}
                  {data.canOperate && goal.balance > 0 && (
                    <details className="mt-4">
                      <summary className="cursor-pointer text-sm">
                        Cargar un gasto a esta meta
                      </summary>
                      <div className="mt-3">
                        <RedeemExpenseForm
                          goal={goal}
                          expenses={data.expenses}
                          exclude={data.goalExpenses.map((e) => e.expenseId)}
                        />
                      </div>
                    </details>
                  )}
                  {data.canOperate && goal.type === "provision" && (
                    <details className="mt-4">
                      <summary className="cursor-pointer text-sm">
                        Ya lo compré
                      </summary>
                      <div className="mt-3">
                        <RestartProvisionForm goal={goal} expenses={data.expenses} />
                      </div>
                    </details>
                  )}
                  {data.canEdit && (
                    <details className="mt-4">
                      <summary className="cursor-pointer text-sm">
                        Editar meta
                      </summary>
                      <div className="mt-3">
                        <GoalForm goal={goal} accounts={data.accounts} today={data.today} />
                        <DeleteGoalForm goal={goal} />
                      </div>
                    </details>
                  )}
                </article>
              );
            })
          ) : (
            <p className="bg-card text-muted-foreground rounded-2xl border p-8 sm:col-span-2">
              Crea tu primera meta o provisión.
            </p>
          )}
        </section>
        {data.canEdit && (
          <aside id="new-savings" className="bg-card rounded-2xl border p-5">
            <h2 className="mb-4 font-semibold">Nueva meta o reserva</h2>
            <GoalForm accounts={data.accounts} today={data.today} />
          </aside>
        )}
      </div>
    </div>
  );
}
