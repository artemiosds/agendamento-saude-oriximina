import { beforeEach, describe, expect, it, vi } from "vitest";
import { requeueAbandonedCycle } from "./treatmentAbandonmentQueue";

const fixture = vi.hoisted(() => ({
  patient: { id: "p1", nome: "Paciente", data_nascimento: "", is_gestante: false, is_pne: false, is_autista: false },
  professional: { id: "pr1", profissao: "Fisioterapeuta", custom_data: { cbo_codigo: "223605" } },
  existing: null as any, error: null as any, insert: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: (table: string) => ({
    select: (columns: string) => {
      const builder = {
        eq: () => builder, order: () => builder,
        limit: async () => ({ data: [{ posicao: 9 }], error: null }),
        maybeSingle: async () => ({
          data: table === "pacientes" ? fixture.patient : table === "funcionarios" ? fixture.professional : fixture.existing,
          error: null,
        }),
      };
      return builder;
    },
    insert: async (row: unknown) => { fixture.insert(row); return { error: fixture.error }; },
  }),
} }));
const cycle = { id: "cycle", patient_id: "p1", professional_id: "pr1", unit_id: "u1", treatment_type: "Fisioterapia" };
beforeEach(() => { fixture.existing = null; fixture.error = null; fixture.insert.mockClear(); });
describe("reencaminhamento do ciclo por abandono", () => {
  it("registra profissão, CBO, unidade e fim da fila sem vincular a outro profissional", async () => {
    await requeueAbandonedCycle(cycle);
    expect(fixture.insert).toHaveBeenCalledWith(expect.objectContaining({
      id: "abandono_cycle", paciente_id: "p1", unidade_id: "u1", profissional_id: "",
      especialidade_destino: "Fisioterapia", status: "aguardando", posicao: 10,
      custom_data: expect.objectContaining({ origem_fluxo: "abandono_ciclo", cbo_destino: "223605" }),
    }));
  });
  it("aceita repetição de uma gravação já confirmada para o mesmo ciclo", async () => {
    fixture.existing = { id: "abandono_cycle", paciente_id: "p1", unidade_id: "u1", custom_data: { ciclo_id: "cycle" } };
    await requeueAbandonedCycle(cycle);
    expect(fixture.insert).not.toHaveBeenCalled();
  });
  it("informa que a alta já ocorreu se a inserção falhar", async () => {
    fixture.error = { message: "denied" };
    await expect(requeueAbandonedCycle(cycle)).rejects.toThrow("A alta foi registrada");
  });
});
