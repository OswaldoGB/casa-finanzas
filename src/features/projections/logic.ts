import {
  nextRecurringDate,
  type RecurrenceFrequency,
} from "../finance/recurrence";

export type ProjectionInput = {
  today: string;
  accounts: {
    id: string;
    name: string;
    type: string;
    balance: number;
    statement_closing_day: number | null;
    payment_due_day: number | null;
    statement_close: string | null;
    statement_unpaid: number;
    installment_future?: number;
    reconciled_due_on?: string | null;
    reconciled_unpaid?: number | null;
    reconciled_payments?: { dueOn: string; unpaid: number }[];
  }[];
  installments?: {
    card_id: string;
    close_date: string;
    due_date: string;
    amount: number;
  }[];
  stagedPlans?: {
    id: string;
    card: string;
    date: string;
    amount: number;
    name: string;
    due?: string | null;
  }[];
  overrides?: {
    rule_id: string;
    scheduled_on: string;
    effective_on: string;
    operation: "link" | "skip" | "reschedule";
    amount: number | null;
  }[];
  reserved?: number;
  collectibleLoans?: {
    id: string;
    name: string;
    pending: number;
    due: string | null;
  }[];
  recurring: {
    id: string;
    name: string;
    type:
      | "income"
      | "expense"
      | "transfer"
      | "loan_out"
      | "loan_repayment"
      | "goal_contribution"
      | "goal_withdrawal";
    amount: number;
    account_id: string | null;
    destination_account_id: string | null;
    category_id: string | null;
    frequency: RecurrenceFrequency;
    interval_count: number;
    start_date: string;
    end_date: string | null;
    next_run_date: string;
    mode: "auto" | "confirm";
  }[];
  budgets: {
    month: string;
    rows: {
      id: string;
      category_id: string;
      name: string;
      color: string;
      amount: number;
      carry_over: boolean;
      carried: number;
      available: number;
      spent: number;
    }[];
  }[];
};
export type Scenario = {
  type: "income" | "expense";
  amount: number;
  date: string;
  name?: string;
};
const cents = (value: number) => Math.round(value * 100);
const liquid = (type: string) => ["cash", "checking", "savings"].includes(type);
const iso = (value: Date) => value.toISOString().slice(0, 10);
function monthDate(month: string, offset: number, day = 1) {
  const date = new Date(`${month.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const last = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return iso(date);
}
function chargeDue(date: string, closing: number, payment: number) {
  const close = monthDate(
    date,
    date <= monthDate(date, 0, closing) ? 0 : 1,
    closing,
  );
  return monthDate(
    close,
    monthDate(close, 0, payment) > close ? 0 : 1,
    payment,
  );
}

type CashEvent = {
  date: string;
  amount: number;
  name: string;
  kind: "recurring" | "card" | "installment" | "scenario" | "staged";
};

function forecast(
  input: ProjectionInput,
  months: 3 | 6 | 12 = 12,
  scenario?: Scenario,
) {
  const accounts = new Map(
    input.accounts.map((account) => [account.id, account]),
  );
  const end = monthDate(input.today, months);
  const events: CashEvent[] = [];
  const initial = input.accounts
    .filter((account) => liquid(account.type))
    .reduce((sum, account) => sum + cents(account.balance), 0);
  const cardPayments: {
    card: string;
    date: string;
    amount: number;
    kind: "card" | "installment";
  }[] = [];
  const credits: { card: string; date: string; amount: number }[] = [];
  const categoryExpenses = new Map<string, number>();
  for (const account of input.accounts) {
    if (
      account.type !== "credit_card" ||
      !account.statement_closing_day ||
      !account.payment_due_day
    )
      continue;
    const close =
      account.statement_close ??
      monthDate(input.today, -1, account.statement_closing_day);
    const estimatedDue = monthDate(
      close,
      monthDate(close, 0, account.payment_due_day) > close ? 0 : 1,
      account.payment_due_day,
    );
    const due = account.reconciled_due_on ?? estimatedDue;
    const unpaid = Math.max(
      0,
      cents(
        account.reconciled_payments
          ? account.reconciled_payments.reduce(
              (sum, item) => sum + item.unpaid,
              0,
            )
          : (account.reconciled_unpaid ?? account.statement_unpaid),
      ),
    );
    const scheduledFuture = Math.max(0, cents(account.installment_future ?? 0));
    const future = scheduledFuture;
    let remaining = future;
    for (const installment of (input.installments ?? [])
      .filter((row) => row.card_id === account.id)
      .sort((a, b) => a.due_date.localeCompare(b.due_date))) {
      const amount = Math.min(remaining, cents(installment.amount));
      if (amount > 0)
        cardPayments.push({
          card: account.id,
          kind: "installment",
          date:
            installment.due_date < input.today
              ? input.today
              : installment.due_date,
          amount,
        });
      remaining -= amount;
    }
    if (
      account.balance < 0 &&
      !future &&
      account.reconciled_payments === undefined
    )
      credits.push({
        card: account.id,
        date: input.today,
        amount: -cents(account.balance),
      });
    for (const payment of account.reconciled_payments ?? [
      { dueOn: due, unpaid: unpaid / 100 },
    ])
      cardPayments.push({
        card: account.id,
        kind: "card",
        date: payment.dueOn < input.today ? input.today : payment.dueOn,
        amount: cents(payment.unpaid),
      });
    cardPayments.push({
      card: account.id,
      kind: "card",
      date: chargeDue(
        input.today,
        account.statement_closing_day,
        account.payment_due_day,
      ),
      amount: Math.max(0, cents(account.balance) - unpaid - future),
    });
  }
  const overrides = new Map(
    (input.overrides ?? []).map((row) => [
      `${row.rule_id}:${row.scheduled_on}`,
      row,
    ]),
  );
  for (const rule of input.recurring) {
    const source = rule.account_id ? accounts.get(rule.account_id) : undefined;
    const destination = rule.destination_account_id
      ? accounts.get(rule.destination_account_id)
      : undefined;
    if (!source) continue;
    let scheduled = rule.next_run_date;
    while (scheduled < end && (!rule.end_date || scheduled <= rule.end_date)) {
      const override = overrides.get(`${rule.id}:${scheduled}`);
      const date = override?.effective_on ?? scheduled;
      if (
        (!override || override.operation === "reschedule") &&
        date >= input.today &&
        date < end
      ) {
        const amount = cents(override?.amount ?? rule.amount);
        let impact = 0;
        if (liquid(source.type))
          impact =
            rule.type === "income" || rule.type === "loan_repayment"
              ? amount
              : -amount;
        if (
          ["transfer", "goal_contribution", "goal_withdrawal"].includes(
            rule.type,
          ) &&
          destination &&
          liquid(destination.type)
        )
          impact += amount;
        if (impact)
          events.push({
            date,
            amount: impact,
            name: rule.name,
            kind: "recurring",
          });
        if (
          [
            "expense",
            "transfer",
            "loan_out",
            "goal_contribution",
            "goal_withdrawal",
          ].includes(rule.type) &&
          source.type === "credit_card" &&
          source.statement_closing_day &&
          source.payment_due_day
        )
          cardPayments.push({
            card: source.id,
            kind: "card",
            date: chargeDue(
              date,
              source.statement_closing_day,
              source.payment_due_day,
            ),
            amount,
          });
        if (
          ["income", "loan_repayment"].includes(rule.type) &&
          source.type === "credit_card"
        )
          credits.push({ card: source.id, date, amount });
        if (
          ["transfer", "goal_contribution", "goal_withdrawal"].includes(
            rule.type,
          ) &&
          destination?.type === "credit_card"
        )
          credits.push({ card: destination.id, date, amount });
        if (
          rule.type === "expense" &&
          rule.category_id &&
          (liquid(source.type) || source.type === "credit_card")
        ) {
          const key = `${date.slice(0, 7)}:${rule.category_id}`;
          categoryExpenses.set(key, (categoryExpenses.get(key) ?? 0) + amount);
        }
      }
      scheduled = nextRecurringDate(
        scheduled,
        rule.start_date,
        rule.frequency,
        rule.interval_count,
      );
    }
  }
  cardPayments.sort((a, b) => a.date.localeCompare(b.date));
  credits.sort((a, b) => a.date.localeCompare(b.date));
  for (const credit of credits) {
    let remaining = credit.amount;
    for (const payment of cardPayments) {
      if (payment.card !== credit.card || payment.date < credit.date) continue;
      const applied = Math.min(payment.amount, remaining);
      payment.amount -= applied;
      remaining -= applied;
    }
  }
  for (const plan of input.stagedPlans ?? []) {
    const date = plan.date < input.today ? input.today : plan.date;
    if (date >= end) continue;
    const due = plan.due && (plan.due < input.today ? input.today : plan.due);
    if (due && date > due) continue;
    let remaining = cents(plan.amount);
    for (const payment of cardPayments) {
      if (payment.card !== plan.card || payment.date < date) continue;
      if (due && payment.date !== due) continue;
      const applied = Math.min(payment.amount, remaining);
      payment.amount -= applied;
      remaining -= applied;
      if (remaining <= 0) break;
    }
    const applied = cents(plan.amount) - remaining;
    if (applied > 0)
      events.push({ date, amount: -applied, name: plan.name, kind: "staged" });
  }
  events.push(
    ...cardPayments
      .filter((payment) => payment.amount > 0)
      .map((payment) => ({
        date: payment.date,
        amount: -payment.amount,
        name: accounts.get(payment.card)?.name ?? "Tarjeta",
        kind: payment.kind,
      })),
  );
  if (
    scenario &&
    scenario.amount > 0 &&
    Number.isFinite(scenario.amount) &&
    scenario.date >= input.today &&
    scenario.date < end
  )
    events.push({
      date: scenario.date,
      amount: cents(scenario.amount) * (scenario.type === "income" ? 1 : -1),
      name: scenario.name ?? "Escenario",
      kind: "scenario",
    });
  return { events, categoryExpenses, initial };
}

export function projectCash(
  input: ProjectionInput,
  months: 3 | 6 | 12 = 12,
  scenario?: Scenario,
) {
  const { events, categoryExpenses, initial } = forecast(
    input,
    months,
    scenario,
  );
  let balance = initial;
  const current = input.budgets.find(
    (budget) => budget.month.slice(0, 7) === input.today.slice(0, 7),
  );
  return Array.from({ length: months }, (_, index) => {
    const month = monthDate(input.today, index);
    const scheduled = events.filter(
      (event) => event.date.slice(0, 7) === month.slice(0, 7),
    );
    const budget = input.budgets.find(
      (item) => item.month.slice(0, 7) === month.slice(0, 7),
    );
    const explicit = new Map(
      (budget?.rows ?? []).map((row) => [row.category_id, row]),
    );
    const merged = new Map(
      (current?.rows ?? []).map((row) => [row.category_id, row]),
    );
    for (const [category, row] of explicit) merged.set(category, row);
    const budgetReserve = [...merged.values()].reduce((sum, row) => {
      const planned =
        index === 0
          ? Math.max(0, cents(row.available) - cents(row.spent))
          : explicit.has(row.category_id)
            ? cents(row.available)
            : cents(row.amount);
      return (
        sum +
        Math.max(
          0,
          planned -
            (categoryExpenses.get(`${month.slice(0, 7)}:${row.category_id}`) ??
              0),
        )
      );
    }, 0);
    const income = scheduled
      .filter((event) => event.amount > 0)
      .reduce((sum, event) => sum + event.amount, 0);
    const expense =
      budgetReserve -
      scheduled
        .filter((event) => event.amount < 0)
        .reduce((sum, event) => sum + event.amount, 0);
    balance += income - expense;
    return {
      month,
      income: income / 100,
      expense: expense / 100,
      budget: budgetReserve / 100,
      balance: balance / 100,
    };
  });
}

export function projectCashCalendar(
  input: ProjectionInput,
  horizon: 14 | 30,
  scenario?: Scenario,
) {
  const { events, initial } = forecast(input, 3, scenario);
  const until = new Date(`${input.today}T00:00:00Z`);
  until.setUTCDate(until.getUTCDate() + horizon - 1);
  const end = iso(until);
  const byDay = new Map<string, CashEvent[]>();
  for (const entry of events) {
    if (entry.date > end) continue;
    const entries = byDay.get(entry.date);
    if (entries) entries.push(entry);
    else byDay.set(entry.date, [entry]);
  }

  let balance = initial;
  let lowest = { date: input.today, balance: initial / 100 };
  const days = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, entries]) => {
      for (const event of entries) balance += event.amount;
      if (balance / 100 < lowest.balance)
        lowest = { date, balance: balance / 100 };
      return {
        date,
        balance: balance / 100,
        events: entries.map((event) => ({
          ...event,
          amount: event.amount / 100,
        })),
      };
    });
  return { days, end, lowest, initial: initial / 100, final: balance / 100 };
}
