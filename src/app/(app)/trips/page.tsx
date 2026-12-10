import { redirect } from "next/navigation";

export default async function TripsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; new?: string }>;
}) {
  const { status, new: create } = await searchParams;
  const params = new URLSearchParams({ tab: "viajes" });
  if (status === "archived" || status === "all") params.set("status", status);
  if (create === "1") params.set("new", create);
  redirect(`/projects?${params}`);
}
