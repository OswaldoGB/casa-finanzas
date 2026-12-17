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
  type LoanBalance = {
    principal?: StatementLine;
    cents: number;
    opening: number;
    adjustments: StatementLine[];
  };
  const balances = new Map<string, LoanBalance>();
  const opening = { lent: 0, borrowed: 0 };
  const closing = { lent: 0, borrowed: 0 };

  for (const line of ordered) {
    const balance: LoanBalance = balances.get(line.loanId) ?? { cents: 0, opening: 0, adjustments: [] };
    const before = balance.cents;
    const cents = decimalToCents(line.amount);
    const delta = line.kind === "principal" ? cents : line.kind === "repayment" ? -cents : -before;
    balance.cents = Math.max(0, before + delta);
    const applied = balance.cents - before;
    if (from && line.date < from) balance.opening += applied;
    if (line.kind === "principal") balance.principal ??= line;
    else if (applied < 0) balance.adjustments.push({ ...line, amount: -applied / 100 });
    balances.set(line.loanId, balance);
  }

  const groups = [...balances.values()].flatMap((balance) => {
    if (!balance.principal || (!includeClosed && balance.cents === 0)) return [];
    const { principal, cents, adjustments } = balance;
    opening[principal.direction] += balance.opening;
    closing[principal.direction] += cents;
    return [{ principal, balanceCents: cents, adjustments }];
  });
  return {
    opening,
    closing,
    includedLoans: new Set(groups.map(({ principal }) => principal.loanId)),
    groups,
  };
}
