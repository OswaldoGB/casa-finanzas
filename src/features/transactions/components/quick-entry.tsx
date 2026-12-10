"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { TransactionForm } from "./transaction-form";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type Props = { options: Parameters<typeof TransactionForm>[0]["options"] };
export function QuickEntry({ options }: Props) {
  const [open, setOpen] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const saved = useCallback((message: string) => {
    toast.success(message);
    setOpen(false);
    router.refresh();
  }, [router]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
      <button
        type="button"
        aria-label="Registrar movimiento"
        className="bg-primary text-primary-foreground inline-flex size-12 items-center justify-center rounded-full shadow"
      >
        <Plus aria-hidden />
      </button>
      </DialogTrigger>
      <DialogContent
        ref={content}
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)] max-w-[calc(100%-1rem)] overflow-y-auto overscroll-contain p-5 sm:max-w-md"
        onOpenAutoFocus={(event) => {
          const target = content.current?.querySelector<HTMLInputElement>('input[name="amount"]');
          if (target) {
            event.preventDefault();
            target.focus({ preventScroll: true });
          }
        }}
      >
        <DialogTitle className="pr-8">Registro rápido</DialogTitle>
        <TransactionForm quick options={options} onSuccess={saved} />
      </DialogContent>
    </Dialog>
  );
}
