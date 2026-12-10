import { expect, it } from "vitest";
import { getMobileCreateAction } from "./mobile-create";
it("opens a new reminder from its contextual plus", () => {
  expect(getMobileCreateAction("/reminders/example")).toEqual({
    href: "/reminders?new=1",
    label: "Nuevo recordatorio",
    module: "reminders",
  });
});
it("abre un viaje desde el botón contextual del módulo", () => {
  expect(getMobileCreateAction("/trips/example")).toEqual({
    href: "/trips?new=1",
    label: "Nuevo viaje",
    module: "projects",
  });
});

it("lleva a crear una cuenta desde la pantalla de cuentas", () => {
  expect(getMobileCreateAction("/accounts")).toMatchObject({
    href: "/accounts/new",
    label: "Nueva cuenta",
    module: "accounts",
  });
});

it("abre la creación de viajes desde su pestaña en el listado unificado", () => {
  expect(getMobileCreateAction("/projects", "viajes")).toMatchObject({
    href: "/projects?tab=viajes&new=1",
    target: "new-trip",
  });
  expect(getMobileCreateAction("/projects", "proyectos")?.label).toBe("Nuevo proyecto");
});

it("abre el formulario de préstamo de la pantalla actual", () => {
  expect(getMobileCreateAction("/loans")).toMatchObject({
    href: "/loans#new-loan",
    label: "Nuevo préstamo",
    module: "loans",
  });
});

it("conserva el movimiento como acción rápida fuera de un módulo de creación", () => {
  expect(getMobileCreateAction("/dashboard")).toMatchObject({
    href: "/transactions/new",
    label: "Registrar movimiento",
    module: "transactions",
  });
});

it("respeta la pestaña de deudas y apunta al formulario de la vista actual", () => {
  expect(getMobileCreateAction("/loans", "debo")).toMatchObject({
    href: "/loans?tab=debo#new-loan",
    label: "Nueva deuda",
    target: "new-loan",
  });
});

it("ofrece utilidades de lectura y deja los detalles sin acción propia a Buscar", () => {
  expect(getMobileCreateAction("/reports")?.utility).toBe("filters");
  expect(getMobileCreateAction("/projections")?.utility).toBe("scenario");
  expect(getMobileCreateAction("/accounts/example")).toBeUndefined();
  expect(getMobileCreateAction("/settings")).toBeUndefined();
});
