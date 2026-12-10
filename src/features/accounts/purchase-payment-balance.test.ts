import { describe, expect, it } from "vitest";
import { purchasePaymentBalance } from "./purchase-payment-balance";

describe("purchasePaymentBalance", () => {
  it("reserva los abonos programados sin contarlos como pagos reales", () => {
    expect(purchasePaymentBalance(50, [10.03, 9.97], [5.10, 4.90])).toEqual({
      remaining: 30,
      unplanned: 20,
    });
  });

  it("mantiene el centavo pendiente y evita saldos programables negativos", () => {
    expect(purchasePaymentBalance(0.30, [0.10, 0.19], [0.02])).toEqual({
      remaining: 0.01,
      unplanned: 0,
    });
  });
});
