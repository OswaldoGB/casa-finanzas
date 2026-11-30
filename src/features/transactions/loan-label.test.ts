import { describe, expect, it } from "vitest";
import { loanLabel } from "./loan-label";

const lent = { debtor: "Juan", direction: "lent" as const, date: "2026-10-05", notes: null };

describe("loanLabel", () => {
  it("préstamo que di, con ítems o con la nota", () => {
    expect(loanLabel("loan_out", lent, [{ name: "Comida del perro", quantity: 0.5 }])).toBe(
      "Préstamo a Juan · Comida del perro (0.5)",
    );
    expect(loanLabel("loan_out", { ...lent, notes: "Para el taller" })).toBe("Préstamo a Juan · Para el taller");
  });
  it("abono que me hicieron, con la fecha del préstamo", () => {
    expect(loanLabel("loan_repayment", lent)).toMatch(/^Abono de Juan · préstamo del 5 oct/);
  });
  it("abono que yo hago a una deuda", () => {
    expect(loanLabel("loan_out", { ...lent, direction: "borrowed", notes: "Entrada del concierto" })).toMatch(
      /^Abono a Juan · deuda del 5 oct.* · Entrada del concierto$/,
    );
  });
  it("resume muchos ítems", () => {
    const items = ["A", "B", "C", "D"].map((name) => ({ name, quantity: 1 }));
    expect(loanLabel("loan_out", lent, items)).toBe("Préstamo a Juan · A (1), B (1) y 2 más");
  });
});
