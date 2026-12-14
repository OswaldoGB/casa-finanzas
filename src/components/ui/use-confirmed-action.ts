"use client";

import { useActionState } from "react";
import { toast } from "sonner";
import type { FormState } from "@/features/auth/schemas";

export function useConfirmedAction(
  action: (previous: FormState, form: FormData) => Promise<FormState>,
  initialState: undefined,
) {
  return useActionState(async (previous: FormState, form: FormData) => {
    const result = await action(previous, form);
    if (result?.ok) toast.success(result.ok);
    return result;
  }, initialState);
}
