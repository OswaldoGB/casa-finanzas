import { ExportButtons } from "@/features/exports/components/export-buttons";
import Link from "next/link";
import { CalendarDays, FolderKanban, MapPin, Plane } from "lucide-react";
import { FilterPanel } from "@/components/ui/filter-panel";
import { TripDialog } from "@/features/trips/components/trip-dialog";
import { getProjects } from "@/features/projects/queries";
import { ProjectForm } from "@/features/projects/components/project-form";
import { projectStatus } from "@/features/projects/schemas";
import { formatUSD } from "@/lib/format";

export const metadata = { title: "Proyectos y viajes" };

const tabs = [
  { value: "", label: "Todos" },
  { value: "proyectos", label: "Proyectos" },
  { value: "viajes", label: "Viajes" },
];

function listHref(tab: string, status: string) {
  const params = new URLSearchParams();
  if (tab) params.set("tab", tab);
  if (status) params.set("status", status);
  return params.size ? `/projects?${params}` : "/projects";
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; status?: string }>;
}) {
  const [{ projects, canEdit }, params] = await Promise.all([
    getProjects(),
    searchParams,
  ]);
  const tab = tabs.find(({ value }) => value === params.tab)?.value ?? "";
  const status = params.status === "archived" || params.status === "all"
    ? params.status
    : "";
  const visible = projects.filter(
    (project) =>
      (!tab || project.isTrip === (tab === "viajes")) &&
      (status === "all" || (project.status === "archived") === (status === "archived")),
  );
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Proyectos y viajes</h1>
          <p className="text-muted-foreground text-sm">
            Planifica tus proyectos y viajes, y consulta sus presupuestos y gastos.
          </p>
        </div>
        {canEdit && <TripDialog listenToNew />}
      </header>
      <nav aria-label="Tipo de plan" className="flex flex-wrap gap-2">
        {tabs.map(({ value, label }) => (
          <Link
            key={value}
            href={listHref(value, status)}
            aria-current={tab === value ? "page" : undefined}
            className={`rounded-lg border px-3 py-2 text-sm ${tab === value ? "bg-primary/10 text-primary" : "hover:bg-accent"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <FilterPanel>
          <div className="flex flex-wrap gap-2">
            {[["", "Sin archivar"], ["archived", "Archivados"], ["all", "Todos los estados"]].map(([value, label]) => (
              <Link
                key={value}
                href={listHref(tab, value)}
                aria-current={status === value ? "page" : undefined}
                className={`rounded-lg border px-3 py-2 text-sm ${status === value ? "bg-primary/10 text-primary" : "hover:bg-accent"}`}
              >
                {label}
              </Link>
            ))}
          </div>
        </FilterPanel>
        <ExportButtons target={tab === "viajes" ? "trips" : "projects"} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <section className="stagger grid gap-4 sm:grid-cols-2">
          {visible.length === 0 && (
            <p className="text-muted-foreground rounded-2xl border p-6 text-sm sm:col-span-2">
              No hay planes para estos filtros.
            </p>
          )}
          {visible.map((project) => (
            <Link
              href={`/${project.isTrip ? "trips" : "projects"}/${project.id}`}
              key={project.id}
              className="bg-card hover:border-primary space-y-3 rounded-2xl border p-5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-primary inline-flex items-center gap-1.5">
                  {project.isTrip ? <Plane className="size-3.5" /> : <FolderKanban className="size-3.5" />}
                  {project.isTrip ? "Viaje" : "Proyecto"}
                </span>
                <span className="text-muted-foreground">
                  {projectStatus[project.status]}
                </span>
              </div>
              <h2 className="font-semibold wrap-break-word">{project.name}</h2>
              {project.trip && (
                <div className="text-muted-foreground space-y-1 text-xs">
                  {project.trip.destination && (
                    <p className="flex items-center gap-1.5">
                      <MapPin className="size-3.5 shrink-0" />
                      {project.trip.destination}
                    </p>
                  )}
                  {project.start_date && project.end_date && (
                    <p className="flex items-center gap-1.5">
                      <CalendarDays className="size-3.5 shrink-0" />
                      {project.start_date} – {project.end_date}
                    </p>
                  )}
                </div>
              )}
              {project.description && (
                <p className="text-muted-foreground line-clamp-2 text-sm">
                  {project.description}
                </p>
              )}
              <p className="text-xl font-semibold">
                {formatUSD(project.spent)}{" "}
                <span className="text-muted-foreground text-xs font-normal">
                  de {formatUSD(project.budget)}
                </span>
              </p>
              <progress
                className="accent-primary h-2 w-full"
                max={project.budget || 1}
                value={Math.min(project.spent, project.budget || 1)}
                aria-label={`Gasto de ${project.name}`}
              />
              <p
                className={
                  project.spent > project.budget
                    ? "text-destructive text-sm"
                    : "text-muted-foreground text-sm"
                }
              >
                {project.spent > project.budget
                  ? `Excedido ${formatUSD(project.spent - project.budget)}`
                  : `Disponible ${formatUSD(project.budget - project.spent)}`}
              </p>
            </Link>
          ))}
        </section>
        {canEdit && (
          <aside id="new-project" className="bg-card rounded-2xl border p-5">
            <h2 className="mb-4 font-semibold">Nuevo proyecto</h2>
            <ProjectForm />
          </aside>
        )}
      </div>
    </div>
  );
}
