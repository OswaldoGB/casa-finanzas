import type { Database } from "@/lib/supabase/database.types";

type Kind = Database["public"]["Enums"]["transaction_type"];
const styles: Record<Kind, string> = {
  income: "bg-income/15 text-income",
  expense: "bg-destructive/15 text-destructive",
  transfer: "bg-muted text-muted-foreground",
  loan_out: "bg-warning/15 text-warning",
  loan_repayment: "bg-income/15 text-income",
  goal_contribution: "bg-muted text-muted-foreground",
  goal_withdrawal: "bg-muted text-muted-foreground",
};

export const movementLabels: Record<Kind, string> = {
  income: "Ingreso",
  expense: "Gasto",
  transfer: "Transferencia",
  loan_out: "Préstamo",
  loan_repayment: "Abono",
  goal_contribution: "Aporte",
  goal_withdrawal: "Retiro",
};

export function MovementTypeBadge({ type, label }: { type: Kind; label?: string }) {
  return <span className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-xs font-medium ${styles[type]}`}>{label ?? movementLabels[type]}</span>;
}
