import { Suspense } from "react";
import { after } from "next/server";
import { cookies } from "next/headers";
import { SaveConfirmation } from "@/components/ui/save-confirmation";
import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { BottomNav } from "@/components/app-shell/bottom-nav";
import { GlobalSearch } from "@/components/app-shell/global-search";
import { AccentSync } from "@/components/accent-sync";
import { PageTransition } from "@/components/app-shell/page-transition";
import { PrivacyToggle } from "@/components/privacy-toggle";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ToolsRail } from "@/components/app-shell/tools-rail";
import { visibleManuals } from "@/features/help/registry";
import { getAccess } from "@/features/permissions/queries";
import { processRecurringForHousehold } from "@/features/recurring/process-due";
import { canAccess } from "@/features/permissions/modules";
import { getNotificationUnreadCount } from "@/features/notifications/queries";

export default async function AppLayout({
  children,
  detail,
}: {
  children: React.ReactNode;
  detail: React.ReactNode;
}) {
  const [{ profile, permissions, accent }, cookieStore] = await Promise.all([getAccess(), cookies()]);
  const hasNotifications =
    canAccess(profile.role, permissions, "reminders", "view") ||
    canAccess(profile.role, permissions, "accounts", "view") ||
    canAccess(profile.role, permissions, "loans", "view") ||
    canAccess(profile.role, permissions, "transactions", "view");
  // Respaldo del cron diario: corre después de enviar la respuesta para no
  // bloquear el render. Lo generado aparece en la siguiente navegación.
  after(async () => {
    try {
      await processRecurringForHousehold(profile.household_id);
    } catch (error) {
      console.error(
        "No se pudieron procesar los movimientos recurrentes.",
        error,
      );
    }
  });

  return (
    <SidebarProvider>
      <SaveConfirmation value={cookieStore.get("save-confirmation")?.value} />
      <AccentSync accent={accent} />
      <a
        href="#main-content"
        className="bg-background text-foreground fixed top-2 left-2 z-50 -translate-y-24 rounded-lg border px-4 py-2 focus:translate-y-0"
      >
        Saltar al contenido
      </a>
      <AppSidebar
        user={{ fullName: profile.full_name, role: profile.role, permissions }}
      />
      <SidebarInset className="min-w-0 overflow-x-clip">
        <header className="flex h-14 items-center gap-2 px-4">
          <GlobalSearch role={profile.role} permissions={permissions} />
          <PrivacyToggle />
        </header>
        <div
          id="main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 overflow-x-clip px-4 pt-4 pb-28 md:px-8 md:pb-10"
        >
          <PageTransition>{children}</PageTransition>
        </div>
      </SidebarInset>
      <Suspense>
        <AppToolsRail
          userId={profile.id}
          hasNotifications={hasNotifications}
          manuals={visibleManuals(profile.role, permissions)}
        />
      </Suspense>
      <Suspense fallback={null}>{detail}</Suspense>
      <Suspense>
        <BottomNav role={profile.role} permissions={permissions} />
      </Suspense>
    </SidebarProvider>
  );
}

async function AppToolsRail(
  props: Omit<React.ComponentProps<typeof ToolsRail>, "unread">,
) {
  const unread = props.hasNotifications
    ? await getNotificationUnreadCount().catch((error) => {
        console.error("No se pudieron contar los avisos.", error);
        return 0;
      })
    : 0;
  return <ToolsRail {...props} unread={unread} />;
}
