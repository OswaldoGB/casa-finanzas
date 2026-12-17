import { describe, expect, it } from "vitest";
import { summarizeStatement, type StatementLine } from "./statement";

const line = (
  id: string,
  date: string,
  amount: number,
  kind: StatementLine["kind"],
  direction: StatementLine["direction"] = "lent",
): StatementLine => ({
  id,
  loanId: direction,
  direction,
  date,
  label: "Compra",
  kind,
  amount,
});

describe("estado de cuenta por persona", () => {
  const lines = [
    line("1", "2026-10-08", 11.25, "principal"),
    line("2", "2026-10-18", 5.25, "repayment"),
    line("3", "2026-11-04", 1, "repayment"),
    line("4", "2026-11-16", 3.65, "repayment"),
    line("5", "2026-11-20", 0, "writeOff"),
    line("6", "2026-11-01", 35, "principal", "borrowed"),
    line("7", "2026-12-01", 10, "repayment", "borrowed"),
  ];

  it("reconstruye saldos al cierre sin incluir abonos posteriores", () => {
    const report = summarizeStatement(lines, "2026-11-01", "2026-11-19");
    expect(report.opening).toEqual({ lent: 600, borrowed: 0 });
    expect(report.closing).toEqual({ lent: 135, borrowed: 3500 });
    expect(report.groups.map(({ principal, balanceCents, adjustments }) => ({
      id: principal.id, balanceCents, adjustments: adjustments.map(({ id }) => id),
    }))).toEqual([
      { id: "1", balanceCents: 135, adjustments: ["2", "3", "4"] },
      { id: "6", balanceCents: 3500, adjustments: [] },
    ]);
  });
  it("aplica lo incobrable en su fecha y conserva separadas ambas direcciones", () => {
    const report = summarizeStatement([...lines].reverse(), null, "2026-12-01", true);
    expect(report.closing).toEqual({ lent: 0, borrowed: 2500 });
    expect(report.groups.flatMap(({ adjustments }) => adjustments).find(({ kind }) => kind === "writeOff")?.amount).toBe(
      1.35,
    );
  });
  it("incluye solo préstamos con saldo vigente al corte, incluso si se pagaron después", () => {
    const paidLoan = [
      { ...line("8", "2026-10-10", 25, "principal"), loanId: "paid" },
      { ...line("9", "2026-11-10", 25, "repayment"), loanId: "paid" },
    ];
    const history = [...lines, ...paidLoan];
    const beforePayment = summarizeStatement(history, null, "2026-11-09");
    expect(beforePayment.groups.some(({ principal }) => principal.loanId === "paid")).toBe(true);

    const atClose = summarizeStatement(history, "2026-11-01", "2026-11-20");
    expect(atClose.opening).toEqual({ lent: 0, borrowed: 0 });
    expect(atClose.closing).toEqual({ lent: 0, borrowed: 3500 });
    expect(atClose.groups.map(({ principal }) => principal.id)).toEqual(["6"]);
    const fullHistory = summarizeStatement(history, "2026-11-01", "2026-11-20", true);
    expect(fullHistory.closing).toEqual(atClose.closing);
    expect(fullHistory.groups.find(({ principal }) => principal.loanId === "paid")?.adjustments.some(({ id }) => id === "9")).toBe(true);
  });
});
