export interface CycleSession { id: string; cycle_id: string; patient_id: string; professional_id: string; session_number: number; total_sessions: number; scheduled_date: string | null; status: string; clinical_notes: string; procedure_done?: string; absence_type?: string | null; appointment_id: string | null; }
export interface ActiveCycle { id: string; patient_id: string; treatment_type: string; professional_id: string; start_date: string; end_date_predicted: string | null; frequency: string; status: string; total_sessions: number; sessions_done: number; created_at: string; unit_id: string; specialty?: string; pts_id?: string | null; }
export interface ActivePTS { id: string; patient_id: string; unit_id: string; diagnostico_funcional: string; objetivos_terapeuticos: string; metas_curto_prazo: string; metas_medio_prazo: string; metas_longo_prazo: string; especialidades_envolvidas: string[]; created_at: string; professional_id: string; status: string; updated_at?: string; }

export type TreatmentContext = {
  patientId: string;
  prontuarioId?: string | null;
  professionalId?: string | null;
  professionalName?: string | null;
  specialty?: string | null;
  date?: string | null;
  explicitCycleId?: string | null;
  explicitPtsId?: string | null;
  explicitPtsMetaId?: string | null;
};
export type TreatmentRefreshTarget = "all" | "cycle" | "pts";
