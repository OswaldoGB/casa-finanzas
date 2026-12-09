import { expect, it } from "vitest";
import { compareCategories, previousReportRange } from "./comparison";

it("compares matching days for a partial month and full months for complete periods", () => {
  expect(previousReportRange({ from: "2026-12-01", to: "2026-12-09" })).toEqual(
    { from: "2026-11-01", to: "2026-11-09" },
  );
  expect(previousReportRange({ from: "2028-03-01", to: "2028-03-30" })).toEqual(
    { from: "2028-02-01", to: "2028-02-29" },
  );
  expect(previousReportRange({ from: "2026-02-01", to: "2026-02-28" })).toEqual(
    { from: "2026-01-01", to: "2026-01-31" },
  );
});

it("compares an arbitrary range against the immediately preceding window", () => {
  expect(previousReportRange({ from: "2027-01-03", to: "2027-01-07" })).toEqual(
    { from: "2026-12-29", to: "2027-01-02" },
  );
});

it("keeps new and disappearing categories and compares exact cents", () => {
  const row = (id: string, amount: number) => ({
    id,
    name: id,
    amount,
    color: "#cc0000",
    icon: "tag",
  });
  const result = compareCategories(
    [row("A", 0.3), row("B", 0.2)],
    [row("A", 0.1), row("C", 0.5)],
    0.5,
  );
  expect(result.map(({ id, change, share }) => [id, change, share])).toEqual([
    ["A", 0.2, 0.6],
    ["B", 0.2, 0.4],
    ["C", -0.5, 0],
  ]);
});
