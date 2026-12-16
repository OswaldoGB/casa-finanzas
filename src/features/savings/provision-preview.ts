import { decimalToCents } from "../finance/balances";
import { nextRecurringDate, type RecurrenceFrequency } from "../finance/recurrence";

export function provisionPreview(input: {
  first: string;
  starts: string;
  anchor: string;
  end: string | null;
  frequency: RecurrenceFrequency;
  interval: number;
  calculation: "fixed" | "percent" | "target";
  value: number;
  missing: number;
  targetDate: string | null;
  income: number | null;
  available: number | undefined;
  through?: string;
  advanceOn?: string | null;
}) {
  const rows: { date: string; requested: number; availableAfter: number | undefined }[] = [];
  let date = input.first;
  const effectiveDate = (slot: string) => slot === input.first ? input.advanceOn ?? slot : slot;
  let remaining = Math.max(0, Math.round(input.missing * 100));
  let available = input.available === undefined ? undefined : decimalToCents(input.available);
  const income = input.income === null ? null : decimalToCents(input.income);
  const next = (current: string) => nextRecurringDate(current, input.anchor, input.frequency, input.interval);
  const targetThrough = input.targetDate && input.end && input.end < input.targetDate ? input.end : input.targetDate;
  for (let i = 0; date < input.starts && i < 1000; i++) date = next(date);
  if (date < input.starts) return rows;
  let targetSlots = 1;
  if (input.calculation === "target" && targetThrough) {
    for (let upcoming = next(date); upcoming <= targetThrough && targetSlots < 1000; upcoming = next(upcoming))
      targetSlots++;
  }
  for (
    let i = 0;
    i < (input.through ? 31 : 3) && remaining > 0 &&
      (!input.end || date <= input.end) && (!input.through || effectiveDate(date) <= input.through);
    i++
  ) {
    const target = input.calculation === "target"
      ? Math.ceil(remaining / Math.max(1, targetSlots))
      : input.calculation === "percent"
        ? Math.round((income ?? 0) * input.value / 100)
        : Math.round(input.value * 100);
    const requested = Math.max(0, Math.min(remaining, target, income ?? Infinity));
    if (requested === 0) break;
    if (available !== undefined) {
      available += income ?? 0;
      const applied = Math.min(requested, Math.max(0, available));
      remaining -= applied;
      available -= applied;
    } else {
      remaining -= requested;
    }
    rows.push({ date: effectiveDate(date), requested: requested / 100, availableAfter: available === undefined ? undefined : available / 100 });
    date = next(date);
    targetSlots--;
  }
  return rows;
}
