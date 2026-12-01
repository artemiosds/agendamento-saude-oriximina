import { classifyTreatmentCapacitySpecialty } from "@/lib/treatmentCapacityAnalytics";

/**
 * Compatibilidade entre uma entrada da Lista de Espera e a profissão de quem
 * oferece a vaga. Não altera a ordem de prioridade nem a Triagem: apenas evita
 * convocar um paciente para uma categoria profissional diferente da destinada.
 * - Entrada já vinculada a um profissional: segue a regra anterior.
 * - Sem especialidade de destino ou sem profissão conhecida: mantém o comportamento anterior.
 */
export function filaEntryMatchesProfession(
  entry: { profissionalId?: string | null; especialidadeDestino?: string | null; customData?: Record<string, unknown> | null },
  profissionalId: string,
  profissao?: string | null,
  cbo?: string | null,
): boolean {
  if (entry.profissionalId && entry.profissionalId !== profissionalId) return false;
  const destino = classifyTreatmentCapacitySpecialty(entry.especialidadeDestino || "");
  const prof = classifyTreatmentCapacitySpecialty(profissao || "");
  // Entradas reencaminhadas após abandono nunca devem cair no fallback
  // permissivo usado pelas filas antigas sem profissão identificada.
  if (entry.customData?.origem_fluxo === "abandono_ciclo") {
    if (!entry.especialidadeDestino?.trim() || !profissao?.trim()) return false;
    const anchorCbo = String(entry.customData.cbo_destino || "").replace(/\D/g, "");
    if (anchorCbo && anchorCbo !== String(cbo || "").replace(/\D/g, "")) return false;
    const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
    // O agrupamento genérico de Medicina não distingue as especialidades
    // médicas; para estas, não presumir que urologia e cardiologia coincidam.
    if (destino === "Medicina" && prof === "Medicina") {
      return !!anchorCbo || normalize(entry.especialidadeDestino) === normalize(profissao);
    }
    return normalize(destino || entry.especialidadeDestino) === normalize(prof || profissao);
  }
  if (entry.profissionalId) return true;
  if (!destino || !prof) return true;
  return destino === prof;
}
