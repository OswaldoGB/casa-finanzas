type Source = { loanId: string; purchaseId: string; cents: number };

export type StatementPurchase = {
  id: string;
  groupId: string;
  method: string;
  date: string;
  label: string;
  cents: number;
};

export function sumPurchaseAllocations(references: Source[], items: Source[]) {
  const byLoan = Map.groupBy(items, (item) => item.loanId);
  const allocations = new Map<string, number>();
  for (const row of [...references.filter((ref) =>
    !byLoan.get(ref.loanId)?.some((item) => item.purchaseId === ref.purchaseId),
  ), ...items]) {
    allocations.set(row.purchaseId, (allocations.get(row.purchaseId) ?? 0) + row.cents);
  }
  return allocations;
}

const paymentLabels = {
  cash: "Efectivo",
  debit: "Tarjeta de débito",
  credit: "Tarjeta de crédito sin identificar",
  transfer: "Transferencia",
  other: "Otro método",
};

export function describePurchaseMethod(purchase: {
  account: { id: string; type: string; name: string } | null;
  method: { id: string; type: keyof typeof paymentLabels; name: string } | null;
}) {
  const { account, method } = purchase;
  if (account?.type === "credit_card")
    return { groupId: `card:${account.id}`, method: account.name };
  if (method)
    return { groupId: `method:${method.id}`, method: method.name || paymentLabels[method.type] };
  if (account?.type === "cash")
    return { groupId: "cash", method: "Efectivo" };
  return { groupId: "unknown", method: "Método sin registrar" };
}

export function purchaseStatementTotals(rows: StatementPurchase[]) {
  return [...Map.groupBy(rows, (row) => row.groupId)].map(([id, items]) => ({
    id,
    name: items[0].method,
    cents: items.reduce((sum, row) => sum + row.cents, 0),
  })).sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
}
