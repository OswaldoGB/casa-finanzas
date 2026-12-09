import { describe, expect, it } from "vitest";
import { cardStatementCycle, purchaseStatementDates } from "./card-cycle";

describe("cardStatementCycle", () => {
  it("returns the last closed cycle and its payment date", () => {
    expect(cardStatementCycle("2026-09-27", 15, 5)).toEqual({
      startsOn: "2026-08-16",
      closesOn: "2026-09-15",
      dueOn: "2026-10-05",
    });
  });

  it("uses the previous month when this month's closing date has not arrived", () => {
    expect(cardStatementCycle("2026-09-10", 15, 20)).toEqual({
      startsOn: "2026-07-16",
      closesOn: "2026-08-15",
      dueOn: "2026-08-20",
    });
  });

  it("clamps closing and payment days to short months", () => {
    expect(cardStatementCycle("2027-03-01", 31, 30)).toEqual({
      startsOn: "2027-02-01",
      closesOn: "2027-02-28",
      dueOn: "2027-03-30",
    });
  });
});

it("estima el primer corte a partir de la compra y respeta el corte corregido", () => {
  expect(purchaseStatementDates("2027-01-08", 7, 25)).toEqual({
    close: "2027-02-07",
    due: "2027-02-25",
  });
  expect(purchaseStatementDates("2027-01-07", 7, 25, "2027-02-07")).toEqual({
    close: "2027-02-07",
    due: "2027-02-25",
  });
  expect(purchaseStatementDates("2027-02-20", 28, 31)).toEqual({
    close: "2027-02-28",
    due: "2027-03-31",
  });
});
