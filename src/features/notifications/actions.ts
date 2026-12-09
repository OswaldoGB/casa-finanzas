"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/features/auth/schemas";
import { getNotifications, requireNotificationAccess } from "./queries";
export async function refreshMyNotices() {
  const { supabase, reminders, cards } = await requireNotificationAccess();
  const results = await Promise.all([
    reminders ? supabase.rpc("refresh_my_reminder_notifications", {}) : null,
    cards ? supabase.rpc("refresh_my_card_notifications", {}) : null,
  ]);
  if (results.some((result) => result?.error))
    return { error: "No se pudieron actualizar los avisos." };
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true };
}
export async function markNoticesRead(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase } = await requireNotificationAccess();
  const id = z
    .string()
    .uuid()
    .nullable()
    .safeParse(form.get("id") || null);
  if (!id.success) return { error: "Aviso inválido." };
  const { error } = await supabase.rpc("mark_notifications_read", {
    p_id: id.data,
  });
  if (error) return { error: "No se pudo actualizar el aviso." };
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: "Bandeja actualizada." };
}
export async function saveNotificationPreferences(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, reminders } = await requireNotificationAccess();
  const { error } = await supabase.rpc("set_reminder_preferences", {
    p_shared: !reminders || form.get("shared_enabled") === "on",
    p_push: form.get("push_enabled") === "on",
  });
  if (error) return { error: "No se guardaron las preferencias." };
  revalidatePath("/notifications");
  return { ok: "Preferencias guardadas." };
}

export async function saveCardNotificationPreferences(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const { supabase, cards } = await requireNotificationAccess();
  if (!cards) return { error: "Necesitas acceso a Billetera." };
  const { error } = await supabase.rpc("set_card_notification_preferences", {
    p_days: [7, 2, 0].filter((days) => form.get(`card_notice_${days}`) === "on"),
    p_on_cut: form.get("card_notice_on_cut") === "on",
  });
  if (error) return { error: "No se guardaron los avisos de tarjeta." };
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: "Avisos de tarjeta guardados." };
}

/** Avisos recientes para el panel de la botonera (se piden al abrirlo). */
export async function recentNotices() {
  const { notifications, records, unread } = await getNotifications(1);
  return { notifications: notifications.slice(0, 6), records, unread };
}
