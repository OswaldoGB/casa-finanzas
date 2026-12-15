"use client";

import { useCallback, useState, type ComponentProps } from "react";
import { Plus } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GoalForm } from "./savings-forms";

export function NewProvisionDialog(props: Pick<ComponentProps<typeof GoalForm>, "accounts" | "today" | "scheduleData">) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger id="new-provision" className="bg-primary text-primary-foreground inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium">
        <Plus className="size-4" aria-hidden /> Nueva provisión
      </DialogTrigger>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-lg">
        <DialogTitle>Nueva provisión</DialogTitle>
        <GoalForm {...props} fixedType="provision" onSaved={close} />
      </DialogContent>
    </Dialog>
  );
}
