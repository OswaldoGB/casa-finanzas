import "server-only";
import { requireModule } from "@/features/permissions/queries";
import { canAccess } from "@/features/permissions/modules";
import { projectSnapshotSchema } from "./schemas";

export async function getProjects() {
  const { supabase, profile, permissions } = await requireModule("projects");
  const [result, trips] = await Promise.all([
    supabase.rpc("project_snapshot"),
    supabase
      .from("trip_details")
      .select("*")
      .eq("household_id", profile.household_id),
  ]);
  const parsed = projectSnapshotSchema.safeParse(result.data);
  if (result.error || trips.error || !parsed.success)
    throw new Error("No se pudieron cargar los proyectos.");
  const tripByProject = new Map(trips.data.map((trip) => [trip.project_id, trip]));
  return {
    projects: parsed.data.map((p) => ({
      ...p,
      isTrip: tripByProject.has(p.id),
      trip: tripByProject.get(p.id) ?? null,
    })),
    canEdit: canAccess(profile.role, permissions, "projects", "edit"),
  };
}
