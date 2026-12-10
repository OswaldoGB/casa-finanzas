import type { ModuleName } from "@/features/permissions/modules";

export type MobileCreateAction = {
  href: string;
  label: string;
  module: ModuleName;
  target?: string;
  utility?: "filters" | "scenario";
};

const actions: [string, MobileCreateAction][] = [
  [
    "/reminders",
    {
      href: "/reminders?new=1",
      label: "Nuevo recordatorio",
      module: "reminders",
    },
  ],
  [
    "/trips",
    { href: "/trips?new=1", label: "Nuevo viaje", module: "projects" },
  ],
  [
    "/accounts",
    { href: "/accounts/new", label: "Nueva cuenta", module: "accounts" },
  ],
  [
    "/transactions",
    {
      href: "/transactions?new=1",
      label: "Registrar movimiento",
      target: "new-transaction",
      module: "transactions",
    },
  ],
  [
    "/lists",
    { href: "/lists/new", label: "Nueva lista", module: "shopping_lists" },
  ],
  [
    "/loans",
    {
      href: "/loans#new-loan",
      label: "Nuevo préstamo",
      module: "loans",
      target: "new-loan",
    },
  ],
  [
    "/savings",
    { href: "/savings#new-savings", label: "Nueva meta", module: "savings" },
  ],
  [
    "/provisions",
    { href: "/provisions#new-provision", label: "Nueva provisión", module: "savings", target: "new-provision" },
  ],
  [
    "/inventory",
    {
      href: "/inventory#new-inventory",
      label: "Nuevo artículo",
      target: "new-inventory",
      module: "inventory",
    },
  ],
  [
    "/projects",
    {
      href: "/projects#new-project",
      label: "Nuevo proyecto",
      module: "projects",
    },
  ],
];

const fallback: MobileCreateAction = {
  href: "/transactions/new",
  label: "Registrar movimiento",
  module: "transactions",
};

export function getMobileCreateAction(
  pathname: string,
  tab?: string | null,
): MobileCreateAction | undefined {
  if (pathname === "/projects" && tab === "viajes")
    return {
      href: "/projects?tab=viajes&new=1",
      label: "Nuevo viaje",
      module: "projects",
      target: "new-trip",
    };
  if (pathname === "/loans" && tab === "debo")
    return {
      href: "/loans?tab=debo#new-loan",
      label: "Nueva deuda",
      module: "loans",
      target: "new-loan",
    };
  if (pathname === "/reports")
    return {
      href: "#report-filters",
      label: "Abrir filtros",
      module: "reports",
      target: "report-filters",
      utility: "filters",
    };
  if (pathname === "/projections")
    return {
      href: "#projection-scenario",
      label: "Probar escenario",
      module: "projections",
      target: "projection-scenario",
      utility: "scenario",
    };
  return (
    actions.find(
      ([path]) =>
        pathname === path ||
        ((path === "/reminders" || path === "/trips") &&
          pathname.startsWith(`${path}/`)),
    )?.[1] ?? (pathname === "/dashboard" ? fallback : undefined)
  );
}

export function getMobileDetailActions(pathname: string): MobileCreateAction[] {
  const [, section, id, extra] = pathname.split("/");
  if (!id || id === "new" || extra) return [];
  switch (section) {
    case "accounts":
      return [
        {
          href: "#mobile-card-payment",
          target: "mobile-card-payment",
          label: "Registrar pago",
          module: "accounts",
        },
      ];
    case "lists":
      return [
        {
          href: "#mobile-list-item",
          target: "mobile-list-item",
          label: "Agregar artículo",
          module: "shopping_lists",
        },
      ];
    case "inventory":
      return [
        {
          href: "#mobile-inventory-consumption",
          target: "mobile-inventory-consumption",
          label: "Registrar consumo",
          module: "inventory",
        },
        {
          href: "#mobile-inventory-choose-package",
          target: "mobile-inventory-choose-package",
          label: "Elegir envase",
          module: "inventory",
        },
        {
          href: "#mobile-inventory-packages",
          target: "mobile-inventory-packages",
          label: "Agregar envases",
          module: "inventory",
        },
      ];
    default:
      return [];
  }
}
