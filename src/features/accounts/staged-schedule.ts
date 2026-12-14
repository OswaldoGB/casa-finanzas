import { decimalToCents } from "../finance/balances";

export function stagedSchedule(amount: number, count: number, firstDate: string, dueOn: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(String(amount)) ||
      !Number.isInteger(count) || count < 1 || count > 36 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(firstDate)) return [];
  const cents = decimalToCents(amount);
  if (!Number.isSafeInteger(cents) || cents < count) return [];
  const start = new Date(`${firstDate}T00:00:00Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== firstDate) return [];
  const day = 86_400_000;
  const deadline = Date.parse(`${dueOn}T00:00:00Z`);
  const days = (deadline - start.getTime()) / day;
  if (!Number.isInteger(days) || days < count - 1) return [];
  return Array.from({ length: count }, (_, index) => ({
      date: new Date(start.getTime() + (count === 1 ? 0 : Math.round(index * days / (count - 1))) * day).toISOString().slice(0, 10),
      amount: (Math.floor(cents / count) + Number(index < cents % count)) / 100,
  }));
}
