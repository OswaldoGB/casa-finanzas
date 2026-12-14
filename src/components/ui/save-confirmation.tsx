"use client";

import { useEffect } from "react";
import { toast } from "sonner";

export function SaveConfirmation({ value }: { value?: string }) {
  useEffect(() => {
    if (!value) return;
    const prefix = "save-confirmation=";
    const cookie = document.cookie.split("; ").find((item) => item.startsWith(prefix));
    if (!cookie) return;
    try {
      if (decodeURIComponent(cookie.slice(prefix.length)) !== value) return;
      const { id, message } = JSON.parse(value);
      if (typeof id !== "string" || typeof message !== "string") return;
      document.cookie = `${prefix}; Max-Age=0; Path=/; SameSite=Lax`;
      toast.success(message, { id });
    } catch {
      // Una confirmación inválida no corresponde a una escritura.
    }
  }, [value]);
  return null;
}
