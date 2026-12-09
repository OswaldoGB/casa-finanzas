import { decimalToCents } from "../finance/balances";

const iso = (date: Date) => date.toISOString().slice(0, 10);
const days = (date: Date, amount: number) => {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + amount);
  return result;
};

export function previousReportRange(range: { from: string; to: string }) {
  const start = new Date(`${range.from}T00:00:00Z`);
  const end = new Date(`${range.to}T00:00:00Z`);
  if (
    start.getUTCDate() === 1 &&
    range.from.slice(0, 7) === range.to.slice(0, 7)
  ) {
    const previousEnd = days(start, -1);
    const previousStart = new Date(previousEnd);
    previousStart.setUTCDate(1);
    const lastDay = previousEnd.getUTCDate();
    const comparable = new Date(previousStart);
    comparable.setUTCDate(
      iso(days(end, 1)).endsWith("-01")
        ? lastDay
        : Math.min(lastDay, end.getUTCDate()),
    );
    return { from: iso(previousStart), to: iso(comparable) };
  }

  return {
    from: iso(
      new Date(
        start.getTime() - (end.getTime() - start.getTime()) - 86_400_000,
      ),
    ),
    to: iso(days(start, -1)),
  };
}

type Category = {
  id: string;
  name: string;
  color: string;
  icon: string;
  amount: number;
};

export function compareCategories(
  current: Category[],
  previous: Category[],
  total: number,
) {
  const first = new Map(current.map((row) => [row.id, row]));
  const second = new Map(previous.map((row) => [row.id, row]));
  return [...new Set([...first.keys(), ...second.keys()])]
    .map((id) => {
      const row = first.get(id) ?? second.get(id)!;
      const actual = first.get(id)?.amount ?? 0;
      const prior = second.get(id)?.amount ?? 0;
      return {
        ...row,
        actual,
        prior,
        change: (decimalToCents(actual) - decimalToCents(prior)) / 100,
        share: total > 0 ? actual / total : 0,
      };
    })
    .sort((a, b) => b.actual - a.actual || b.prior - a.prior);
}
