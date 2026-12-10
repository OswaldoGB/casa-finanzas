export function purchasePaymentBalance(
  total: number,
  paid: number[],
  planned: number[],
) {
  const sumCents = (amounts: number[]) =>
    amounts.reduce((sum, amount) => sum + Math.round(amount * 100), 0);
  const remaining = Math.max(0, Math.round(total * 100) - sumCents(paid));
  return {
    remaining: remaining / 100,
    unplanned: Math.max(0, remaining - sumCents(planned)) / 100,
  };
}
