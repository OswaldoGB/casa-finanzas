import { describe, expect, it } from "vitest";
import { accountNetWorth, cashFlowPoints, spendableBalance, availableNetWorth } from "./summary";

describe("dashboard summary", () => {
  it("muestra el patrimonio menos lo apartado y lo recupera al retirar", () => {
    expect(availableNetWorth(389.6, 200)).toBe(189.6);
    expect(availableNetWorth(389.6, 150)).toBe(239.6);
    expect(availableNetWorth(389.6, 0)).toBe(389.6);
    expect(availableNetWorth(100.01, 200.02)).toBe(-100.01);
  });
  it("descuenta lo apartado de las cuentas líquidas sin afectar el patrimonio", () => {
    const accounts = [{ id: "multi", type: "savings", balance: 400 }, { id: "investment", type: "investment", balance: 500 }];
    const goals = [{ account_id: "multi", balance: 200 }, { account_id: "investment", balance: 100 }, { account_id: null, balance: 50 }];
    expect(spendableBalance(accounts, goals)).toEqual({ liquid: 400, reserved: 200, available: 200 });
    expect(accountNetWorth(accounts)).toBe(900);
    expect(spendableBalance(accounts, [{ account_id: "multi", balance: 150 }]).available).toBe(250);
  });
  it("subtracts card debt from account assets", () => {
    expect(
      accountNetWorth([
        { type: "checking", balance: 200.1 },
        { type: "savings", balance: 100.2 },
        { type: "credit_card", balance: 50.3 },
      ]),
    ).toBe(250);
  });

  it("descuenta la provisión virtual del disponible sin reducir el saldo de la cuenta", () => {
    const accounts = [{ id: "bank", type: "savings", balance: 100 }];
    expect(spendableBalance(accounts, [{ account_id: null, type: "provision", balance: 20 }]))
      .toEqual({ liquid: 100, reserved: 20, available: 80 });
    expect(accountNetWorth(accounts)).toBe(100);
  });

  it.each([
    { cash: 1000, balance: 650, futureInstallments: 600, worth: 950 },
    { cash: 1000, balance: 650, futureInstallments: 500, worth: 850 },
    { cash: 1000, balance: 650, futureInstallments: 400, worth: 750 },
    { cash: 925, balance: 575, futureInstallments: 400, worth: 750 },
    { cash: 700, balance: 350, futureInstallments: 400, worth: 700 },
    { cash: 300, balance: -50, futureInstallments: 400, worth: 350 },
  ])("counts posted card debt with $futureInstallments in future installments and $balance in card balance", ({ cash, balance, futureInstallments, worth }) => {
    expect(accountNetWorth([
      { type: "checking", balance: cash },
      { type: "credit_card", balance, futureInstallments },
    ])).toBe(worth);
  });

  it("projects signed payments by day from cash and bank balances", () => {
    expect(
      cashFlowPoints(
        "2026-09-27",
        [
          { type: "checking", balance: 100 },
          { type: "credit_card", balance: 50 },
          { type: "investment", balance: 500 },
        ],
        [
          { date: "2026-09-29", cashImpact: -20.1 },
          { date: "2026-09-29", cashImpact: 10.2 },
          { date: "2026-10-01", cashImpact: -50 },
          { date: "2026-11-01", cashImpact: -1000 },
        ],
      ),
    ).toEqual([
      { date: "2026-09-27", balance: 100 },
      { date: "2026-09-29", balance: 90.1 },
      { date: "2026-10-01", balance: 40.1 },
    ]);
  });
});
