import { expect, it } from "vitest";
import { provisionPreview } from "./provision-preview";

it("reparte el objetivo entre los aportes elegibles y refleja el saldo libre", () => {
  expect(provisionPreview({
    first: "2027-01-31", starts: "2027-01-01", anchor: "2027-01-31",
    frequency: "monthly", interval: 1, end: null, targetDate: "2027-03-31",
    calculation: "target", value: 1, missing: 100, income: 50, available: 20,
  })).toEqual([
    { date: "2027-01-31", requested: 33.34, availableAfter: 36.66 },
    { date: "2027-02-28", requested: 33.33, availableAfter: 53.33 },
    { date: "2027-03-31", requested: 33.33, availableAfter: 70 },
  ]);
});

it("incluye todos los aportes semanales dentro del horizonte de Provisiones", () => {
  const rows = provisionPreview({
    first: "2026-12-10", starts: "2026-12-10", anchor: "2026-12-10",
    frequency: "weekly", interval: 1, end: null, targetDate: null,
    calculation: "fixed", value: 10, missing: 100, income: null, available: undefined,
    through: "2027-01-09",
  });
  expect(rows.map((row) => row.date)).toEqual([
    "2026-12-10", "2026-12-17", "2026-12-24", "2026-12-31", "2027-01-07",
  ]);
});
