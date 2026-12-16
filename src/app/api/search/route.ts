import { getAccess } from "@/features/permissions/queries";
import {
  allowedSearchTargets,
  normalizeSearch,
  type SearchResult,
} from "@/features/search/search";

export async function GET(request: Request) {
  const { supabase, profile, permissions } = await getAccess();
  const query = normalizeSearch(
    new URL(request.url).searchParams.get("q") ?? "",
  );
  const headers = { "Cache-Control": "private, no-store" };
  if (query.length < 2) return Response.json({ results: [] }, { headers });

  try {
    const groups = await Promise.all(
      allowedSearchTargets(profile.role, permissions).map(async (target) => {
        if (target.module === "transactions") {
          const { data, error } = await supabase.from("transactions")
            .select(`
              id,description,type,
              method:payment_methods!transactions_payment_method_id_household_id_fkey(name,type),
              source:accounts!transactions_account_id_household_id_fkey(type),
              destination:accounts!transactions_destination_account_id_household_id_fkey(type),
              goal:savings_goals!transactions_savings_goal_id_household_id_fkey(type)
            `)
            .eq("household_id", profile.household_id)
            .ilike("description", `%${query}%`)
            .order("created_at", { ascending: false })
            .limit(6);
          if (error) throw error;
          return data.map((row): SearchResult => ({
            id: `transactions:${row.id}`,
            href: `/transactions/${row.id}`,
            label: target.label,
            title: row.description,
            movement: {
              type: row.type,
              method: row.method,
              accountType: row.source?.type ?? row.destination?.type ?? null,
              isProvision: row.type === "goal_contribution" && row.goal?.type === "provision",
            },
          }));
        }
        let lookup = supabase
          .from(target.table)
          .select("*")
          .eq("household_id", profile.household_id)
          .order("created_at", { ascending: false })
          .limit(6);
        if (target.module === "reminders") {
          const term = JSON.stringify(`%${query}%`);
          lookup = lookup.or(`title.ilike.${term},reference.ilike.${term}`);
        } else lookup = lookup.ilike(target.column, `%${query}%`);
        const { data, error } = await lookup;
        if (error) throw error;
        return (data ?? []).map((row): SearchResult => {
          const title =
            "title" in row
              ? row.title
              : "name" in row
                ? row.name
                : row.debtor;
          let href = `${target.path}/${row.id}`;
          if (target.module === "loans" || target.module === "savings")
            href = `${target.path}#${row.id}`;
          if (target.module === "shopping")
            href = `${target.path}?status=${"status" in row ? row.status : "pending"}#${row.id}`;
          return {
            id: `${target.table}:${row.id}`,
            title,
            label: target.label,
            href,
          };
        });
      }),
    );
    return Response.json({ results: groups.flat() }, { headers });
  } catch {
    return Response.json(
      { error: "No se pudo realizar la búsqueda. Intenta de nuevo." },
      { status: 500, headers },
    );
  }
}
