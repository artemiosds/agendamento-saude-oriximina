import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerTreatmentDischarge } from "./treatmentDischargeService";
const fixture = vi.hoisted(() => ({ rpc: vi.fn(), assertCycle: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: fixture.rpc } }));
vi.mock("./treatmentCycleService", () => ({ assertStoredTreatmentCycle: fixture.assertCycle }));
beforeEach(() => {
  vi.clearAllMocks();
  fixture.rpc.mockResolvedValue({ data: { discharge_id: "d1", careness: { created: true } }, error: null });
});
describe("alta clínica existente", () => {
  it("valida o ciclo e mantém a chamada original para conclusão", async () => {
    const result = await registerTreatmentDischarge({ cycleId: "c1", type: "conclusao", reason: "  conclusão  ", finalNotes: "", scope: "ciclo" });
    expect(fixture.assertCycle).toHaveBeenCalledWith("c1");
    expect(fixture.rpc).toHaveBeenCalledWith("register_treatment_discharge", expect.objectContaining({ p_tipo_alta: "conclusao", p_reason: "conclusão" }));
    expect(result.careness?.created).toBe(true);
    expect(fixture.rpc).toHaveBeenCalledTimes(1);
  });
  it("mantém a alta por outro motivo na mesma rotina clínica", async () => {
    await registerTreatmentDischarge({ cycleId: "c1", type: "outro", reason: "faltas", finalNotes: "" });
    expect(fixture.assertCycle).not.toHaveBeenCalled();
    expect(fixture.rpc).toHaveBeenCalledWith("register_treatment_discharge", expect.objectContaining({ p_tipo_alta: "outro" }));
  });
});
