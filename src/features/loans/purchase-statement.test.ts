import { describe, expect, it } from "vitest";
import { describePurchaseMethod, purchaseStatementTotals, sumPurchaseAllocations } from "./purchase-statement";

describe("purchase statement", () => {
  it("counts the selected items once and adds allocations from different loans", () => {
    const references = [
      { loanId: "a", purchaseId: "x", cents: 900 },
      { loanId: "b", purchaseId: "x", cents: 250 },
    ];
    const items = [
      { loanId: "a", purchaseId: "x", cents: 300 },
      { loanId: "a", purchaseId: "x", cents: 175 },
      { loanId: "a", purchaseId: "y", cents: 100 },
    ];
    expect([...sumPurchaseAllocations(references, items)]).toEqual([["x", 725], ["y", 100]]);
  });

  it("groups by the actual credit card even when purchases share a payment method", () => {
    const method = { id: "credit", name: "Tarjeta", type: "credit" as const };
    const rows = [
      { id: "1", card: "visa", name: "Visa", cents: 300 },
      { id: "2", card: "mc", name: "Mastercard", cents: 250 },
      { id: "3", card: "visa", name: "Visa", cents: 75 },
    ].map(({ id, card, name, cents }) => ({
      id, date: "2026-12-16", label: "Compra", cents,
      ...describePurchaseMethod({ account: { id: card, type: "credit_card", name }, method }),
    }));
    expect(purchaseStatementTotals(rows)).toEqual([
      { id: "card:visa", name: "Visa", cents: 375 },
      { id: "card:mc", name: "Mastercard", cents: 250 },
    ]);
  });
});
