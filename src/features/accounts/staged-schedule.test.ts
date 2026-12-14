import { expect, it } from "vitest";
import { stagedSchedule } from "./staged-schedule";

it("reparte todos los centavos y termina en la fecha de pago", () => {
  expect(stagedSchedule(100, 3, "2027-01-31", "2027-02-20")).toEqual([
    { date: "2027-01-31", amount: 33.34 },
    { date: "2027-02-10", amount: 33.33 },
    { date: "2027-02-20", amount: 33.33 },
  ]);
});

it("tolera campos incompletos y rechaza cuotas de cero centavos", () => {
  expect(stagedSchedule(NaN, 3, "", "2027-02-20")).toEqual([]);
  expect(stagedSchedule(0.01, 2, "2027-01-31", "2027-02-20")).toEqual([]);
  expect(stagedSchedule(100, 3, "2027-02-19", "2027-02-20")).toEqual([]);
});
