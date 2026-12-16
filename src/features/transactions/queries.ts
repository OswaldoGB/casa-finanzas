import "server-only";
import { loanLabel } from "./loan-label";
import { travelTransactionSourceSchema } from "@/features/trips/transaction-source";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import type { Database } from "@/lib/supabase/database.types";
import { transactionIdSchema } from "./schemas";
import { todayInTimeZone } from "@/features/recurring/processing";

export type Transaction = Database["public"]["Tables"]["transactions"]["Row"];
export type Filters = {
  status?: string;
  from?: string;
  to?: string;
  type?: string;
  account?: string;
  category?: string;
  method?: string;
  user?: string;
  project?: string;
  q?: string;
};

export async function getTransactionOptions() {
  const { supabase, profile, permissions } =
    await requireModule("transactions");
  const household = profile.household_id;
  const [accounts, categories, methods, members, householdResult, projects] =
    await Promise.all([
      supabase
        .from("accounts")
        .select("id,name,type,is_archived")
        .eq("household_id", household)
        .order("sort_rank")
        .order("name"),
      supabase
        .from("categories")
        .select("id,name,type,color,icon,is_archived")
        .eq("household_id", household)
        .order("name"),
      supabase
        .from("payment_methods")
        .select("id,name,type,account_id,is_archived")
        .eq("household_id", household)
        .order("name"),
      supabase
        .from("profiles")
        .select("id,full_name")
        .eq("household_id", household)
        .order("full_name"),
      supabase
        .from("households")
        .select("timezone")
        .eq("id", household)
        .single(),
      supabase
        .from("projects")
        .select("id,name,status")
        .eq("household_id", household)
        .order("name"),
    ]);
  if (
    accounts.error ||
    categories.error ||
    methods.error ||
    members.error ||
    householdResult.error ||
    projects.error
  )
    throw new Error("No se pudieron cargar las opciones.");
  return {
    accounts: accounts.data ?? [],
    categories: categories.data ?? [],
    methods: methods.data ?? [],
    members: members.data ?? [],
    projects: projects.data ?? [],
    canStagePurchases: canAccess(profile.role, permissions, "accounts", "edit"),
    timezone: householdResult.data.timezone,
    today: todayInTimeZone(new Date(), householdResult.data.timezone),
    canEdit: profile.role === "admin" || permissions.transactions === "edit",
  };
}

export const transactionsPageSize = 50;

async function getPatrimonyMovements(filters: Filters) {
  if (filters.type || filters.status || filters.category || filters.method || filters.user || filters.project || filters.q)
    return [];
  const { supabase, profile, permissions } = await requireModule("transactions");
  if (!canAccess(profile.role, permissions, "accounts", "view")) return [];
  const args = {
    p_from: /^\d{4}-\d{2}-\d{2}$/.test(filters.from ?? "") ? filters.from : undefined,
    p_to: /^\d{4}-\d{2}-\d{2}$/.test(filters.to ?? "") ? filters.to : undefined,
    p_account: transactionIdSchema.safeParse(filters.account).data,
  };
  const [staged, installments] = await Promise.all([
    supabase.rpc("staged_patrimony_movements", args),
    supabase.rpc("installment_patrimony_movements", args),
  ]);
  if (staged.error || installments.error) throw new Error("No se pudieron cargar los ajustes del patrimonio.");
  return [
    ...staged.data.map((row) => ({ ...row, kind: "staged" as const })),
    ...installments.data.map((row) => ({ ...row, kind: "installment" as const })),
  ];
}

export async function getTransactions(filters: Filters = {}, page = 1) {
  const offset = (page - 1) * transactionsPageSize;
  // Read the previous page's last date to assign cut debits to only one page.
  const leadingRow = offset > 0 ? 1 : 0;
  const { supabase, profile } = await requireModule("transactions");
  let query = supabase
    .from("transactions")
    .select("*")
    .eq("household_id", profile.household_id)
    .order("date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset - leadingRow, offset + transactionsPageSize);
  if (filters.from && /^\d{4}-\d{2}-\d{2}$/.test(filters.from))
    query = query.gte("date", filters.from);
  if (filters.to && /^\d{4}-\d{2}-\d{2}$/.test(filters.to))
    query = query.lte("date", filters.to);
  if (filters.status === "posted" || filters.status === "pending")
    query = query.eq("status", filters.status);
  if (filters.type && ["income", "expense", "transfer"].includes(filters.type))
    query = query.eq("type", filters.type as "income" | "expense" | "transfer");
  if (filters.account && transactionIdSchema.safeParse(filters.account).success)
    query = query.or(
      `account_id.eq.${filters.account},destination_account_id.eq.${filters.account}`,
    );
  if (
    filters.category &&
    transactionIdSchema.safeParse(filters.category).success
  )
    query = query.eq("category_id", filters.category);
  if (filters.method && transactionIdSchema.safeParse(filters.method).success)
    query = query.eq("payment_method_id", filters.method);
  if (filters.user && transactionIdSchema.safeParse(filters.user).success)
    query = query.eq("created_by", filters.user);
  if (filters.project && transactionIdSchema.safeParse(filters.project).success)
    query = query.eq("project_id", filters.project);
  if (filters.q?.trim())
    query = query.ilike(
      "description",
      `%${filters.q
        .trim()
        .replaceAll(/[%,()]/g, "")
        .slice(0, 80)}%`,
    );
  const { data, error } = await query;
  if (error) throw new Error("No se pudieron cargar los movimientos.");
  const transactions = data.slice(leadingRow, leadingRow + transactionsPageSize);
  const hasNextPage = data.length > leadingRow + transactionsPageSize;
  const previousDate = leadingRow ? data[0]?.date : undefined;
  const lastDate = transactions.at(-1)?.date;
  let through = filters.to;
  if (previousDate) {
    const day = new Date(`${previousDate}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - 1);
    through = day.toISOString().slice(0, 10);
  }
  const patrimony = (page === 1 || lastDate)
    ? getPatrimonyMovements({ ...filters, from: hasNextPage ? lastDate : filters.from, to: through })
    : Promise.resolve([]);
  // Préstamos y abonos: descripción armada con la persona, la fecha y los ítems.
  const loanIds = [...new Set(transactions.flatMap((t) => (t.loan_id ? [t.loan_id] : [])))];
  const expenseIds = transactions.filter((item) => item.type === "expense" && item.status === "posted").map((item) => item.id);
  const goalIds = [...new Set(transactions.flatMap((item) =>
    item.type === "goal_contribution" && item.savings_goal_id ? [item.savings_goal_id] : [],
  ))];
  const [[loans, loanItems], staged, provisions, patrimonyRows] = await Promise.all([
    loanIds.length ? Promise.all([
        supabase.from("loans").select("id,debtor,direction,date,notes").in("id", loanIds),
        supabase.from("loan_purchase_items").select("loan_id,name,quantity").in("loan_id", loanIds),
      ]) : [{ data: [] }, { data: [] }],
    expenseIds.length
      ? supabase.from("card_purchase_tracks").select("transaction_id").eq("staged", true).in("transaction_id", expenseIds)
      : { data: [] },
    goalIds.length
      ? supabase.from("savings_goals").select("id").eq("type", "provision").in("id", goalIds)
      : { data: [] },
    patrimony,
  ]);
  const stagedIds = new Set((staged.data ?? []).map((row) => row.transaction_id));
  const provisionIds = new Set((provisions.data ?? []).map((row) => row.id));
  const loanById = new Map((loans.data ?? []).map((l) => [l.id, l]));
  return {
    transactions: transactions.map((t) => {
      const loan = t.loan_id ? loanById.get(t.loan_id) : undefined;
      return {
        ...t,
        isStaged: stagedIds.has(t.id),
        isProvision: t.type === "goal_contribution" && t.savings_goal_id !== null && provisionIds.has(t.savings_goal_id),
        display: loan
          ? loanLabel(
              t.type,
              { ...loan, direction: loan.direction === "borrowed" ? "borrowed" : "lent" },
              (loanItems.data ?? [])
                .filter((i) => i.loan_id === loan.id)
                .map((i) => ({ name: i.name, quantity: Number(i.quantity) })),
            )
          : null,
      };
    }),
    patrimony: patrimonyRows,
    hasNextPage,
  };
}

export async function getTransaction(id: string) {
  if (!transactionIdSchema.safeParse(id).success) return null;
  const { supabase, profile, permissions } =
    await requireModule("transactions");
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", id)
    .eq("household_id", profile.household_id)
    .maybeSingle();
  if (error) throw new Error("No se pudo cargar el movimiento.");
  const [
    loan,
    shoppingList,
    shoppingItem,
    inventoryItem,
    travelSource,
    repaymentItems,
    loanItems,
    provision,
  ] = await Promise.all([
    data?.loan_id
      ? supabase
          .from("loans")
          .select(
            "id,debtor,amount,recovered_amount,date,expected_payment_date",
          )
          .eq("id", data.loan_id)
          .eq("household_id", profile.household_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    data
      ? supabase
          .from("shopping_lists")
          .select("id,name,store,status")
          .eq("transaction_id", data.id)
          .eq("household_id", profile.household_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    data
      ? supabase
          .from("shopping_items")
          .select("id,name,status")
          .eq("transaction_id", data.id)
          .eq("household_id", profile.household_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    data
      ? supabase
          .from("inventory_items")
          .select("id,name,location")
          .eq("transaction_id", data.id)
          .eq("household_id", profile.household_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    data
      ? supabase.rpc("travel_transaction_source", {
          p_transaction_id: data.id,
        })
      : Promise.resolve({ data: null, error: null }),
    data?.type === "loan_repayment"
      ? supabase
          .from("loan_item_repayments")
          .select(
            "loan_item_id,amount_cents,loan_purchase_items(name,purchase_id)",
          )
          .eq("transaction_id", data.id)
      : Promise.resolve({ data: null, error: null }),
    data?.type === "loan_out" && data.loan_id
      ? supabase
          .from("loan_purchase_items")
          .select("id,name,purchase_id,quantity,unit_cents")
          .eq("loan_id", data.loan_id)
      : Promise.resolve({ data: null, error: null }),
    data?.type === "goal_contribution"
      ? supabase.rpc("movement_provision_source", { p_transaction_id: data.id }).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (
    loan.error ||
    shoppingList.error ||
    shoppingItem.error ||
    inventoryItem.error ||
    travelSource.error ||
    repaymentItems.error ||
    loanItems.error ||
    provision.error
  )
    throw new Error("No se pudo cargar el origen del movimiento.");
  return {
    transaction: data,
    provision: provision.data,
    loan: loan.data,
    repaymentItems: repaymentItems.data ?? [],
    loanItems: loanItems.data ?? [],
    travelSource: travelTransactionSourceSchema.parse(travelSource.data),
    canViewProjects: canAccess(profile.role, permissions, "projects", "view"),
    canViewLists: canAccess(
      profile.role,
      permissions,
      "shopping_lists",
      "view",
    ),
    sources: {
      shoppingList: shoppingList.data,
      shoppingItem: shoppingItem.data,
      inventoryItem: inventoryItem.data,
    },
    canEdit: profile.role === "admin" || permissions.transactions === "edit",
  };
}
