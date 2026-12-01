import { isPacienteBloqueadoParaProfissional } from "@/lib/faltasUtils";

export const ABSENCE_BLOCK_MESSAGE = "Paciente bloqueado por faltas injustificadas para esta especialidade. Necessária regularização pelo Master na página de Pacientes Faltosos antes de agendar.";
const CHECK_ERROR = "Não foi possível verificar o bloqueio por faltas. Tente novamente antes de agendar.";

/** Falha fechada: uma consulta incompleta nunca é interpretada como liberação. */
export async function checkQueueAbsenceBlock(patientId: string, professionalId: string): Promise<boolean> {
  if (!patientId || !professionalId) throw new Error(CHECK_ERROR);
  return isPacienteBloqueadoParaProfissional(patientId, professionalId);
}

export function requestAbsenceException(): string | null {
  if (!window.confirm(ABSENCE_BLOCK_MESSAGE + "\n\nAutorizar uma exceção Master?")) return null;
  const reason = window.prompt("Informe a justificativa para auditoria (mínimo de 5 caracteres):")?.trim() || "";
  if (reason.length < 5) throw new Error("A exceção Master exige justificativa de pelo menos 5 caracteres.");
  return reason;
}

export function queueOverrideReason(absence: string, careness: string): string {
  if (!absence) return careness;
  return [`Exceção por faltas: ${absence}`, careness && `Exceção por carência: ${careness}`].filter(Boolean).join(" | ");
}
