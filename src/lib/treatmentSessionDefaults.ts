/** Sugestão visual de plano; não substitui a decisão clínica do profissional. */
export function getDefaultSessionsByProfession(professionOrSpecialty: string): number {
  const profession = String(professionOrSpecialty || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return profession.includes("fisio") ? 12 : 6;
}

export function suggestSessionsForProfessional(current: number | "", customized: boolean, profession: string): number | "" {
  return customized ? current : getDefaultSessionsByProfession(profession);
}
