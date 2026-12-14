export function FixedStagedPaymentField({ fixed = false }: { fixed?: boolean }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name="fixed" value="1" defaultChecked={fixed} className="mt-1" />
      <input type="hidden" name="fixed" value="0" />
      <span>
        <span className="block font-medium">Fijar débito al patrimonio</span>
        <span className="text-muted-foreground text-xs">
          El importe se refleja en la fecha programada. Confirma cuando hagas el pago de la tarjeta.
        </span>
      </span>
    </label>
  );
}
