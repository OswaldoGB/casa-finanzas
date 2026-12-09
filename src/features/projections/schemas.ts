import { z } from "zod";
export const projectionInputSchema = z.object({
  today: z.string().date(),
  accounts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      type: z.string(),
      balance: z.number(),
      statement_closing_day: z.number().nullable(),
      payment_due_day: z.number().nullable(),
      statement_close: z.string().nullable(),
      statement_unpaid: z
        .number()
        .nullable()
        .transform((value) => value ?? 0),
      installment_future: z.number().default(0),
      reconciled_due_on: z.string().date().nullable().default(null),
      reconciled_unpaid: z.number().nullable().default(null),
    }),
  ),
  installments: z
    .array(
      z.object({
        card_id: z.string(),
        close_date: z.string().date(),
        due_date: z.string().date(),
        amount: z.number(),
      }),
    )
    .default([]),
  recurring: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      type: z.enum([
        "income",
        "expense",
        "transfer",
        "loan_out",
        "loan_repayment",
        "goal_contribution",
        "goal_withdrawal",
      ]),
      amount: z.number(),
      account_id: z.string().nullable(),
      destination_account_id: z.string().nullable(),
      category_id: z.string().nullable(),
      frequency: z.enum(["weekly", "biweekly", "monthly", "yearly", "early_payday"]),
      interval_count: z.number().int().positive(),
      start_date: z.string().date(),
      end_date: z.string().date().nullable(),
      next_run_date: z.string().date(),
      mode: z.enum(["auto", "confirm"]),
    }),
  ),
  budgets: z.array(
    z.object({
      month: z.string().date(),
      rows: z.array(
        z.object({
          id: z.string(),
          category_id: z.string(),
          name: z.string(),
          color: z.string(),
          amount: z.number(),
          carry_over: z.boolean(),
          carried: z.number(),
          available: z.number(),
          spent: z.number(),
        }),
      ),
    }),
  ),
});
