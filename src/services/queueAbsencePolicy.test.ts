import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkQueueAbsenceBlock } from "./queueAbsencePolicy";

const fixture = vi.hoisted(() => ({
  patient: { id: "p1", is_tfd: false, possui_ordem_judicial: false, custom_data: {}, status_falta: "REGULAR" },
  status: { status_falta: "REGULAR" } as { status_falta: string } | null,
  patientError: null as unknown, statusError: null as unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => ({
    select: () => {
      const builder = {
        eq: () => builder,
        maybeSingle: async () => table === "pacientes"
          ? { data: fixture.patient, error: fixture.patientError }
          : { data: fixture.status, error: fixture.statusError },
      };
      return builder;
    },
  }) },
}));

beforeEach(() => {
  fixture.patient = { id: "p1", is_tfd: false, possui_ordem_judicial: false, custom_data: {}, status_falta: "REGULAR" };
  fixture.status = { status_falta: "REGULAR" }; fixture.patientError = null; fixture.statusError = null;
});
describe("bloqueio por faltas na fila", () => {
  it("bloqueia tanto o status geral quanto o do profissional", async () => {
    fixture.patient.status_falta = "BLOQUEADO";
    expect(await checkQueueAbsenceBlock("p1", "prof")).toBe(true);
    fixture.patient.status_falta = "REGULAR"; fixture.status = { status_falta: "BLOQUEADO" };
    expect(await checkQueueAbsenceBlock("p1", "prof")).toBe(true);
  });
  it.each(["is_tfd", "possui_ordem_judicial"] as const)("respeita a isenção %s", async (field) => {
    fixture.patient[field] = true; fixture.patient.status_falta = "BLOQUEADO"; fixture.status = { status_falta: "BLOQUEADO" };
    expect(await checkQueueAbsenceBlock("p1", "prof")).toBe(false);
  });
  it("não autoriza em falha de consulta", async () => {
    fixture.statusError = { message: "database error" };
    await expect(checkQueueAbsenceBlock("p1", "prof")).rejects.toThrow("Não foi possível verificar");
  });
});
