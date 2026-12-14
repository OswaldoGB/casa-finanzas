"use server";

import { z } from "zod";
import { canAccess } from "@/features/permissions/modules";
import { requireModule } from "@/features/permissions/queries";
import { collectPages } from "@/features/exports/format";
import { summarizeStatement, type StatementLine } from "./statement";

export async function getPersonStatement(input: {
  person: string;
  from: string | null;
  to: string;
  includeClosed?: boolean;
}) {
  const { supabase, profile, permissions } = await requireModule("loans");
  if (!canAccess(profile.role, permissions, "transactions", "view"))
    throw new Error("Se requiere acceso a Movimientos.");
  const { person, from, to, includeClosed } = z
    .object({
      person: z.string().uuid(),
      from: z.string().date().nullable(),
      to: z.string().date(),
      includeClosed: z.boolean().default(false),
    })
    .refine((row) => !row.from || row.from <= row.to)
    .parse(input);
  const [personResult, loans] = await Promise.all([
    supabase
      .from("loan_people")
      .select("name")
      .eq("household_id", profile.household_id)
      .eq("id", person)
      .single(),
    collectPages(async (offset, size) => {
      const result = await supabase
        .from("loans")
        .select(
          "id,debtor,direction,date,amount,notes,written_off_at,expected_payment_date",
        )
        .eq("person_id", person)
        .eq("household_id", profile.household_id)
        .lte("date", to)
        .order("id")
        .range(offset, offset + size - 1);
      if (result.error) throw result.error;
      return result.data;
    }),
  ]);
  if (personResult.error)
    throw new Error("No se pudo cargar el estado de cuenta.");

  const lines: StatementLine[] = [];
  for (let start = 0; start < loans.length; start += 100) {
    const batch = loans.slice(start, start + 100);
    const byId = new Map(batch.map((loan) => [loan.id, loan]));
    const [movements, itemRows] = await Promise.all([
      collectPages(async (offset, size) => {
        const result = await supabase
          .from("transactions")
          .select(
            "id,loan_id,date,type,amount,notes,account:accounts!transactions_account_id_household_id_fkey(name)",
          )
          .eq("household_id", profile.household_id)
          .eq("status", "posted")
          .lte("date", to)
          .in("type", ["loan_out", "loan_repayment"])
          .in("loan_id", [...byId.keys()])
          .order("id")
          .range(offset, offset + size - 1);
        if (result.error) throw result.error;
        return result.data;
      }),
      collectPages(async (offset, size) => {
        const result = await supabase
          .from("loan_purchase_items")
          .select("id,loan_id,name,quantity")
          .in("loan_id", [...byId.keys()])
          .order("id")
          .range(offset, offset + size - 1);
        if (result.error) throw result.error;
        return result.data;
      }),
    ]);
    const itemsByLoan = new Map<string, string[]>();
    for (const item of itemRows) {
      const name = `${item.quantity} × ${item.name}`;
      const group = itemsByLoan.get(item.loan_id);
      if (group) group.push(name);
      else itemsByLoan.set(item.loan_id, [name]);
    }
    for (const loan of batch) {
      const direction = loan.direction === "borrowed" ? "borrowed" : "lent";
      if (direction === "borrowed")
        lines.push({
          id: loan.id,
          loanId: loan.id,
          direction,
          date: loan.date,
          label: loan.debtor,
          amount: loan.amount,
          kind: "principal",
          due: loan.expected_payment_date,
          note: loan.notes,
        });
      if (loan.written_off_at)
        lines.push({
          id: loan.id,
          loanId: loan.id,
          direction,
          date: loan.written_off_at,
          label: loan.debtor,
          amount: 0,
          kind: "writeOff",
        });
    }
    for (const movement of movements) {
      const loan = byId.get(movement.loan_id ?? "");
      if (!loan) continue;
      const direction = loan.direction === "borrowed" ? "borrowed" : "lent";
      if (direction === "borrowed" && movement.type !== "loan_out") continue;
      const kind =
        direction === "lent" && movement.type === "loan_out"
          ? "principal"
          : "repayment";
      lines.push({
        id: movement.id,
        loanId: loan.id,
        direction,
        date: movement.date,
        label: loan.debtor,
        amount: movement.amount,
        kind,
        due: kind === "principal" ? loan.expected_payment_date : null,
        items: kind === "principal" ? itemsByLoan.get(loan.id) : undefined,
        account: movement.account?.name,
        note: movement.notes ?? (kind === "principal" ? loan.notes : null),
      });
    }
  }
  return {
    name: personResult.data.name,
    from,
    to,
    includeClosed,
    ...summarizeStatement(lines, from, to, includeClosed),
  };
}
