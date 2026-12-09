import "server-only";
import { z } from "zod";
import { getAnalyticsToday } from "@/features/analytics/queries";
import { reportDateRange } from "@/features/analytics/schemas";
import { budgetSnapshotSchema } from "@/features/budgets/schemas";
import { canAccess } from "@/features/permissions/modules";
import { requireModule } from "@/features/permissions/queries";
import { previousReportRange } from "./comparison";

const snapshot = z.object({
  income: z.number(),
  expense: z.number(),
  categories: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      color: z.string(),
      icon: z.string(),
      amount: z.number(),
    }),
  ),
});

export async function getReportComparison(from?: string, to?: string) {
  const [{ supabase, profile, permissions }, today] = await Promise.all([
    requireModule("reports"),
    getAnalyticsToday(),
  ]);
  const range = reportDateRange(today, from, to);
  const previous = previousReportRange(range);
  const singleMonth = range.from.slice(0, 7) === range.to.slice(0, 7);
  const [result, budgets] = await Promise.all([
    supabase.rpc("report_period_comparison", {
      p_from: previous.from,
      p_to: previous.to,
    }),
    singleMonth && canAccess(profile.role, permissions, "budgets", "view")
      ? supabase.rpc("budget_snapshot", {
          p_module: "budgets",
          p_month: `${range.to.slice(0, 7)}-01`,
        })
      : null,
  ]);
  if (result.error) throw new Error("No se pudo cargar el período anterior.");
  return {
    ...snapshot.parse(result.data),
    previous,
    budgets: budgets?.data ? budgetSnapshotSchema.parse(budgets.data) : [],
    canDrillDown: canAccess(profile.role, permissions, "transactions", "view"),
  };
}
