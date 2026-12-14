"use client";

import { useState } from "react";

export function AutomaticStagedPaymentField({
  accounts,
  destination,
}: {
  accounts: { id: string; name: string }[];
  destination?: string | null;
}) {
  const [automatic, setAutomatic] = useState(Boolean(destination));
  const matches = accounts.filter((account) => account.name.toLowerCase().includes("multimoney"));
  return (
    <div className="space-y-2">
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="automatic" value="1" checked={automatic} onChange={(event) => setAutomatic(event.target.checked)} className="mt-1" />
        <span>
          <span className="block font-medium">Registrar transferencia automáticamente</span>
          <span className="text-muted-foreground text-xs">La app actualizará los saldos en la fecha programada y te avisará que hagas la transferencia real.</span>
        </span>
      </label>
      {automatic && (
        <label className="grid gap-1 text-sm">
          Cuenta de destino
          <select name="automatic_to" defaultValue={destination ?? (matches.length === 1 ? matches[0].id : "")}
            className="border-input bg-background min-h-11 w-full rounded-lg border px-3" required>
            <option value="" disabled>Elige la cuenta de destino</option>
            {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
