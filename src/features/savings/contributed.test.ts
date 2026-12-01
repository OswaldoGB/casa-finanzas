import { expect, it } from "vitest";
import { contributed } from "./schemas";

it("el avance cuenta lo aportado aunque se haya gastado en la meta", () => {
  // Aporté 300, gasté 120 en la maleta del viaje: quedan 180 apartados.
  expect(contributed({ balance: 180, spent: 120 })).toBe(300);
  expect(contributed({ balance: 50.1, spent: 0.2 })).toBe(50.3);
  expect(contributed({ balance: 75, spent: 0 })).toBe(75);
});
