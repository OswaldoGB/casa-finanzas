import { describe, expect, it, vi } from "vitest";
import { saveGoal } from "./actions";

const { rpc, revalidatePath } = vi.hoisted(() => ({
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/save-confirmation", () => ({ confirmSaved: vi.fn() }));
vi.mock("@/features/permissions/modules", () => ({ canAccess: () => true }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/features/permissions/queries", () => ({
  requireModule: async () => ({
    supabase: { rpc },
    profile: { role: "admin" },
    permissions: {},
  }),
}));

function emergencyFund() {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    name: "Emergencias",
    type: "provision",
    account_id: "",
    target_date: "",
    cycle_start: "2026-12-15",
    cadence: "quincenal",
    color: "#16a34a",
    icon: "shield",
    income: "calendar",
    starts: "2026-12-15",
    calculation: "fixed",
    value: "10.50",
    frequency: "semi_monthly",
    priority: "100",
    mode: "auto",
    uncapped: "on",
  })) form.set(key, value);
  return form;
}

describe("saveGoal", () => {
  it("guarda desde el formulario una provisión sin tope ni fecha objetivo", async () => {
    rpc.mockResolvedValueOnce({ data: "fund-id", error: null });
    expect(await saveGoal(undefined, emergencyFund())).toEqual({ ok: "Provisión creada con su programación." });
    expect(rpc).toHaveBeenLastCalledWith("create_scheduled_provision", expect.objectContaining({
      p_fund: expect.objectContaining({ target_amount: 10.5, target_date: null, account_id: null }),
      p_value: 10.5,
      p_uncapped: true,
      p_frequency: "semi_monthly",
    }));
    expect(revalidatePath).toHaveBeenCalledWith("/provisions");
  });

  it("devuelve el error del guardado sin confirmar la creación", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "No se pudo programar el aporte." } });
    expect(await saveGoal(undefined, emergencyFund())).toEqual({ error: "No se pudo programar el aporte." });
  });
});
