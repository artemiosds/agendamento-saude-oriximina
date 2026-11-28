export interface ExameAgendado { codigo: string; nome: string }

export function examesAgendados(metadata: unknown, codigo?: string, nome?: string): ExameAgendado[] {
  const lista = (metadata as { procedimentos_agendados?: unknown } | null)?.procedimentos_agendados;
  const validos = Array.isArray(lista) ? lista.filter((p): p is ExameAgendado =>
    p && typeof p.codigo === 'string' && /^\d{10}$/.test(p.codigo) && typeof p.nome === 'string') : [];
  if (Array.isArray(lista)) return [...new Map(validos.map(p => [p.codigo, p])).values()];
  return codigo && /^\d{10}$/.test(codigo) ? [{ codigo, nome: nome || codigo }] : [];
}

export function termoSigtap(termo: string) {
  return termo.trim().replace(/^(raio[ -]?x|rx)\b/i,'radiografia').replace(/^ecocardiograma/i,'ecocardiografia')
    .replace(/^ultrassom/i,'ultrassonografia').replace(/^([\d. -]+)$/, s=>s.replace(/\D/g,''));
}

export function usarProcedimentoLegado(metadata: unknown): boolean {
  return !(metadata && typeof metadata === 'object' && 'procedimentos_agendados' in metadata);
}

export function appointmentProcedureEditable(tipo:unknown,status:unknown,metadata:unknown){
 const m=metadata&&typeof metadata==="object"?metadata as Record<string,unknown>:{};
 const type=String(tipo||"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 return !!type&&type!=="sessao de tratamento"&&m.sala_tipo!=="aparelho_diagnostico"&&!m.treatment_cycle_id&&!m.cycle_id&&!m.treatment_session_id&&!m.session_id&&!m.bpa_manual
  &&["agendado","confirmado","confirmada","pendente","confirmado_chegada","chegada_confirmada","aguardando_triagem","triagem_concluida","aguardando_enfermagem"].includes(String(status||"").toLowerCase());
}
export function normalizePlannedProcedures(items:readonly ExameAgendado[]){
 const result=new Map<string,ExameAgendado>();
 for(const item of items){if(!item||!/^\d{10}$/.test(item.codigo)||typeof item.nome!=="string"||!item.nome.trim())throw Error("Procedimento SIGTAP inválido.");if(!result.has(item.codigo))result.set(item.codigo,{codigo:item.codigo,nome:item.nome.trim()});}
 if(result.size>50)throw Error("Limite de 50 procedimentos por agendamento.");
 return [...result.values()];
}
export function plannedProcedurePatch(metadata:unknown,items:readonly ExameAgendado[]){
 if(metadata!=null&&(typeof metadata!=="object"||Array.isArray(metadata)))throw Error("Metadados do agendamento inválidos. Confira o registro antes de editar.");
 const lista=normalizePlannedProcedures(items);
 return {custom_data:{...(metadata as Record<string,unknown>|null||{}),procedimentos_agendados:lista},procedimento_sigtap:lista[0]?.codigo||"",nome_procedimento:lista[0]?.nome||""};
}
export function samePlannedProcedures(a:readonly ExameAgendado[],b:readonly ExameAgendado[]){
 return a.length===b.length&&a.every((x,i)=>x.codigo===b[i].codigo&&x.nome===b[i].nome);
}
