import { describe, expect, it } from "vitest";
import { isValidQuantity, itemCents, roundQuantity } from "./item-cents";

describe("porciones de ítems", () => {
  it("redondea cada porción al centavo como la base", () => {
    expect(itemCents(0.5, 1299)).toBe(650); // 649.5 → 650
    expect(itemCents(1, 1299)).toBe(1299);
    expect(itemCents(0.333, 1299)).toBe(433);
    expect(itemCents(0.25, 1000)).toBe(250);
  });
  it("resta cantidades sin errores de coma flotante", () => {
    expect(roundQuantity(1 - 0.3 - 0.3 - 0.3)).toBe(0.1);
  });
  it("acepta hasta 3 decimales", () => {
    expect(isValidQuantity(0.5)).toBe(true);
    expect(isValidQuantity(0.125)).toBe(true);
    expect(isValidQuantity(0.1234)).toBe(false);
    expect(isValidQuantity(0)).toBe(false);
  });
});
