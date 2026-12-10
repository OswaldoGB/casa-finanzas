"use client";

import { useActionState } from "react";
import { toast } from "sonner";
import type { FormState } from "@/features/auth/schemas";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MoneyInput } from "@/components/ui/money-input";
import { confirmTransaction } from "../actions";

export function ConfirmScheduledMovement({
  id,
  date,
  amount,
  editable,
}: {
  id: string;
  date: string;
  amount: number;
  editable: boolean;
}) {
  const [state, action, pending] = useActionState(
    async (previous: FormState, form: FormData) => {
      const result = await confirmTransaction(previous, form);
      if (result?.ok) toast.success(result.ok);
      return result;
    },
    undefined,
  );

  return (
    <Dialog>
      <DialogTrigger className="text-primary text-xs font-medium underline">
        Confirmar
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Confirmar movimiento programado</DialogTitle>
        </DialogHeader>
        <form action={action} className="grid gap-3">
          <input type="hidden" name="id" value={id} />
          {editable && (
            <>
              <label className="grid gap-1">
                Fecha real
                <input
                  type="date"
                  name="date"
                  defaultValue={date}
                  required
                  className="bg-background rounded-lg border px-3 py-2"
                />
              </label>
              <label className="grid gap-1">
                Monto real (USD)
                <MoneyInput
                  name="amount"
                  defaultValue={amount}
                  min={0.01}
                  required
                />
              </label>
            </>
          )}
          {state?.error && (
            <p role="alert" className="text-destructive">
              {state.error}
            </p>
          )}
          <button
            disabled={pending}
            className="bg-primary text-primary-foreground rounded-lg px-3 py-2 font-medium"
          >
            {pending ? "Confirmando…" : "Confirmar movimiento"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
