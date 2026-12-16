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
  includeClosed = false,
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
    { direction: StatementDirection; cents: number; opening: number }
  >();
  const opening = { lent: 0, borrowed: 0 };
  const closing = { lent: 0, borrowed: 0 };
  const entries: StatementLine[] = [];

  for (const line of ordered) {
    const balance = balances.get(line.loanId);
    const before = balance?.cents ?? 0;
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
      opening: (balance?.opening ?? 0) + (from && line.date < from ? applied : 0),
    });
    if (!from || line.date >= from)
      entries.push({
        ...line,
        amount: line.kind === "writeOff" ? -applied / 100 : line.amount,
      });
  }
  for (const balance of balances.values()) {
    if (!includeClosed && balance.cents === 0) continue;
    opening[balance.direction] += balance.opening;
    closing[balance.direction] += balance.cents;
  }
  return {
    opening,
    closing,
    includedLoans: new Set([...balances].filter(([, balance]) => includeClosed || balance.cents > 0).map(([id]) => id)),
    entries: includeClosed
      ? entries
      : entries.filter((line) => (balances.get(line.loanId)?.cents ?? 0) > 0),
  };
}
