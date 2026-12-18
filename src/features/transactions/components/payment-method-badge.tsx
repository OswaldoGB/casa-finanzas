"use client";

import { CreditCard, DollarSign, Landmark, Minus, Wallet } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
  accountName,
  interactive = false,
  transactionType,
}: {
  method?: Method | null;
  accountType?: Enums["account_type"] | null;
  accountName?: string | null;
  interactive?: boolean;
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

  if (interactive) {
    const detail = accountType === "credit_card" && kind !== "transfer"
      ? accountName || name
      : name;
    const subtitle = detail !== name ? name : accountName !== detail ? accountName : null;

    return (
      <Popover>
        <PopoverTrigger
          type="button"
          aria-label={`Ver método de pago: ${detail}`}
          className={`inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md hover:brightness-125 focus-visible:ring-2 focus-visible:ring-ring ${style}`}
        >
          <Icon className="size-3.5" aria-hidden />
        </PopoverTrigger>
        <PopoverContent
          side="top"
          sideOffset={6}
          aria-label="Método de pago"
          onOpenAutoFocus={(event) => event.preventDefault()}
          className="w-max max-w-[calc(100vw-2rem)] gap-0.5 px-3 py-2"
        >
          <p className="break-words font-medium">{detail}</p>
          {subtitle && <p className="text-muted-foreground break-words text-xs">{subtitle}</p>}
        </PopoverContent>
      </Popover>
    );
  }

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
