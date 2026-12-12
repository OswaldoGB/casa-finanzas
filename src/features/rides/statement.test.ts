import { describe, expect, it } from "vitest";
import { rideBalance, rideStatement, statementText } from "./statement";

const rides = [
  { date: "2026-11-28", amount: 4 },
  { date: "2026-12-01", amount: 4 },
  { date: "2026-12-03", amount: 4 },
  { date: "2026-12-04", amount: 4 },
];
const payments = [
  { date: "2026-11-30", amount: 2 },
  { date: "2026-12-05", amount: 5 },
];

describe("estado de cuenta de raites", () => {
  it("arrastra el saldo anterior y descuenta los pagos del mes", () => {
    const st = rideStatement(rides, payments, "2026-12");
    expect(st).toMatchObject({ previous: 2, ridesTotal: 12, paymentsTotal: 5, balance: 9 });
    expect(st.monthRides.map((r) => r.date)).toEqual(["2026-12-01", "2026-12-03", "2026-12-04"]);
    expect(rideBalance(rides, payments)).toBe(9);
  });
  it("arma un texto listo para mandar", () => {
    const text = statementText("Ana", rideStatement(rides, payments, "2026-12"));
    expect(text).toContain("Raites (3): 1, 3, 4 dic");
    expect(text).toContain("Total del mes: 3 × $4.00 = $12.00");
    expect(text).toContain("Saldo anterior: $2.00");
    expect(text).toContain("Pagos: 5 dic $5.00");
    expect(text).toContain("Saldo pendiente: $9.00");
  });
  it("mes sin raites y saldo a favor", () => {
    const st = rideStatement([], [{ date: "2027-01-02", amount: 3 }], "2027-01");
    expect(statementText("Ana", st)).toContain("Saldo a tu favor: $3.00");
  });
});
