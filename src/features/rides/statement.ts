// Estado de cuenta de raites: saldo anterior + raites del mes − pagos del mes.
// Todo en centavos para no arrastrar errores de coma flotante.
export type Ride = { date: string; amount: number };
export type RidePayment = { date: string; amount: number };

const cents = (n: number) => Math.round(n * 100);
const sumCents = (rows: { amount: number }[]) => rows.reduce((s, r) => s + cents(r.amount), 0);

export function rideBalance(rides: Ride[], payments: RidePayment[]) {
  return (sumCents(rides) - sumCents(payments)) / 100;
}

export function rideStatement(rides: Ride[], payments: RidePayment[], month: string) {
  const start = `${month}-01`;
  const inMonth = (d: string) => d.slice(0, 7) === month;
  const before = (d: string) => d < start;
  const monthRides = rides.filter((r) => inMonth(r.date)).sort((a, b) => a.date.localeCompare(b.date));
  const monthPayments = payments.filter((p) => inMonth(p.date)).sort((a, b) => a.date.localeCompare(b.date));
  const previous = sumCents(rides.filter((r) => before(r.date))) - sumCents(payments.filter((p) => before(p.date)));
  const ridesTotal = sumCents(monthRides);
  const paymentsTotal = sumCents(monthPayments);
  return {
    month,
    monthRides,
    monthPayments,
    previous: previous / 100,
    ridesTotal: ridesTotal / 100,
    paymentsTotal: paymentsTotal / 100,
    balance: (previous + ridesTotal - paymentsTotal) / 100,
  };
}

const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
const day = (d: string) => String(Number(d.slice(8, 10)));
const monthName = (month: string) =>
  new Date(`${month}-15T12:00:00`).toLocaleDateString("es", { month: "long", year: "numeric" });

/** Texto para copiar o mandar por WhatsApp. */
export function statementText(name: string, st: ReturnType<typeof rideStatement>) {
  const label = monthName(st.month);
  const shortMonth = new Date(`${st.month}-15T12:00:00`).toLocaleDateString("es", { month: "short" }).replace(".", "");
  const rates = [...new Set(st.monthRides.map((r) => cents(r.amount)))];
  const detail =
    rates.length === 1 && st.monthRides.length
      ? `${st.monthRides.length} × ${usd(rates[0] / 100)} = ${usd(st.ridesTotal)}`
      : usd(st.ridesTotal);
  const lines = [
    `Estado de cuenta de raites · ${label}`,
    name,
    "",
    st.monthRides.length
      ? `Raites (${st.monthRides.length}): ${st.monthRides.map((r) => day(r.date)).join(", ")} ${shortMonth}`
      : "Raites: ninguno este mes",
    `Total del mes: ${detail}`,
  ];
  if (st.previous !== 0) lines.push(`Saldo anterior: ${usd(st.previous)}`);
  if (st.monthPayments.length)
    lines.push(`Pagos: ${st.monthPayments.map((p) => `${day(p.date)} ${shortMonth} ${usd(p.amount)}`).join(", ")}`);
  lines.push(st.balance > 0 ? `Saldo pendiente: ${usd(st.balance)}` : st.balance < 0 ? `Saldo a tu favor: ${usd(-st.balance)}` : "Saldo: al día");
  return lines.join("\n");
}
