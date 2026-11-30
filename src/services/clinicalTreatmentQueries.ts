import type { ActiveCycle, ActivePTS, CycleSession, TreatmentContext } from "@/lib/clinicalTreatmentTypes";

const normalizeContextText = (value?: string | null) =>
  (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

const isDateInsideCycle = (cycle: any, date?: string | null) => {
  if (!date) return true;
  if (cycle?.start_date && date < cycle.start_date) return false;
  const end = cycle?.end_date_predicted || cycle?.end_date || cycle?.data_fim;
  if (end && date > end) return false;
  return true;
};

const isSpecialtyCompatible = (left?: string | null, right?: string | null) => {
  const a = normalizeContextText(left);
  const b = normalizeContextText(right);
  if (!a || !b) return true;
  return a === b || a.includes(b) || b.includes(a);
};

const isPtsSpecialtyCompatible = (pts: any, specialty?: string | null) => {
  const normalizedSpecialty = normalizeContextText(specialty);
  const involved = Array.isArray(pts?.especialidades_envolvidas) ? pts.especialidades_envolvidas : [];
  if (!normalizedSpecialty || involved.length === 0) return true;
  return involved.some((item: string) => isSpecialtyCompatible(item, specialty));
};

export async function loadClinicalCycle(client: any, context: TreatmentContext): Promise<ActiveCycle | null> {
  const { patientId } = context;
  const professionalId = context.professionalId || "";
  const specialty = context.specialty || "";
  let cycle: ActiveCycle | null = null;
  if (context.explicitCycleId) {
    const { data, error } = await (client as any).from('treatment_cycles').select('*')
      .eq('id', context.explicitCycleId)
      .eq('patient_id', patientId)
      .maybeSingle();
    if (error) throw error;
    cycle = data as ActiveCycle | null;
  } else if (patientId && professionalId) {
    const { data, error } = await (client as any).from('treatment_cycles').select('*')
      .eq('patient_id', patientId)
      .eq('professional_id', professionalId)
      .in('status', ['em_andamento', 'ativo'])
      .order('created_at', { ascending: false });
    if (error) throw error;
    const list = (data || []) as ActiveCycle[];
    // Professional + active status já é autoritativo. Especialidade/data são apenas desempate
    // quando houver mais de um ciclo ativo do mesmo profissional para o mesmo paciente.
    if (list.length === 1) {
      cycle = list[0];
    } else if (list.length > 1) {
      cycle = list.find((candidate) =>
        isSpecialtyCompatible(candidate.specialty || candidate.treatment_type, specialty) &&
        isDateInsideCycle(candidate, context.date)
      ) || list.find((candidate) =>
        isSpecialtyCompatible(candidate.specialty || candidate.treatment_type, specialty)
      ) || list[0];
    }
  }
  return cycle;
}

export async function loadClinicalPts(client: any, context: TreatmentContext, cycle: ActiveCycle | null): Promise<ActivePTS | null> {
  const { patientId } = context;
  const professionalId = context.professionalId || "";
  const specialty = context.specialty || "";
  let pts: ActivePTS | null = null;
  if (context.explicitPtsId || context.explicitPtsMetaId || cycle?.pts_id) {
    let ptsId = context.explicitPtsId || cycle?.pts_id || null;
    if (!ptsId && context.explicitPtsMetaId) {
      const { data: meta, error: metaError } = await (client as any).from('pts_metas').select('pts_id').eq('id', context.explicitPtsMetaId).maybeSingle();
      if (metaError) throw metaError;
      ptsId = meta?.pts_id || null;
    }
    if (ptsId) {
      const { data, error } = await client.from('pts').select('*')
        .eq('id', ptsId)
        .eq('patient_id', patientId)
        .maybeSingle();
      if (error) throw error;
      pts = data as ActivePTS | null;
    }
  } else if (patientId && professionalId) {
    const { data, error } = await client.from('pts').select('*')
      .eq('patient_id', patientId)
      .eq('professional_id', professionalId)
      .eq('status', 'ativo')
      .order('created_at', { ascending: false });
    if (error) throw error;
    const list = (data || []) as ActivePTS[];
    // Mesmo princípio: profissional + status ativo é autoritativo.
    if (list.length === 1) {
      pts = list[0];
    } else if (list.length > 1) {
      pts = list.find((candidate) => isPtsSpecialtyCompatible(candidate, specialty)) || list[0];
    }
  }
  return pts;
}

export async function loadClinicalSessions(client: any, cycle: ActiveCycle | null): Promise<CycleSession[]> {
  if (!cycle) return [];
  const { data, error } = await client.from('treatment_sessions').select('*')
    .eq('cycle_id', cycle.id).order('session_number', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function loadClinicalPtsDetails(client: any, pts: ActivePTS | null) {
  if (!pts) return { sigtap: [], cids: [] };
  const [sigtap, cids] = await Promise.all([
    client.from('pts_sigtap').select('procedimento_codigo, procedimento_nome, especialidade').eq('pts_id', pts.id),
    client.from('pts_cid').select('cid_codigo, cid_descricao').eq('pts_id', pts.id),
  ]);
  if (sigtap.error) throw sigtap.error;
  if (cids.error) throw cids.error;
  return { sigtap: sigtap.data || [], cids: cids.data || [] };
}

// Only fields used by the selection rules belong in the query identity. SOAP,
// record type and a newly assigned record ID must not cause another read.
export function clinicalTreatmentContextKey(context: TreatmentContext) {
  return JSON.stringify([context.patientId, context.professionalId || '', context.specialty || '',
    context.date || '', context.explicitCycleId || '', context.explicitPtsId || '', context.explicitPtsMetaId || '']);
}
