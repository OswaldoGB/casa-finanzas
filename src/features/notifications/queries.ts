import "server-only";
import { redirect } from "next/navigation";
import { getAccess } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";

export async function requireNotificationAccess() {
  const access = await getAccess();
  const { profile, permissions } = access;
  const reminders = canAccess(profile.role, permissions, "reminders", "view");
  const cards = canAccess(profile.role, permissions, "accounts", "view");
  if (!reminders && !cards &&
      !canAccess(profile.role, permissions, "loans", "view") &&
      !canAccess(profile.role, permissions, "transactions", "view")) redirect("/access-pending");
  return { ...access, reminders, cards };
}

export async function getNotificationUnreadCount() {
  const { supabase, profile } = await requireNotificationAccess();
  const { count, error } = await supabase
    .from("user_notifications")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", profile.id)
    .is("read_at", null);
  if (error) throw new Error("No se pudo contar los avisos.");
  return count ?? 0;
}
export async function getNotifications(page = 1) {
  const { supabase, profile, reminders, cards } = await requireNotificationAccess();
  const [result, preferences, count] = await Promise.all([
    supabase
      .from("user_notifications")
      .select("*", { count: "exact" })
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .order("id")
      .range((page - 1) * 30, page * 30 - 1),
    supabase
      .from("reminder_preferences")
      .select("*")
      .eq("user_id", profile.id)
      .maybeSingle(),
    supabase
      .from("user_notifications")
      .select("id", { head: true, count: "exact" })
      .eq("user_id", profile.id)
      .is("read_at", null),
  ]);
  if (result.error || preferences.error || count.error)
    throw new Error("No se pudo cargar la bandeja.");
  const ids = [...new Set((result.data ?? []).flatMap((n) => n.reminder_id ? [n.reminder_id] : []))],
    records = ids.length
      ? await supabase
          .from("reminders")
          .select("id,title,effective_date,reference")
          .in("id", ids)
      : null;
  if (records?.error)
    throw new Error("No se pudieron cargar los recordatorios.");
  return {
    notifications: result.data ?? [],
    records: records?.data ?? [],
    preferences: preferences.data,
    count: result.count ?? 0,
    unread: count.count ?? 0,
    reminders,
    cards,
  };
}
