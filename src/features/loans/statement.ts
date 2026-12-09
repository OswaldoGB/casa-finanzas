import { decimalToCents } from "../finance/balances";

export type StatementDirection = "lent" | "borrowed";
export type StatementLine = {
  id: string;
  loanId: string;
  direction: StatementDirection;
  date: string;
  label: string;
  kind: "principal" | "repayment" | "writeOff";
  amount: number;
  due?: string | null;
  items?: string[];
  account?: string | null;
  note?: string | null;
};

export function summarizeStatement(
  lines: StatementLine[],
  from: string | null,
  to: string,
) {
  const ordered = lines
    .filter((line) => line.date <= to)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        Number(a.kind === "writeOff") - Number(b.kind === "writeOff") ||
        Number(b.kind === "principal") - Number(a.kind === "principal") ||
        a.id.localeCompare(b.id),
    );
  const balances = new Map<
    string,
    { direction: StatementDirection; cents: number }
  >();
  const opening = { lent: 0, borrowed: 0 };
  const closing = { lent: 0, borrowed: 0 };
  const entries: StatementLine[] = [];

  for (const line of ordered) {
    const before = balances.get(line.loanId)?.cents ?? 0;
    const cents = decimalToCents(line.amount);
    const delta =
      line.kind === "principal"
        ? cents
        : line.kind === "repayment"
          ? -cents
          : -Math.max(0, before);
    const applied = Math.max(0, before + delta) - before;
    balances.set(line.loanId, {
      direction: line.direction,
      cents: before + applied,
    });
    closing[line.direction] += applied;
    if (from && line.date < from) opening[line.direction] += applied;
    else
      entries.push({
        ...line,
        amount: line.kind === "writeOff" ? -applied / 100 : line.amount,
      });
  }
  return { opening, closing, entries };
}
