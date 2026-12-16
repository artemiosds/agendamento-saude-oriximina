import { useQuery } from "@tanstack/react-query";
import { classifyTreatmentCapacitySpecialty } from "@/lib/treatmentCapacityAnalytics";
import { ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface Notice { profession: string; discharge_date: string; release_date: string; source_unit_id: string; scope: string }
const brDate = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR");

export function PatientProfessionCarenessNotice({ patientId, unitId, specialty, compact = false }: { patientId: string; unitId?: string; specialty?: string; compact?: boolean }) {
  const { data = [], isError } = useQuery({
    queryKey: ['patient-profession-careness-notice', patientId],
    enabled: !!patientId,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("list_patient_profession_careness", { p_patient_id: patientId });
      if (error) throw error;
      return (data || []) as Notice[];
    },
  });
  const specialtyKey = specialty ? classifyTreatmentCapacitySpecialty(specialty) || specialty : '';
  const items = data.filter(item => (!unitId || item.scope === 'global' || item.source_unit_id === unitId)
    && (!specialtyKey || (classifyTreatmentCapacitySpecialty(item.profession) || item.profession) === specialtyKey));
  if (isError) return <p role="status" className="text-xs text-muted-foreground">Carência não consultada. A verificação continua obrigatória ao agendar.</p>;
  if (compact && items.length) return <div role="status" className="text-xs text-warning mt-1">
    {items.map(item => <p key={`${item.profession}-${item.discharge_date}`}>Em carência para {item.profession} · liberado a partir de {brDate(item.release_date)}</p>)}
  </div>;
  if (!items.length) return null;
  return <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm space-y-1" role="status">
    <p className="font-semibold text-warning flex items-center gap-2"><ShieldAlert className="w-4 h-4" /> Carência pós‑alta ativa</p>
    {items.map(item => <p key={`${item.profession}-${item.discharge_date}`} className="text-foreground">
      {item.profession}: alta em {brDate(item.discharge_date)}; agendamentos liberados a partir de {brDate(item.release_date)}{item.scope === "global" ? " em todas as unidades" : " nesta unidade"}.
    </p>)}
  </div>;
}
