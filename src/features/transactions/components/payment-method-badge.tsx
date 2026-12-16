import { CreditCard, DollarSign, Landmark, Minus, Wallet } from "lucide-react";
import type { Database } from "@/lib/supabase/database.types";

type Enums = Database["public"]["Enums"];
type Method = { name: string; type: Enums["payment_method_type"] };

const badges = {
  cash: { icon: DollarSign, label: "Efectivo", style: "bg-income/10 text-income" },
  debit: { icon: CreditCard, label: "Tarjeta de débito", style: "bg-primary/12 text-primary" },
  credit: { icon: CreditCard, label: "Tarjeta de crédito", style: "bg-primary/12 text-primary" },
  transfer: { icon: Landmark, label: "Transferencia", style: "bg-muted text-foreground" },
  bank: { icon: Landmark, label: "Cuenta bancaria", style: "bg-muted text-foreground" },
  other: { icon: Wallet, label: "Otro método", style: "bg-muted text-muted-foreground" },
  unknown: { icon: Minus, label: "Sin método registrado", style: "bg-muted text-muted-foreground" },
};

export function PaymentMethodBadge({
  method,
  accountType,
  transactionType,
}: {
  method?: Method | null;
  accountType?: Enums["account_type"] | null;
  transactionType: Enums["transaction_type"];
}) {
  const kind = method?.type ?? (
    transactionType === "transfer" ? "transfer"
      : accountType === "cash" ? "cash"
      : accountType === "credit_card" ? "credit"
      : accountType === "checking" || accountType === "savings" ? "bank"
      : "unknown"
  );
  const { icon: Icon, label, style } = badges[kind];
  const name = method?.name ?? label;

  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className={`inline-flex size-5 shrink-0 items-center justify-center rounded-md ${style}`}
    >
      <Icon className="size-3.5" aria-hidden />
    </span>
  );
}
