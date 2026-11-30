import type { Loan } from "./schemas";

export const loanFilters = ["all", "active", "partial", "paid"] as const;
export const loanSorts = [
  "date_desc",
  "date_asc",
  "amount_desc",
  "amount_asc",
  "pending_desc",
] as const;
export const loanSortOptions: [LoanSort, string][] = [
  ["date_desc", "Más recientes"],
  ["date_asc", "Más antiguos"],
  ["amount_desc", "Mayor monto"],
  ["amount_asc", "Menor monto"],
  ["pending_desc", "Mayor saldo pendiente"],
];
export type LoanFilter = (typeof loanFilters)[number];
export type LoanSort = (typeof loanSorts)[number];

export function readLoanFilters(params: { filter?: string; sort?: string }): {
  filter: LoanFilter;
  sort: LoanSort;
} {
  return {
    filter: loanFilters.includes(params.filter as LoanFilter)
      ? (params.filter as LoanFilter)
      : "all",
    sort: loanSorts.includes(params.sort as LoanSort)
      ? (params.sort as LoanSort)
      : "date_desc",
  };
}

export function organizeLoans(
  loans: Loan[],
  filter: LoanFilter,
  sort: LoanSort,
) {
  const compare = (a: Loan, b: Loan) => {
    if (sort === "amount_desc") return b.amount - a.amount;
    if (sort === "amount_asc") return a.amount - b.amount;
    if (sort === "pending_desc") return b.pending - a.pending;
    if (sort === "date_asc") return a.date.localeCompare(b.date);
    return b.date.localeCompare(a.date);
  };
  // Saldado = pagado, incobrable o sin saldo pendiente: nunca se mezcla con los activos.
  const settled = (loan: Loan) => loan.status !== "active" || loan.pending <= 0;
  const paid = loans.filter(settled);
  const current = loans.filter((loan) => !settled(loan));
  const filtered =
    filter === "paid"
      ? []
      : current.filter((loan) =>
          filter === "partial"
            ? loan.status === "active" && loan.recovered > 0
            : filter === "active"
              ? loan.status === "active" && loan.recovered === 0
              : true,
        );
  return {
    current: filtered.sort(compare),
    paid: (filter === "all" || filter === "paid" ? paid : []).sort(compare),
  };
}
