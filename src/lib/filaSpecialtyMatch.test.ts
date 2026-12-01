import { describe, it, expect } from "vitest";
import { filaEntryMatchesProfession } from "./filaSpecialtyMatch";

describe("fila por especialidade", () => {
  it("vaga de Fono não chama paciente destinado à Fisioterapia", () => {
    expect(filaEntryMatchesProfession({ especialidadeDestino: "Fisioterapia" }, "p1", "Fonoaudióloga")).toBe(false);
  });
  it("vaga de Fono chama paciente destinado à Fonoaudiologia", () => {
    expect(filaEntryMatchesProfession({ especialidadeDestino: "fonoaudiologia" }, "p1", "Fonoaudiólogo")).toBe(true);
  });
  it("entrada sem especialidade de destino mantém regra anterior", () => {
    expect(filaEntryMatchesProfession({ especialidadeDestino: "" }, "p1", "Fisioterapeuta")).toBe(true);
  });
  it("entrada vinculada a outro profissional não é chamada", () => {
    expect(filaEntryMatchesProfession({ profissionalId: "p2", especialidadeDestino: "Fisioterapia" }, "p1", "Fisioterapeuta")).toBe(false);
  });
  it("reencaminhamento por abandono exige especialidade e profissão compatíveis", () => {
    const entry = { especialidadeDestino: "Fisioterapia", customData: { origem_fluxo: "abandono_ciclo" } };
    expect(filaEntryMatchesProfession(entry, "p1", "Fisioterapeuta")).toBe(true);
    expect(filaEntryMatchesProfession(entry, "p1", "Fonoaudiólogo")).toBe(false);
    expect(filaEntryMatchesProfession(entry, "p1", "")).toBe(false);
    expect(filaEntryMatchesProfession({ ...entry, especialidadeDestino: "" }, "p1", "Fisioterapeuta")).toBe(false);
  });
  it("compara profissões não classificadas sem liberar outras especialidades", () => {
    const entry = { especialidadeDestino: "Enfermeiro", customData: { origem_fluxo: "abandono_ciclo" } };
    expect(filaEntryMatchesProfession(entry, "p1", "ENFERMEIRO")).toBe(true);
    expect(filaEntryMatchesProfession(entry, "p1", "Psicólogo")).toBe(false);
  });
  it("não confunde especialidades médicas agrupadas como Medicina", () => {
    const entry = { especialidadeDestino: "Médico urologista", customData: { origem_fluxo: "abandono_ciclo" } };
    expect(filaEntryMatchesProfession(entry, "p1", "Médico cardiologista")).toBe(false);
    expect(filaEntryMatchesProfession(entry, "p1", "Médico urologista")).toBe(true);
  });
  it("exige o CBO da origem quando ele está registrado", () => {
    const entry = { especialidadeDestino: "Fisioterapia", customData: { origem_fluxo: "abandono_ciclo", cbo_destino: "223605" } };
    expect(filaEntryMatchesProfession(entry, "p1", "Fisioterapeuta", "223605")).toBe(true);
    expect(filaEntryMatchesProfession(entry, "p1", "Fisioterapeuta", "223650")).toBe(false);
    expect(filaEntryMatchesProfession(entry, "p1", "Fisioterapeuta")).toBe(false);
  });
});
