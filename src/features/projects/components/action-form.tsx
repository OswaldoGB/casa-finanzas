"use client";

import { useActionState, useId, type ReactNode } from "react";
import { toast } from "sonner";
import type { FormState } from "@/features/auth/schemas";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function ActionForm({
  action,
  children,
  label = "Guardar",
  className = "space-y-4",
  confirm,
  onSuccess,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  children: ReactNode;
  label?: string;
  className?: string;
  confirm?: string;
  onSuccess?: () => void;
}) {
  const [state, submit, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const result = await action(previous, form);
    if (result?.ok) {
      toast.success(result.ok);
      onSuccess?.();
    }
    return result;
  }, undefined);
  const formId = useId();
  return (
    <form id={formId} action={submit} className={className}>
      {children}
      {state?.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state?.fieldErrors && (
        <ul role="alert" className="text-destructive text-sm">
          {Object.entries(state.fieldErrors).flatMap(([key, errors]) =>
            (errors ?? []).map((message) => (
              <li key={`${key}-${message}`}>{message}</li>
            )),
          )}
        </ul>
      )}
      {confirm ? (
        <ConfirmDialog
          title="¿Confirmar esta acción?"
          description={confirm}
          confirmLabel={label}
          trigger={
            <button
              type="button"
              disabled={pending}
              className="bg-primary text-primary-foreground rounded-lg px-4 py-2.5 text-sm font-medium disabled:opacity-50"
            >
              {label}
            </button>
          }
          actionProps={{ type: "submit", form: formId, disabled: pending }}
        />
      ) : (
        <button
          disabled={pending}
          className="bg-primary text-primary-foreground rounded-lg px-4 py-2.5 text-sm font-medium disabled:opacity-50"
        >
          {pending ? "Guardando…" : label}
        </button>
      )}
    </form>
  );
}
