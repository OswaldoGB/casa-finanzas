"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ArrowLeftRight,
  LayoutDashboard,
  HandCoins,
  LockKeyhole,
  Menu,
  Plus,
  Search,
  SlidersHorizontal,
  Calculator,
  type LucideIcon,
} from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { canAccess, type PermissionMap } from "@/features/permissions/modules";
import { getMobileCreateAction, getMobileDetailActions } from "./mobile-create";

function Tab({
  href,
  label,
  icon: Icon,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
}) {
  const active = usePathname().startsWith(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "nav-current flex min-w-0 flex-col items-center gap-0.5 px-1 py-2 text-[11px]",
        active ? "text-primary" : "text-muted-foreground",
      )}
    >
      <Icon className="size-5" aria-hidden />
      <span className="max-w-full truncate">{label}</span>
    </Link>
  );
}

export function BottomNav({
  role,
  permissions,
}: {
  role: "admin" | "member";
  permissions: PermissionMap;
}) {
  const { setOpenMobile } = useSidebar();
  const pathname = usePathname();
  const hasDashboard = canAccess(role, permissions, "dashboard", "view");
  const hasTransactions = canAccess(role, permissions, "transactions", "view");
  const hasLoans = canAccess(role, permissions, "loans", "view");
  const tab = useSearchParams().get("tab");
  const [detail, setDetail] = useState<{ pathname: string; target?: string }>();
  useEffect(() => {
    const candidates = getMobileDetailActions(pathname);
    const main = document.getElementById("main-content");
    if (!candidates.length || !main) return;
    const sync = () => {
      const target = candidates.find(
        (candidate) =>
          candidate.target && main.querySelector(`#${candidate.target}`),
      )?.target;
      setDetail((old) =>
        old?.pathname === pathname && old.target === target
          ? old
          : { pathname, target },
      );
    };
    const observer = new MutationObserver(sync);
    observer.observe(main, { childList: true, subtree: true });
    const frame = requestAnimationFrame(sync);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [pathname]);
  const create =
    getMobileCreateAction(pathname, tab) ??
    (detail?.pathname === pathname && detail.target
      ? getMobileDetailActions(pathname).find(
          (candidate) => candidate.target === detail.target,
        )
      : undefined);
  const action =
    create &&
    canAccess(
      role,
      permissions,
      create.module,
      create.utility ? "view" : "edit",
    ) &&
    (create.module !== "loans" ||
      tab === "debo" ||
      canAccess(role, permissions, "transactions", "edit"))
      ? create
      : null;
  const ActionIcon =
    action?.utility === "filters"
      ? SlidersHorizontal
      : action?.utility === "scenario"
        ? Calculator
        : action
          ? Plus
          : Search;
  const actionClass =
    "bg-primary text-primary-foreground shadow-primary/25 hover:shadow-primary/35 focus-visible:ring-ring -mt-5 grid size-14 place-items-center rounded-full shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-offset-2 motion-safe:transition-[scale,box-shadow] motion-safe:duration-150 motion-safe:ease-out motion-safe:active:scale-95";
  return (
    <nav
      aria-label="Navegación principal"
      className="bg-background/85 fixed inset-x-0 bottom-0 z-40 grid min-w-0 grid-cols-5 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden"
    >
      {hasDashboard ? (
        <Tab href="/dashboard" label="Inicio" icon={LayoutDashboard} />
      ) : (
        <Tab href="/access-pending" label="Esperando" icon={LockKeyhole} />
      )}
      {hasTransactions ? (
        <Tab href="/transactions" label="Movimientos" icon={ArrowLeftRight} />
      ) : (
        <span />
      )}
      <div className="grid min-w-0 place-items-center">
        {pathname === "/dashboard" ? (
          <Dialog>
            <DialogTrigger
              aria-label="Acciones rápidas"
              className={actionClass}
            >
              <Plus className="size-6" aria-hidden />
            </DialogTrigger>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>Acciones rápidas</DialogTitle>
              <div className="grid gap-2">
                {[
                  [
                    "/transactions",
                    canAccess(role, permissions, "transactions", "edit"),
                  ],
                  [
                    "/loans",
                    canAccess(role, permissions, "loans", "edit") &&
                      canAccess(role, permissions, "transactions", "edit"),
                  ],
                  [
                    "/reminders",
                    canAccess(role, permissions, "reminders", "edit"),
                  ],
                  [
                    "/lists",
                    canAccess(role, permissions, "shopping_lists", "edit"),
                  ],
                ].map(([path, allowed]) => {
                  const option = allowed && getMobileCreateAction(String(path));
                  return (
                    option && (
                      <DialogClose key={option.href} asChild>
                        <Link
                          href={option.href}
                          className="hover:bg-accent rounded-lg border px-3 py-2"
                        >
                          {option.label}
                        </Link>
                      </DialogClose>
                    )
                  );
                })}
                <DialogClose
                  className="hover:bg-accent rounded-lg border px-3 py-2 text-left"
                  onClick={() =>
                    requestAnimationFrame(() =>
                      document.getElementById("global-search-trigger")?.click(),
                    )
                  }
                >
                  Buscar
                </DialogClose>
              </div>
            </DialogContent>
          </Dialog>
        ) : action ? (
          <Link
            href={action.href}
            aria-label={action.label}
            title={action.label}
            className={actionClass}
            onClick={(event) => {
              if (
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              const target =
                action.target && document.getElementById(action.target);
              if (!target && action.href.startsWith("#")) {
                event.preventDefault();
                document.getElementById("global-search-trigger")?.click();
                return;
              }
              if (!target) return;
              event.preventDefault();
              if (target instanceof HTMLButtonElement) {
                target.click();
              } else {
                if (target instanceof HTMLDetailsElement)
                  target.setAttribute("open", "");
                target.scrollIntoView({ behavior: "smooth", block: "start" });
                (
                  target.querySelector<HTMLElement>(
                    "input:not([type=hidden]), select",
                  ) ??
                  target.querySelector<HTMLElement>("summary") ??
                  target
                ).focus({ preventScroll: true });
              }
            }}
          >
            <ActionIcon className="size-6" aria-hidden />
          </Link>
        ) : (
          <button
            type="button"
            aria-label="Buscar"
            className={actionClass}
            onClick={() =>
              document.getElementById("global-search-trigger")?.click()
            }
          >
            <ActionIcon className="size-6" aria-hidden />
          </button>
        )}
      </div>
      {hasLoans ? (
        <Tab href="/loans" label="Préstamos" icon={HandCoins} />
      ) : (
        <span />
      )}
      <button
        type="button"
        onClick={() => setOpenMobile(true)}
        className="text-muted-foreground flex min-w-0 flex-col items-center gap-0.5 px-1 py-2 text-[11px]"
      >
        <Menu className="size-5" aria-hidden />
        <span className="max-w-full truncate">Más</span>
      </button>
    </nav>
  );
}
