"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { FormState } from "@/features/auth/schemas";

// Los formularios dentro del modal avisan al guardar: se cierra y confirma con un toast.
const DoneContext = createContext<((message: string) => void) | null>(null);

/** En un formulario: si está dentro de NewLoanDialog, lo cierra al guardar con éxito. */
export function useCloseOnSuccess(state: FormState) {
  const done = useContext(DoneContext);
  useEffect(() => {
    if (state?.ok) done?.(state.ok);
  }, [state, done]);
}

export function NewLoanDialog({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const done = useCallback((message: string) => {
    setOpen(false);
    toast.success(message);
  }, []);
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === "#new-loan") {
        setOpen(true);
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><button id="new-loan" className="bg-primary text-primary-foreground rounded-lg px-4 py-2 text-sm font-medium">{title}</button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>Completa los datos para registrar el movimiento.</DialogDescription>
        <DoneContext.Provider value={done}>{children}</DoneContext.Provider>
      </DialogContent>
    </Dialog>
  );
}
