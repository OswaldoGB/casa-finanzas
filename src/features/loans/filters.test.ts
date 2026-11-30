import { expect, it } from "vitest";
import type { Loan } from "./schemas";
import { organizeLoans } from "./filters";

const loan = (overrides: Partial<Loan>): Loan => ({
  id: crypto.randomUUID(),
  direction: "lent",
  debtor: "Ana",
  amount: 100,
  date: "2026-09-01",
  expected_payment_date: null,
  notes: null,
  status: "active",
  lent: 100,
  recovered: 0,
  pending: 100,
  overdue: false,
  source_account_id: null,
  source_account_name: null,
  source_account_type: null,
  already_recorded: false,
  ...overrides,
});

const loans = [
  loan({ debtor: "Pendiente", date: "2026-09-01", amount: 300 }),
  loan({ debtor: "Parcial", date: "2026-08-01", recovered: 20, pending: 80 }),
  loan({ debtor: "Pagado", status: "paid", recovered: 100, pending: 0 }),
];

it("separa los préstamos pagados de los que aún tienen saldo", () => {
  const result = organizeLoans(loans, "all", "date_desc");
  expect(result.current.map((item) => item.debtor)).toEqual([
    "Pendiente",
    "Parcial",
  ]);
  expect(result.paid.map((item) => item.debtor)).toEqual(["Pagado"]);
});

it("filtra los préstamos parciales y ordena por mayor valor", () => {
  const result = organizeLoans(loans, "partial", "amount_desc");
  expect(result.current.map((item) => item.debtor)).toEqual(["Parcial"]);
  expect(result.paid).toEqual([]);
});

 it("agrupa los incobrables con los préstamos cerrados", () => {
  const result = organizeLoans([...loans, loan({ debtor: "Incobrable", status: "written_off" })], "all", "date_desc");
  expect(result.current.map((item) => item.debtor)).not.toContain("Incobrable");
  expect(result.paid.map((item) => item.debtor)).toContain("Incobrable");
});

it("un préstamo activo con saldo $0 va con los saldados, y se puede ordenar por saldo pendiente", () => {
  const zero = loan({ debtor: "Cero", status: "active", pending: 0 });
  const big = loan({ debtor: "Grande", status: "active", pending: 90, recovered: 10 });
  const small = loan({ debtor: "Chico", status: "active", pending: 5, recovered: 95 });
  const result = organizeLoans([zero, big, small], "all", "pending_desc");
  expect(result.current.map((l) => l.debtor)).toEqual(["Grande", "Chico"]);
  expect(result.paid.map((l) => l.debtor)).toEqual(["Cero"]);
});
