import "server-only";
import { z } from "zod";
import { canAccess } from "@/features/permissions/modules";
import { savingsSnapshotSchema } from "@/features/savings/schemas";
import { loanSnapshotSchema } from "@/features/loans/schemas";
import { spendableBalance } from "@/features/dashboard/summary";
import { requireModule } from "@/features/permissions/queries";
import { cardObligations } from "@/features/accounts/card-settlement";
import { cardStatementCycle } from "@/features/finance/card-cycle";
import { projectionInputSchema } from "./schemas";
import { collectPages } from "../exports/format";

export async function getProjectionInputs() {
  const { supabase, profile, permissions } = await requireModule("projections");
  const [{ data, error }, savings, loans, staged, overrides] = await Promise.all([
    supabase.rpc("projection_inputs", { p_months: 12 }),
    canAccess(profile.role, permissions, "savings", "view")
      ? supabase.rpc("savings_snapshot", { p_module: "savings" })
      : null,
    canAccess(profile.role, permissions, "loans", "view")
      ? supabase.rpc("loan_snapshot", { p_module: "loans" })
      : null,
    supabase.rpc("project_staged_purchase_plans"),
    supabase.from("recurring_occurrence_overrides").select("rule_id,scheduled_on,operation,effective_on,amount").eq("household_id", profile.household_id),
  ]);
  if (error || staged.error || overrides.error)
    throw new Error("No se pudo cargar la proyección de efectivo.");
  const parsed = projectionInputSchema.parse(data);
  const { data: statements, error: statementError } = await supabase
    .from("card_statements")
    .select(
      "card_id,closes_on,due_on,bank_cash_due,card_statement_allocations(amount),card_statement_installments(plan_id,installment,close_date)",
    )
    .eq("household_id", profile.household_id)
    .lte("closes_on", parsed.today)
    .order("closes_on");
  if (statementError)
    throw new Error("No se pudieron cargar los estados de tarjeta.");
  const reconciledInstallments = new Set(
    (statements ?? []).flatMap((item) =>
      item.card_statement_installments
        .filter((line) => line.close_date === item.closes_on)
        .map((line) => `${line.plan_id}:${line.installment}`),
    ),
  );
  const schedules = await Promise.all(
    parsed.accounts
      .filter((account) => account.type === "credit_card")
      .map(async (account) => {
        const rows = await collectPages(async (offset, size) => {
          const result = await supabase
            .rpc("card_installment_schedule", {
              p_card_id: account.id,
              p_after: account.statement_close ?? parsed.today,
              p_until: "9999-12-31",
            })
            .order("plan_id")
            .order("installment")
            .range(offset, offset + size - 1);
          if (result.error)
            throw new Error(
              "No se pudieron cargar las cuotas de la proyección.",
            );
          return result.data;
        });
        return rows.filter(
          (row) =>
            !reconciledInstallments.has(`${row.plan_id}:${row.installment}`),
        );
      }),
  );
  const installments = schedules.flat();
  return {
    ...parsed,
    overrides: overrides.data ?? [],
    stagedPlans: z
      .array(
        z.object({
          id: z.string().uuid(),
          card: z.string().uuid(),
          date: z.string().date(),
          amount: z.number(),
          name: z.string(),
          due: z.string().date().nullable(),
        }),
      )
      .parse(staged.data),

    installments,
    reserved: savings?.data
      ? spendableBalance(
          parsed.accounts,
          savingsSnapshotSchema.parse(savings.data),
        ).reserved
      : undefined,
    collectibleLoans: loans?.data
      ? loanSnapshotSchema
          .parse(loans.data)
          .filter((loan) => loan.direction === "lent" && loan.pending > 0)
          .map((loan) => ({
            id: loan.id,
            name: loan.debtor,
            pending: loan.pending,
            due: loan.expected_payment_date,
          }))
      : [],

    accounts: parsed.accounts.map((account) => {
      if (
        account.type !== "credit_card" ||
        !account.statement_closing_day ||
        !account.payment_due_day
      )
        return account;
      const cycle = cardStatementCycle(
        parsed.today,
        account.statement_closing_day,
        account.payment_due_day,
      );
      const known = (statements ?? [])
        .filter((item) => item.card_id === account.id)
        .map((item) => ({
          closesOn: item.closes_on,
          dueOn: item.due_on,
          unpaid:
            Math.max(
              0,
              Math.round(
                (Number(item.bank_cash_due) -
                  item.card_statement_allocations.reduce(
                    (sum, line) => sum + Number(line.amount),
                    0,
                  )) *
                  100,
              ),
            ) / 100,
        }));
      return {
        ...account,
        installment_future: installments
          .filter((row) => row.card_id === account.id)
          .reduce((sum, row) => sum + Number(row.amount), 0),
        reconciled_payments: cardObligations(
          {
            closesOn: account.statement_close ?? cycle.closesOn,
            dueOn: cycle.dueOn,
            unpaid: account.statement_unpaid,
          },
          known,
          parsed.today,
        ),
      };
    }),
  };
}
