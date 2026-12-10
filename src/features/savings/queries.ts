import "server-only";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import { todayInTimeZone } from "@/features/recurring/processing";
import { savingsSnapshotSchema, type SavingsGoal } from "./schemas";
import { decimalToCents } from "@/features/finance/balances";
export async function getSavings(type?: SavingsGoal["type"]) {
  const { supabase, profile, permissions } = await requireModule("savings");
  const canSeeExpenses = canAccess(profile.role, permissions, "transactions", "view");
  const canOperate =
    canAccess(profile.role, permissions, "savings", "edit") &&
    canAccess(profile.role, permissions, "transactions", "edit");
  const [snapshot, accounts, household, expenses, incomeRules, provisionRules, provisionEntries, balances] = await Promise.all([
    supabase.rpc("savings_snapshot", { p_module: "savings" }),
    supabase
      .from("accounts")
      .select("id,name,type")
      .eq("household_id", profile.household_id)
      .eq("is_archived", false)
      .neq("type", "credit_card")
      .order("name"),
    supabase
      .from("households")
      .select("timezone")
      .eq("id", profile.household_id)
      .single(),
    // Para "Ya lo compré": gastos recientes que se pueden ligar a una reserva.
    canSeeExpenses
      ? supabase
          .from("transactions")
          .select("id,description,amount,date")
          .eq("household_id", profile.household_id)
          .eq("type", "expense")
          .eq("status", "posted")
          .order("date", { ascending: false })
          .limit(40)
      : Promise.resolve({ data: [], error: null }),
    canSeeExpenses && type !== "goal"
      ? supabase.from("recurring_rules").select("id,name,account_id,next_run_date,amount,is_active,start_date,end_date,frequency,interval_count")
          .eq("household_id", profile.household_id).eq("type", "income").order("name")
      : null,
    type !== "goal" ? supabase.from("income_provision_rules").select("*").eq("household_id", profile.household_id) : null,
    type !== "goal" ? supabase.from("income_provision_entries").select("id,goal_id,requested,applied,pending,scheduled_on")
      .eq("household_id", profile.household_id).gt("pending", 0) : null,
    canOperate && type !== "goal" ? supabase.rpc("account_balances") : null,
  ]);
  if (snapshot.error || accounts.error || household.error)
    throw new Error("No se pudieron cargar las metas.");
  const allGoals = savingsSnapshotSchema.parse(snapshot.data);
  const goals = type ? allGoals.filter((goal) => goal.type === type) : allGoals;
  // Constancia de lo gastado en cada meta (gastos cargados a ella).
  const links = await supabase
    .from("savings_goal_expenses")
    .select("id,goal_id,amount,expense_transaction_id")
    .eq("household_id", profile.household_id);
  if (links.error) throw new Error("No se pudieron cargar los gastos de las metas.");
  const linkedTx = (links.data ?? []).map((l) => l.expense_transaction_id);
  const spent = linkedTx.length
    ? await supabase.from("transactions").select("id,description,date").in("id", linkedTx)
    : { data: [] as { id: string; description: string; date: string }[] };
  const txById = new Map((spent.data ?? []).map((t) => [t.id, t]));
  const goalExpenses = (links.data ?? [])
    .map((l) => ({
      id: l.id,
      goalId: l.goal_id,
      expenseId: l.expense_transaction_id,
      amount: Number(l.amount),
      description: txById.get(l.expense_transaction_id)?.description ?? "Gasto",
      date: txById.get(l.expense_transaction_id)?.date ?? "",
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const projects = type !== "provision" && canAccess(profile.role, permissions, "projects", "view")
    ? await Promise.all([
        supabase.from("project_savings_goals").select("goal_id,project_id").eq("household_id", profile.household_id),
        supabase.from("projects").select("id,name").eq("household_id", profile.household_id),
      ])
    : null;
  const projectNames = new Map(projects?.[1].data?.map(({ id, name }) => [id, name]));
  const goalProjects = new Map(projects?.[0].data?.flatMap(({ goal_id, project_id }) => {
    const name = projectNames.get(project_id);
    return name ? [[goal_id, { id: project_id, name }] as const] : [];
  }));
  const linkedProjects = new Set(projects?.[0].data?.map(({ project_id }) => project_id));
  const availableProjects = canAccess(profile.role, permissions, "projects", "edit")
    && canAccess(profile.role, permissions, "savings", "edit")
    ? (projects?.[1].data ?? []).filter((project) => !linkedProjects.has(project.id))
    : [];
  const reservedByAccount = new Map<string, number>();
  for (const goal of allGoals) {
    if (goal.account_id)
      reservedByAccount.set(goal.account_id, (reservedByAccount.get(goal.account_id) ?? 0) + decimalToCents(goal.balance));
  }
  const provisionAvailable = Object.fromEntries((balances?.data ?? []).map(({ account_id, balance }) => [
    account_id, (decimalToCents(balance) - (reservedByAccount.get(account_id) ?? 0)) / 100,
  ]));
  return {
    goalExpenses,
    incomeRules: incomeRules?.data ?? [],
    provisionRules: provisionRules?.data ?? [],
    provisionEntries: provisionEntries?.data ?? [],
    provisionsUnavailable: Boolean(incomeRules?.error || provisionRules?.error || provisionEntries?.error),
    provisionAvailable,

    goalProjects,
    availableProjects,
    goals,
    accounts: accounts.data ?? [],
    expenses: expenses.data ?? [],
    today: todayInTimeZone(new Date(), household.data!.timezone),
    canEdit: canAccess(profile.role, permissions, "savings", "edit"),
    canOperate,
  };
}
