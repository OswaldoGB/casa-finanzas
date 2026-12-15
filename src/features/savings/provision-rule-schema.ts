import { z } from "zod";

const uuid = z.string().uuid();
export const provisionRuleSchema = z.object({
  income: z.union([uuid, z.literal(""), z.literal("calendar")]),
  starts: z.string().date(),
  calculation: z.enum(["fixed", "percent", "target"]),
  value: z.coerce.number().positive().multipleOf(0.01).max(999999999999.99),
  priority: z.coerce.number().int().min(1).max(1000),
  mode: z.enum(["confirm", "auto"]),
  frequency: z.enum(["weekly", "biweekly", "monthly", "yearly", "early_payday", "semi_monthly"]).optional(),
  uncapped: z.literal("on").optional(),
});
