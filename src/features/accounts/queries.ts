import "server-only";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import { cardStatementCycle, purchaseStatementDates } from "@/features/finance/card-cycle";
import { todayInTimeZone } from "@/features/recurring/processing";
import type { Database } from "@/lib/supabase/database.types";
import { accountIdSchema } from "./schemas";
import { collectPages } from "../exports/format";
import {
  installmentSettlementStatus,
  statementSettlementStatus,
  type CardStatementSummary,
} from "./card-settlement";

export type Account = Database["public"]["Tables"]["accounts"]["Row"];
export type AccountWithBalance = Account & { balance: number };
export type TrackedPurchase = {
  id: string;
  transactionId: string;
  description: string;
  date: string;
  amount: number;
  paid: number;
  staged: boolean;
  assignedClose: string | null;
  due: { date: string; bank: boolean; close: string; settled: boolean };
  applied: { paymentId: string; amount: number }[];
  plans: Pick<Database["public"]["Tables"]["staged_purchase_plans"]["Row"], "id" | "account_id" | "planned_on" | "amount" | "fixed" | "automatic_transfer_id">[];
};
export type PurchaseOption = { id: string; description: string; date: string; amount: number };
export type CardPaymentSummary = {
  id: string;
  date: string;
  amount: number;
  canCorrect: boolean;
  sources: { id: string; name: string; amount: number }[];
  allocations: { statementId: string; amount: number }[];
};

export async function getPurchasePaymentOptions(cardId: string, transactionId: string, date: string) {
  const { supabase, profile } = await requireModule("accounts", "edit");
  const [tracking, payments] = await Promise.all([
    supabase.from("card_purchase_tracks")
      .select("id,staged")
      .eq("household_id", profile.household_id)
      .eq("card_id", cardId)
      .eq("transaction_id", transactionId)
      .maybeSingle(),
    supabase.from("card_payments")
      .select("id,date,transactions(amount)")
      .eq("household_id", profile.household_id)
      .eq("card_id", cardId)
      .gte("date", date)
      .order("date", { ascending: false })
      .limit(50),
  ]);
  if (tracking.error || payments.error) return null;
  const track = tracking.data;
  const [links, scheduled, deadline] = await Promise.all([
    track && supabase.from("card_purchase_track_payments")
      .select("card_payment_id,amount").eq("track_id", track.id),
    track?.staged && supabase.from("staged_purchase_plans")
      .select("id,planned_on,amount,account_id,fixed,automatic_transfer_id").eq("track_id", track.id)
      .order("planned_on"),
    track?.staged && supabase.rpc("staged_purchase_due_on", { p_track_id: track.id }),
  ]);
  if (links?.error || (scheduled && scheduled.error) || (deadline && deadline.error)) return null;
  const applied = links?.data ?? [];
  const confirmed = new Set(applied.map((payment) => payment.card_payment_id));
  const plans = (scheduled ? scheduled.data ?? [] : [])
    .filter((plan) => !confirmed.has(plan.id));
  return {
    track: track ? { id: track.id, staged: track.staged } : null,
    paid: applied.map((payment) => Number(payment.amount)),
    plans,
    dueOn: deadline ? deadline.data : null,
    payments: payments.data.map((payment) => ({
      id: payment.id,
      date: payment.date,
      amount: payment.transactions.reduce((sum, row) => sum + Number(row.amount), 0),
    })),
  };
}

export async function getAccounts() {
  const { supabase, profile, permissions } = await requireModule(
    "accounts",
    "view",
  );
  const [accountsResult, balancesResult] = await Promise.all([
    supabase
      .from("accounts")
      .select("*")
      .eq("household_id", profile.household_id)
      .order("is_archived")
      .order("sort_rank")
      .order("name"),
    supabase.rpc("account_balances"),
  ]);
  if (accountsResult.error || balancesResult.error)
    throw new Error("No se pudieron cargar las cuentas.");
  const balances = new Map(
    (balancesResult.data ?? []).map(({ account_id, balance }) => [
      account_id,
      Number(balance),
    ]),
  );
  return {
    accounts: (accountsResult.data ?? []).map((account) => ({
      ...account,
      balance: balances.get(account.id) ?? Number(account.opening_balance),
    })),
    canEdit: profile.role === "admin" || permissions.accounts === "edit",
  };
}

export async function getAccount(id: string) {
  if (!accountIdSchema.safeParse(id).success) return null;
  const { supabase, profile, permissions } = await requireModule("accounts");
  const canEdit = canAccess(profile.role, permissions, "accounts", "edit");
  const record = await supabase
    .from("accounts")
    .select("*")
    .eq("id", id)
    .eq("household_id", profile.household_id)
    .maybeSingle();
  if (record.error) throw new Error("No se pudo cargar la cuenta.");
  if (!record.data)
    return { account: null, canEdit, statement: null, history: [] };
  const isCard = record.data.type === "credit_card";
  const accountData = isCard
    ? getAccounts().then(({ accounts }) => ({
        accounts,
        balance: accounts.find((row) => row.id === id)?.balance,
      }))
    : supabase
        .rpc("account_balances")
        .eq("account_id", id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) throw new Error("No se pudo cargar el saldo.");
          return { accounts: [], balance: data?.balance };
        });
  const canViewTransactions = canAccess(
    profile.role,
    permissions,
    "transactions",
    "view",
  );
  const historyPromise = canViewTransactions
    ? supabase
        .from("transactions")
        .select(
          "id,date,type,status,amount,description,category_id,card_payment_id,method:payment_methods!transactions_payment_method_id_household_id_fkey(name,type),source:accounts!transactions_account_id_household_id_fkey(type),destination:accounts!transactions_destination_account_id_household_id_fkey(type)",
        )
        .eq("household_id", profile.household_id)
        .or(`account_id.eq.${id},destination_account_id.eq.${id}`)
        .order("date", { ascending: false })
        .limit(50)
    : null;
  const timezonePromise = isCard
    ? supabase
        .from("households")
        .select("timezone")
        .eq("id", profile.household_id)
        .single()
    : null;
  const historyCategoriesPromise = canViewTransactions
    ? supabase
        .from("categories")
        .select("id,name,color,icon")
        .eq("household_id", profile.household_id)
    : null;
  const [
    { accounts, balance },
    historyResult,
    timezoneResult,
    historyCategoriesResult,
  ] = await Promise.all([
    accountData,
    historyPromise,
    timezonePromise,
    historyCategoriesPromise,
  ]);
  if (
    historyResult?.error ||
    timezoneResult?.error ||
    historyCategoriesResult?.error
  )
    throw new Error("No se pudo cargar el detalle de la cuenta.");
  const account = {
    ...record.data,
    balance: Number(balance ?? record.data.opening_balance),
  };
  let statement: {
    startsOn: string;
    closesOn: string;
    dueOn: string;
    balance: number;
    unpaid: number;
    future: number;
  } | null = null;
  let today = "";
  let firstClose = "";
  let plans: Database["public"]["Tables"]["card_installment_plans"]["Row"][] =
    [];
  let schedule: Database["public"]["Functions"]["card_installment_schedule"]["Returns"] =
    [];
  let categories: { id: string; name: string }[] = [];
  let statements: CardStatementSummary[] = [];
  let payments: CardPaymentSummary[] = [];
  let tracked: TrackedPurchase[] = [];
  let trackable: PurchaseOption[] = [];
  const canTransact = canAccess(
    profile.role,
    permissions,
    "transactions",
    "edit",
  );
  if (account.type === "credit_card" && timezoneResult?.data) {
    today = todayInTimeZone(new Date(), timezoneResult.data.timezone);
    const cycle = cardStatementCycle(
      today,
      account.statement_closing_day!,
      account.payment_due_day!,
    );
    const [
      balanceResult,
      unpaid,
      unbilled,
      loadedPlans,
      loadedSchedule,
      categoryResult,
      statementResult,
    ] = await Promise.all([
      supabase.rpc("account_balance_on", { p_account_id: id, p_date: cycle.closesOn }),
      supabase.rpc("card_statement_unpaid", {
        p_account_id: id,
        p_close: cycle.closesOn,
        p_today: today,
      }),
      supabase.rpc("card_unbilled_installments", {
        p_card_id: id,
        p_date: cycle.closesOn,
      }),
      collectPages(async (offset, size) => {
        const result = await supabase
          .from("card_installment_plans")
          .select("*")
          .eq("card_id", id)
          .order("created_at")
          .order("id")
          .range(offset, offset + size - 1);
        if (result.error) throw new Error("No se pudieron cargar los planes.");
        return result.data;
      }),
      collectPages(async (offset, size) => {
        const result = await supabase
          .rpc("card_installment_schedule", {
            p_card_id: id,
            p_after: "0001-01-01",
            p_until: "9999-12-31",
          })
          .order("plan_id")
          .order("installment")
          .range(offset, offset + size - 1);
        if (result.error) throw new Error("No se pudieron cargar las cuotas.");
        return result.data;
      }),
      canTransact
        ? supabase
            .from("categories")
            .select("id,name")
            .eq("type", "expense")
            .eq("is_archived", false)
            .order("name")
        : null,
      supabase
        .from("card_statements")
        .select(
          "id,closes_on,due_on,app_total,bank_cash_due,note,card_statement_allocations(amount),card_statement_installments(id,plan_id,installment,close_date,due_date,amount,card_installment_payment_allocations(amount))",
        )
        .eq("card_id", id)
        .order("closes_on"),
    ]);
    if (balanceResult.error) throw new Error("No se pudo calcular el estado de cuenta.");
    const balance = balanceResult.data;

    if (
      unpaid.error ||
      unbilled.error ||
      categoryResult?.error ||
      statementResult.error
    )
      throw new Error("No se pudo calcular el pago mensual.");
    plans = loadedPlans;
    schedule = loadedSchedule;
    categories = categoryResult?.data ?? [];
    statements = (statementResult.data ?? []).map((item) => {
      const paid = (item.card_statement_allocations ?? []).reduce(
        (sum, allocation) => sum + Number(allocation.amount),
        0,
      );
      const bankDue = Number(item.bank_cash_due);
      return {
        id: item.id,
        closesOn: item.closes_on,
        dueOn: item.due_on,
        appTotal: Number(item.app_total),
        bankDue,
        paid,
        unpaid: Math.max(0, bankDue - paid),
        note: item.note,
        status: statementSettlementStatus({ bankDue, paid }),
        installments: (item.card_statement_installments ?? []).map((line) => {
          const linePaid = (
            line.card_installment_payment_allocations ?? []
          ).reduce((sum, allocation) => sum + Number(allocation.amount), 0);
          const amount = Number(line.amount);
          return {
            id: line.id,
            planId: line.plan_id,
            installment: line.installment,
            closeOn: line.close_date,
            dueOn: item.due_on,
            amount,
            paid: linePaid,
            needsReview: line.close_date !== item.closes_on ||
              (paid >= bankDue && installmentSettlementStatus({ amount, paid: linePaid }) !== "settled"),
            status:
              line.close_date !== item.closes_on
                ? "included"
                : installmentSettlementStatus({
                    amount,
                    paid: linePaid,
                  }),
          };
        }),
      };
    });
    statement = {
      ...cycle,
      balance: Math.max(0, Number(balance ?? 0) - Number(unbilled.data ?? 0)),
      unpaid: Number(unpaid.data ?? 0),
      future: schedule
        .filter((row) => row.close_date > cycle.closesOn)
        .reduce((sum, row) => sum + Number(row.amount), 0),
    };
    const monthEnd = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1);
    monthEnd.setUTCDate(0);
    firstClose = cardStatementCycle(
      monthEnd.toISOString().slice(0, 10),
      account.statement_closing_day!,
      account.payment_due_day!,
    ).closesOn;
    if (firstClose < today) {
      monthEnd.setUTCDate(1);
      monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 2);
      monthEnd.setUTCDate(0);
      firstClose = cardStatementCycle(
        monthEnd.toISOString().slice(0, 10),
        account.statement_closing_day!,
        account.payment_due_day!,
      ).closesOn;
    }
    if (canViewTransactions) {
      const loadedPayments = await supabase
        .from("card_payments")
        .select(
          "id,date,created_by,transactions(account_id,amount),card_statement_allocations(statement_id,amount)",
        )
        .eq("card_id", id)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(50);
      if (loadedPayments.error)
        throw new Error("No se pudo cargar el historial de pagos.");
      payments = (loadedPayments.data ?? []).map((payment) => ({
        id: payment.id,
        date: payment.date,
        amount: payment.transactions.reduce(
          (sum, tx) => sum + Number(tx.amount),
          0,
        ),
        canCorrect:
          canEdit &&
          canTransact &&
          (profile.role === "admin" || payment.created_by === profile.id),
        sources: payment.transactions.map((tx) => ({
          id: tx.account_id!,
          name:
            accounts.find((item) => item.id === tx.account_id)?.name ??
            "Cuenta",
          amount: Number(tx.amount),
        })),
        allocations: payment.card_statement_allocations.map((line) => ({
          statementId: line.statement_id,
          amount: Number(line.amount),
        })),
      }));
      // Abonos a compras: lo que falta se calcula aquí con los pagos vinculados.
      const [tracks, recent] = await Promise.all([
        supabase.from("card_purchase_tracks").select("id,transaction_id,staged,assigned_closes_on").eq("card_id", id),
        supabase
          .from("transactions")
          .select("id,description,amount,date")
          .eq("account_id", id)
          .eq("type", "expense")
          .eq("status", "posted")
          .order("date", { ascending: false })
          .limit(60),
      ]);
      if (tracks.error || recent.error) throw new Error("No se pudieron cargar los abonos a compras.");
      const [links, purchases, planned] = await Promise.all([
        tracks.data.length
          ? supabase
              .from("card_purchase_track_payments")
              .select("track_id,amount,card_payment_id")
              .in("track_id", tracks.data.map((t) => t.id))
          : Promise.resolve({ data: [], error: null }),
        tracks.data.length
          ? supabase
              .from("transactions")
              .select("id,description,amount,date")
              .in("id", tracks.data.map((t) => t.transaction_id))
          : Promise.resolve({ data: [], error: null }),
        tracks.data.some((track) => track.staged)
          ? supabase.from("staged_purchase_plans")
              .select("id,track_id,account_id,planned_on,amount,fixed,automatic_transfer_id")
              .in("track_id", tracks.data.filter((track) => track.staged).map((track) => track.id))
              .order("planned_on")
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (links.error || purchases.error || planned.error) throw new Error("No se pudieron cargar los abonos a compras.");
      tracked = tracks.data.flatMap((t) => {
        const tx = purchases.data?.find((x) => x.id === t.transaction_id);
        if (!tx) return [];
        const paid =
          (links.data ?? [])
            .filter((l) => l.track_id === t.id)
            .reduce((sum, l) => sum + Math.round(Number(l.amount) * 100), 0) / 100;
        const dates = purchaseStatementDates(tx.date, account.statement_closing_day!, account.payment_due_day!, t.assigned_closes_on);
        const exact = statements.find((item) => item.closesOn === dates.close);
        const applied = (links.data ?? []).filter((item) => item.track_id === t.id)
          .map((item) => ({ paymentId: item.card_payment_id, amount: Number(item.amount) }));
        return [{ id: t.id, transactionId: tx.id, description: tx.description, date: tx.date,
          amount: Number(tx.amount), paid, staged: t.staged, applied, assignedClose: t.assigned_closes_on,
          due: { date: exact?.dueOn ?? dates.due, bank: Boolean(exact), close: dates.close, settled: exact?.status === "settled" },
          plans: (planned.data ?? []).filter((plan) => plan.track_id === t.id && !applied.some((payment) => payment.paymentId === plan.id)),
        }];
      });
      tracked.sort((a, b) => b.date.localeCompare(a.date));
      const followed = new Set(tracks.data.map((t) => t.transaction_id));
      trackable = (recent.data ?? [])
        .filter((tx) => !followed.has(tx.id))
        .map((tx) => ({ id: tx.id, description: tx.description, date: tx.date, amount: Number(tx.amount) }));
    }
  }
  return {
    account,
    canEdit,
    statement,
    history: historyResult?.data ?? [],
    historyCategories: historyCategoriesResult?.data ?? [],
    today,
    firstClose,
    plans,
    schedule,
    categories,
    statements,
    payments,
    tracked,
    trackable,
    canTransact,
    paymentAccounts: accounts.filter(
      (item) => !item.is_archived && item.type !== "credit_card",
    ),
  };
}
