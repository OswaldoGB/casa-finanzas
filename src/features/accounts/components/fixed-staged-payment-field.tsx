export function FixedStagedPaymentField({ fixed = true }: { fixed?: boolean }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name="fixed" value="1" defaultChecked={fixed} className="mt-1" />
      <input type="hidden" name="fixed" value="0" />
      <span>
        <span className="block font-medium">Descontar del patrimonio en la fecha prevista</span>
        <span className="text-muted-foreground text-xs">
          Ajusta el patrimonio de Inicio. Los saldos de las cuentas y de la tarjeta se actualizan al registrar el pago real.
        </span>
      </span>
    </label>
  );
}
