/** Presentation only: never resolves diagnoses or changes production quantities. */
export interface BpaConferenceRow {
  paciente_nome?: string; paciente_cns?: string; paciente_cpf?: string;
  data_nascimento?: string; sexo?: string; tipo_logradouro?: string;
  logradouro?: string; numero?: string; bairro?: string;
  data_atendimento?: string; codigo_sigtap?: string; cid_usado?: string;
  txt_exportado?: boolean; pendencias?: string[];
  cids_adicionais?: string[]; _ctx?: { paciente_id?: string; pront_id?: string; [key: string]: unknown };
}
const escape = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]!);

/** Independent presentation model. It never feeds TXT serialization or Excel. */
export function buildBpaConferenceAudit(input: {
  candidates: readonly BpaConferenceRow[];
  sources: readonly Record<string, any>[];
  pending: readonly Record<string, any>[];
  rejected?: readonly BpaConferenceRow[];
  txtAvailable: boolean;
}) {
  const sources = new Map(input.sources.filter(row => row.id).map(row => [String(row.id), row]));
  const pending = new Map<string, string[]>();
  for (const row of input.pending) {
    if (!row.id || (sources.size && !sources.has(String(row.id)))) continue;
    const reasons = pending.get(String(row.id)) || [];
    for (const reason of [...(Array.isArray(row.pendencias) ? row.pendencias : []), row.motivo, row.pendencia]) {
      if (reason && reason !== 'Sem pendência' && !reasons.includes(String(reason))) reasons.push(String(reason));
    }
    pending.set(String(row.id), reasons);
  }
  const rows: BpaConferenceRow[] = [];
  const represented = new Set<string>();
  const rowKeys = new Set<string>();
  const key = (row: BpaConferenceRow) => JSON.stringify([row._ctx?.pront_id || row._ctx?.paciente_id || row.paciente_nome,row.data_atendimento,String(row.codigo_sigtap || "").replace(/\D/g,""),row.cid_usado || ""]);
  const append = (row: BpaConferenceRow) => {
    const id = String(row._ctx?.pront_id || '');
    if (id && sources.size && !sources.has(id)) return;
    if (id) represented.add(id);
    const exported = input.txtAvailable && row.txt_exportado === true;
    const reasons = [...new Set([...(row.pendencias || []), ...(pending.get(id) || []),
      ...(!exported && !input.txtAvailable ? ['Arquivo TXT não gerado; consulte o resumo da exportação.'] : [])])];
    rows.push({...row,txt_exportado:exported,pendencias:reasons});
    rowKeys.add(key(row));
  };
  input.candidates.forEach(append);
  for (const row of input.rejected || []) {
    if (!rowKeys.has(key(row))) append({...row,txt_exportado:false});
  }
  const date = (value: unknown) => String(value || '').slice(0,10).replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1');
  for (const [id, row] of sources) {
    if (represented.has(id)) continue;
    append({paciente_nome:String(row.paciente_nome || '').toUpperCase(),paciente_cns:row.cns_paciente || '',
      paciente_cpf:row.paciente_cpf || '',data_nascimento:date(row.paciente_nascimento),sexo:row.sexo || '',
      data_atendimento:date(row.data_atendimento),codigo_sigtap:String(row.codigo_sigtap || row.procedimento || ''),
      txt_exportado:false,pendencias:pending.get(id)?.length ? pending.get(id) : ['Registro sem linha aprovada para o TXT; revisar produção.'],
      _ctx:{pront_id:id,paciente_id:String(row.paciente_id || '')}});
  }
  // Counts of attendances and procedure lines are distinct when production is multiple.
  const totalAtendimentos = sources.size || new Set(rows.map((row,i) => row._ctx?.pront_id || `row:${i}`)).size;
  const aptosNoTxt = rows.filter(row => row.txt_exportado).length;
  return {rows,totalAtendimentos,aptosNoTxt,comPendencias:rows.length-aptosNoTxt,totalRegistros:rows.length};
}

export interface BpaConferenceGroupOptions {
  /** Number of records preceding this section; the first row is startIndex + 1. */
  startIndex?: number;
  variant?: 'default' | 'rejected';
  cidColumnHeader?: string;
}

export function buildBpaConferenceGroups(rows: readonly BpaConferenceRow[], options: BpaConferenceGroupOptions = {}): string {
  const rejected = options.variant === 'rejected';
  const startIndex = Number.isSafeInteger(options.startIndex) && options.startIndex! >= 0 ? options.startIndex! : 0;
  const cidHeader = options.cidColumnHeader ?? (rejected ? 'CID no Prontuário' : 'CID no TXT');
  const groups = new Map<string, { row: BpaConferenceRow; entries: { row: BpaConferenceRow; index: number }[] }>();
  rows.forEach((row, index) => {
    const identity = row._ctx?.paciente_id || row.paciente_cpf || row.paciente_cns || `registro:${index}`;
    // Never hide changes in registration/address between records.
    const key = JSON.stringify([identity, row.paciente_nome, row.paciente_cns, row.paciente_cpf, row.data_nascimento,
      row.sexo, row.tipo_logradouro, row.logradouro, row.numero, row.bairro]);
    if (!groups.has(key)) groups.set(key, { row, entries: [] });
    groups.get(key)!.entries.push({ row, index });
  });
  let recordNumber = startIndex;
  return [...groups.values()].map(({ row, entries }) => `<table class="bpa-group-table${rejected ? ' bpa-rejected' : ''}">
    <colgroup><col style="width:5%"><col style="width:12%"><col style="width:17%"><col style="width:13%"><col style="width:43%"><col style="width:10%"></colgroup>
    <thead><tr><th colspan="6" class="bpa-patient">
      <div><strong>${escape(row.paciente_nome)}</strong> · Nasc.: <span class="bpa-nowrap">${escape(row.data_nascimento)}</span> · Sexo: ${escape(row.sexo)}</div>
      <div>CNS: <span class="bpa-nowrap">${escape(row.paciente_cns)}</span> · CPF: <span class="bpa-nowrap">${escape(row.paciente_cpf)}</span></div>
      <div>Endereço: ${escape([row.tipo_logradouro, row.logradouro].filter(Boolean).join(' '))}, <span class="bpa-nowrap">${escape(row.numero || '—')}</span> · Bairro: ${escape(row.bairro)}</div>
    </th></tr><tr><th>Nº</th><th>Atendimento</th><th>SIGTAP</th><th>${escape(cidHeader)}</th><th>Adicionais deste registro*</th><th>Conferido</th></tr></thead>
    <tbody>${entries.map(({ row: r }) => {
      const number = ++recordNumber;
      const observation = (r.txt_exportado === undefined || (r.txt_exportado === true && !r.pendencias?.length)) ? '' : `<div class="bpa-observation${r.pendencias?.length || !r.txt_exportado ? ' bpa-pending' : ''}">${r.txt_exportado ? 'No TXT' : 'Fora do TXT'}${r.pendencias?.length ? ' · [PENDÊNCIA: ' + escape(r.pendencias.join(' | ')) + ']' : ''}</div>`;
      return `<tr data-bpa-record="${number}"><td class="bpa-nowrap">${number}</td><td class="bpa-nowrap">${escape(r.data_atendimento)}</td><td class="bpa-nowrap bpa-code">${escape(r.codigo_sigtap || '—')}</td><td class="bpa-nowrap bpa-cid">${escape(r.cid_usado && r.cid_usado !== '—' ? r.cid_usado : 'Sem CID')}</td><td class="bpa-additional">${escape(r.cids_adicionais?.join(', ') || '—')}${observation}</td><td aria-label="Marcação de conferência"></td></tr>`;
    }).join('')}</tbody></table>`).join('');
}

export const BPA_CONFERENCE_CSS = `
  .bpa-group-table { width:100%; border-collapse:collapse; table-layout:fixed; margin:8px 0; font-family:Arial,sans-serif; }
  .bpa-group-table thead { display:table-header-group; }
  .bpa-group-table tr { break-inside:avoid; page-break-inside:avoid; }
  .bpa-group-table th, .bpa-group-table td { border:1px solid #bccbd5; padding:4px 5px; font-size:9.5pt; line-height:1.25; vertical-align:middle; text-align:center; color:#18394c; }
  .bpa-group-table thead th { background:#18394c; color:#fff; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
  .bpa-group-table .bpa-patient { background:#eaf0f4; color:#18394c; text-align:left; padding:6px 8px; font-size:9pt; }
  .bpa-group-table .bpa-patient div { line-height:1.3; }
  .bpa-group-table .bpa-patient strong { font-size:10pt; }
  .bpa-group-table .bpa-additional { text-align:left; overflow-wrap:break-word; }
  .bpa-group-table .bpa-cid, .bpa-group-table .bpa-code { font-weight:700; }
  .bpa-group-table .bpa-nowrap { white-space:nowrap; overflow-wrap:normal; word-break:normal; hyphens:none; }
  .bpa-group-table tbody tr:nth-child(even) { background:#f5f7f9; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
  .bpa-group-table.bpa-rejected th, .bpa-group-table.bpa-rejected td { border-color:#e2b4b4; color:#7f1d1d; }
  .bpa-group-table.bpa-rejected thead th { background:#7f1d1d; color:#fff; }
  .bpa-group-table.bpa-rejected .bpa-patient { background:#fef2f2; color:#7f1d1d; border-color:#fecaca; }
  .bpa-group-table.bpa-rejected tbody tr:nth-child(even) { background:#fff5f5; }
  .bpa-group-table.bpa-rejected .bpa-cid, .bpa-group-table.bpa-rejected .bpa-code { color:#991b1b; }
  .bpa-rejected-section { margin-top:14px; }
  .bpa-rejected-header { border-top:2px solid #7f1d1d; padding-top:7px; break-after:avoid; page-break-after:avoid; color:#7f1d1d; font-family:Arial,sans-serif; }
  .bpa-rejected-header h3 { margin:0 0 4px; font-size:11pt; }
  .bpa-rejected-header p { margin:0 0 6px; font-size:8.5pt; line-height:1.3; }
  .bpa-observation { font-size:8pt; margin-top:3px; }
  .bpa-pending { color:#854d0e; border-left:2px solid #d6a64d; padding-left:4px; }
  .bpa-print-legend { font:8.5pt/1.3 Arial,sans-serif; color:#334155; margin:6px 0; }
`;
