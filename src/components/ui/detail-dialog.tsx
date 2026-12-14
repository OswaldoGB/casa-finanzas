"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export function DetailDialog({
  children,
  title = "Detalle del movimiento",
  wide = false,
}: {
  children: React.ReactNode;
  title?: string;
  wide?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
    >
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          heading.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          if (!open) {
            event.preventDefault();
            router.back();
          }
        }}
        className={`max-h-[calc(100svh-2rem)] min-w-0 overflow-y-auto overscroll-contain p-5 ${wide ? "sm:max-w-5xl" : "sm:max-w-2xl"}`}
      >
        <DialogTitle ref={heading} tabIndex={-1} className={wide ? "sr-only" : "pr-9 outline-none"}>{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
