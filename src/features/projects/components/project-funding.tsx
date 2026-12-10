import Link from "next/link";
import { canAccess } from "@/features/permissions/modules";
import { requireModule } from "@/features/permissions/queries";
import { contributed, savingsSnapshotSchema } from "@/features/savings/schemas";
import { formatUSD } from "@/lib/format";
import { ActionForm } from "./action-form";
import { assignGoalExpenses, createProjectGoal, linkProjectGoal } from "../funding-actions";
import { MoneyInput } from "@/components/ui/money-input";

export async function ProjectFunding({
  id,
  budget,
  spent,
}: {
  id: string;
  budget: number;
  spent: number;
}) {
  const { supabase, profile, permissions } = await requireModule("projects");
  if (!canAccess(profile.role, permissions, "savings", "view")) return null;
  const canLink =
    canAccess(profile.role, permissions, "projects", "edit") &&
    canAccess(profile.role, permissions, "savings", "edit");
  const canAssign =
    canAccess(profile.role, permissions, "projects", "edit") &&
    canAccess(profile.role, permissions, "transactions", "edit");
  const [link, snapshot] = await Promise.all([
    supabase
      .from("project_savings_goals")
      .select("goal_id")
      .eq("household_id", profile.household_id)
      .eq("project_id", id)
      .maybeSingle(),
    supabase.rpc("savings_snapshot", { p_module: "savings" }),
  ]);
  if (link.error || snapshot.error)
    return (
      <p role="status" className="text-muted-foreground text-sm">
        El vínculo de ahorro no está disponible ahora.
      </p>
    );
  const goals = savingsSnapshotSchema.parse(snapshot.data);
  const goal = goals.find((candidate) => candidate.id === link.data?.goal_id);
  if (!goal && !canLink) return null;
  const accounts = canLink && !goal
    ? await supabase.from("accounts").select("id,name").eq("household_id", profile.household_id)
        .eq("is_archived", false).neq("type", "credit_card").order("name")
    : null;

  const goalExpenses =
    goal && canAssign
      ? await supabase
          .from("savings_goal_expenses")
          .select(
            "expense:transactions!savings_goal_expenses_expense_transaction_id_household_id_fkey!inner(id,description,amount,date,project_id)",
          )
          .eq("goal_id", goal.id)
          .eq("household_id", profile.household_id)
          .eq("expense.type", "expense")
          .eq("expense.status", "posted")
          .order("created_at", { ascending: false })
      : null;
  const expenses = (goalExpenses?.data ?? []).flatMap(({ expense }) =>
    expense ? [expense] : [],
  );
  const suggestions = expenses.filter((expense) => expense.project_id === null);
  const conflicts = expenses.filter(
    (expense) => expense.project_id && expense.project_id !== id,
  );
  const totals = goal
    ? ([
        ["Presupuesto", budget],
        ["Aportado a la meta", contributed(goal)],
        ["Gasto confirmado", spent],
        ["Disponible en la meta", goal.balance],
        ["Falta financiar", Math.max(0, budget - spent - goal.balance)],
      ] as const)
    : [];

  return (
    <section
      className="bg-card space-y-4 rounded-2xl border p-5"
      aria-label="Financiación"
    >
      <div>
        <h2 className="font-semibold">Financiación</h2>
        {goal ? (
          <Link
            href={`/${goal.type === "provision" ? "provisions" : "savings"}#${goal.id}`}
            className="text-primary text-sm underline"
          >
            {goal.name}
          </Link>
        ) : (
          <p className="text-muted-foreground text-sm">
            Vincula una meta para ver cuánto tienes apartado para este proyecto.
          </p>
        )}
      </div>
      {goal && (
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
          {totals.map(([label, amount]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">
                {formatUSD(amount)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {canLink && (
        <details open={!goal}>
          <summary className="cursor-pointer text-sm font-medium">
            {goal ? "Cambiar o quitar vínculo" : "Vincular una meta"}
          </summary>
          <ActionForm
            action={linkProjectGoal}
            label="Guardar vínculo"
            className="mt-3 space-y-3"
          >
            <input type="hidden" name="project" value={id} />
            <label className="grid gap-1 text-sm">
              Meta de ahorro
              <select
                name="goal"
                defaultValue={goal?.id ?? ""}
                className="bg-background rounded-lg border px-3 py-2"
              >
                <option value="">Sin meta vinculada</option>
                {goals
                  .filter(
                    (candidate) =>
                      candidate.type === "goal" || candidate.id === goal?.id,
                  )
                  .map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name}
                    </option>
                  ))}
              </select>
            </label>
          </ActionForm>
        </details>
      )}
      {canLink && !goal && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Crear y vincular una meta</summary>
          <ActionForm action={createProjectGoal} label="Crear meta" className="mt-3 grid gap-3 text-sm">
            <input type="hidden" name="project" value={id} />
            <label className="grid gap-1">
              Nombre
              <input name="name" maxLength={100} required className="bg-background rounded-lg border px-3 py-2" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1">
                Objetivo (USD)
                <MoneyInput name="amount" min={0.01} max={999999999999.99} defaultValue={budget > 0 ? budget : undefined} required />
              </label>
              <label className="grid gap-1">
                Fecha objetivo
                <input name="date" type="date" className="bg-background rounded-lg border px-3 py-2" />
              </label>
            </div>
            <label className="grid gap-1">
              Cuenta donde apartas el dinero
              <select name="account" defaultValue="" className="bg-background rounded-lg border px-3 py-2">
                <option value="">Apartado virtual</option>
                {accounts?.data?.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
            </label>
          </ActionForm>
        </details>
      )}
      {goalExpenses?.error && (
        <p role="status" className="text-muted-foreground text-sm">
          No se pudieron cargar los gastos de la meta.
        </p>
      )}
      {(suggestions.length > 0 || conflicts.length > 0) && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Revisar gastos existentes
          </summary>
          {conflicts.length > 0 && (
            <ul className="mt-2 text-sm">
              {conflicts.map((expense) => (
                <li key={expense.id}>
                  {expense.description || "Gasto"} · {formatUSD(expense.amount)}{" "}
                  · Pertenece a otro proyecto
                </li>
              ))}
            </ul>
          )}
          {suggestions.length > 0 && (
            <ActionForm
              action={assignGoalExpenses}
              label="Vincular gastos seleccionados"
              className="mt-3 space-y-2"
            >
              <input type="hidden" name="project" value={id} />
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {suggestions.slice(0, 100).map((expense) => (
                  <label
                    key={expense.id}
                    className="flex items-start gap-2 text-sm"
                  >
                    <input
                      className="mt-1"
                      type="checkbox"
                      name="expense"
                      value={expense.id}
                    />
                    <span>
                      {expense.description || "Gasto"} · {expense.date} ·{" "}
                      {formatUSD(expense.amount)}
                    </span>
                  </label>
                ))}
              </div>
            </ActionForm>
          )}
        </details>
      )}
    </section>
  );
}
