// Descripción legible de un movimiento de préstamo, armada con los datos del
// préstamo (aplica también a movimientos viejos con "Abono de préstamo").
export type LoanInfo = {
  debtor: string;
  direction: "lent" | "borrowed";
  date: string;
  notes: string | null;
};
export type LoanItem = { name: string; quantity: number };

const shortDate = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("es", { day: "numeric", month: "short" });

function itemsText(items: LoanItem[]) {
  if (!items.length) return "";
  const shown = items.slice(0, 2).map((i) => `${i.name} (${Number(i.quantity)})`);
  return items.length > 2 ? `${shown.join(", ")} y ${items.length - 2} más` : shown.join(", ");
}

export function loanLabel(
  type: string,
  loan: LoanInfo,
  items: LoanItem[] = [],
): string {
  const detail = itemsText(items) || loan.notes?.trim() || "";
  const parts =
    loan.direction === "borrowed"
      ? [`Abono a ${loan.debtor}`, `deuda del ${shortDate(loan.date)}`]
      : type === "loan_repayment"
        ? [`Abono de ${loan.debtor}`, `préstamo del ${shortDate(loan.date)}`]
        : [`Préstamo a ${loan.debtor}`];
  return [...parts, detail].filter(Boolean).join(" · ");
}
