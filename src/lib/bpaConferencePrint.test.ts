import { describe, expect, it } from 'vitest';
import { buildBpaConferenceGroups } from './bpaConferencePrint';
const row = { paciente_nome:'PACIENTE', paciente_cpf:'123', paciente_cns:'456', numero:'1139', data_atendimento:'01/09/2026', codigo_sigtap:'0302050027', cid_usado:'M545', cids_adicionais:['M508','M755'] };
describe('conferência compacta BPA', () => {
 it('agrupa identificação e mantém cada procedimento e seus CIDs na própria linha sem mutar dados', () => {
  const rows=[row,{...row,codigo_sigtap:'0302060014',cid_usado:'F82',cids_adicionais:['G809']}];
  const before=JSON.stringify(rows);const html=buildBpaConferenceGroups(rows);
  const doc=new DOMParser().parseFromString(html,'text/html');
  expect(doc.querySelectorAll('table')).toHaveLength(1);
  expect(doc.querySelectorAll('tbody tr')).toHaveLength(2);
  expect(doc.querySelector('tbody tr')?.textContent).toContain('M508, M755');
  expect(doc.querySelectorAll('tbody tr')[1].textContent).toContain('G809');
  expect(doc.querySelectorAll('tbody tr')[1].textContent).not.toContain('M508');
  expect(doc.querySelector('.bpa-patient')?.textContent).toContain('1139');
  expect(JSON.stringify(rows)).toBe(before);
 });
 it('não mistura pacientes homônimos ou endereços diferentes', () => {
  const html=buildBpaConferenceGroups([row,{...row,paciente_cpf:'789'},{...row,numero:'1264'}]);
  expect(new DOMParser().parseFromString(html,'text/html').querySelectorAll('table')).toHaveLength(3);
 });
 it('escapa conteúdo e distingue ausência de CID', () => {
  const html=buildBpaConferenceGroups([{...row,paciente_nome:'<script>erro</script>',cid_usado:'—',cids_adicionais:[]}]);
  const doc=new DOMParser().parseFromString(html,'text/html');
  expect(doc.querySelector('script')).toBeNull();
  expect(doc.querySelector('.bpa-cid')?.textContent).toBe('Sem CID');
  expect(doc.querySelector('.bpa-additional')?.textContent).toBe('—');
 });
 it('preserva os 338 registros mesmo agrupando as identificações', () => {
  const html=buildBpaConferenceGroups(Array.from({length:338},(_,i)=>({...row,paciente_cpf:String(i%56)})));
  const doc=new DOMParser().parseFromString(html,'text/html');
  expect(doc.querySelectorAll('tbody tr')).toHaveLength(338);
  expect(doc.querySelectorAll('.bpa-patient')).toHaveLength(56);
  expect(doc.querySelector('[data-bpa-record="338"]')).not.toBeNull();
 });
});

describe('conferência dos registros não exportados', () => {
 it('usa cartão completo, seis colunas, variante rejeitada e numeração contínua sem mutação', () => {
  const rows = [{...row, paciente_nome:'PACIENTE A', data_nascimento:'02/03/1980', sexo:'F', tipo_logradouro:'RUA', logradouro:'PRINCIPAL', bairro:'CENTRO', _ctx:{paciente_id:'pac-a'}}, {...row, codigo_sigtap:'0303190019', _ctx:{paciente_id:'pac-b'}}];
  const before = JSON.stringify(rows);
  const html = buildBpaConferenceGroups(rows, {variant:'rejected',startIndex:1069,cidColumnHeader:'CID no Prontuário'});
  const doc = new DOMParser().parseFromString(html,'text/html');
  expect(doc.querySelectorAll('table.bpa-group-table.bpa-rejected')).toHaveLength(2);
  expect(doc.querySelectorAll('thead tr:nth-child(2) th')).toHaveLength(12);
  expect(doc.querySelector('thead tr:nth-child(2) th:nth-child(4)')?.textContent).toBe('CID no Prontuário');
  expect(doc.querySelector('[data-bpa-record="1070"] td')?.textContent).toBe('1070');
  expect(doc.querySelector('[data-bpa-record="1071"] td')?.textContent).toBe('1071');
  const patient = doc.querySelector('.bpa-patient')?.textContent;
  for (const value of ['PACIENTE A','02/03/1980','Sexo: F','CNS: 456','CPF: 123','RUA PRINCIPAL','1139','CENTRO']) expect(patient).toContain(value);
  expect(doc.querySelector('.bpa-additional')?.textContent).toContain('M508, M755');
  expect(JSON.stringify(rows)).toBe(before);
 });
 it('mantém o padrão azul e o cabeçalho atual sem opções', () => {
  const doc = new DOMParser().parseFromString(buildBpaConferenceGroups([row]),'text/html');
  expect(doc.querySelector('.bpa-rejected')).toBeNull();
  expect(doc.querySelector('thead tr:nth-child(2) th:nth-child(4)')?.textContent).toBe('CID no TXT');
  expect(doc.querySelector('[data-bpa-record="1"]')).not.toBeNull();
 });
 it('escapa o cabeçalho customizado e todos os campos também na variante rejeitada', () => {
  const attack = '<img src=x onerror="alert(1)"><script>erro</script>';
  const doc = new DOMParser().parseFromString(buildBpaConferenceGroups([{...row,paciente_nome:attack,logradouro:attack,cid_usado:attack,cids_adicionais:[attack]}], {variant:'rejected',cidColumnHeader:attack}),'text/html');
  expect(doc.querySelector('img,script')).toBeNull();
  expect(doc.querySelector('.bpa-cid')?.textContent).toBe(attack);
  expect(doc.querySelector('thead tr:nth-child(2) th:nth-child(4)')?.textContent).toBe(attack);
 });
 it('não mistura homônimos com identificadores diferentes e não cria registros para lista vazia', () => {
  const doc = new DOMParser().parseFromString(buildBpaConferenceGroups([{...row,_ctx:{paciente_id:'a'}},{...row,_ctx:{paciente_id:'b'}}],{variant:'rejected'}),'text/html');
  expect(doc.querySelectorAll('table')).toHaveLength(2);
  expect(buildBpaConferenceGroups([],{variant:'rejected',startIndex:20})).toBe('');
 });
 it('reinicia em um quando o deslocamento é inválido', () => {
  for (const startIndex of [-1,NaN,Infinity,0.5]) {
   expect(buildBpaConferenceGroups([row],{variant:'rejected',startIndex})).toContain('data-bpa-record="1"');
  }
 });
});

import {buildBpaConferenceAudit} from './bpaConferencePrint';
describe('conferência completa independente do TXT',()=>{
 const sources=(n:number)=>Array.from({length:n},(_,i)=>({id:`pront-${i}`,paciente_id:`p-${i}`,paciente_nome:`PACIENTE ${i}`,data_atendimento:'2026-11-23'}));
 const candidates=(n:number)=>sources(n).map(source=>({...row,paciente_nome:source.paciente_nome,txt_exportado:true,_ctx:{pront_id:source.id,paciente_id:source.paciente_id}}));
 it.each([50,1008])('imprime todos os %s atendimentos, incluindo três pendentes, com sequência ininterrupta',n=>{
  const input={candidates:candidates(n-3),sources:sources(n),pending:sources(n).slice(-3).map(source=>({...source,pendencias:['Paciente sem CNS']})),txtAvailable:true};
  const snapshot=JSON.stringify(input);const audit=buildBpaConferenceAudit(input);
  expect(audit).toMatchObject({totalAtendimentos:n,totalRegistros:n,aptosNoTxt:n-3,comPendencias:3});
  const doc=new DOMParser().parseFromString(buildBpaConferenceGroups(audit.rows),'text/html');
  expect([...doc.querySelectorAll('[data-bpa-record]')].map(el=>Number(el.getAttribute('data-bpa-record')))).toEqual(Array.from({length:n},(_,i)=>i+1));
  expect(doc.querySelectorAll('.bpa-pending, .bpa-observation')).toHaveLength(0);
  expect(doc.body.textContent).not.toContain('[PENDÊNCIA:');
  expect(JSON.stringify(input)).toBe(snapshot);
 });
 it('mantém linhas válidas compactas e diferencia advertência de exclusão em 54 registros',()=>{
  const accepted=candidates(53);
  const source=sources(54);
  const audit=buildBpaConferenceAudit({candidates:accepted,sources:source,pending:[{...source[0],pendencias:['Advertência cadastral']},{...source[53],pendencias:['SIGTAP ausente']}],txtAvailable:true});
  expect(audit).toMatchObject({totalAtendimentos:54,totalRegistros:54,aptosNoTxt:53,comPendencias:1});
  const doc=new DOMParser().parseFromString(buildBpaConferenceGroups(audit.rows),'text/html');
  expect(doc.querySelectorAll('tbody tr')).toHaveLength(54);
  expect(doc.querySelectorAll('.bpa-observation, .bpa-pending')).toHaveLength(0);
  for (const tr of doc.querySelectorAll('tbody tr')) {
   expect(tr.textContent).not.toContain('No TXT');
   expect(tr.textContent).not.toContain('Fora do TXT');
   expect(tr.textContent).not.toContain('[PENDÊNCIA:');
  }
 });
 it('permite imprimir quando todos estão pendentes e o TXT foi bloqueado',()=>{
  const audit=buildBpaConferenceAudit({candidates:[],sources:sources(3),pending:sources(3).map(source=>({...source,pendencias:['CBO não informado']})),txtAvailable:false});
  expect(audit).toMatchObject({totalRegistros:3,aptosNoTxt:0,comPendencias:3});
  expect(audit.rows[0].pendencias).toContain('CBO não informado');
 });
 it('não soma novamente um registro no TXT com advertência cadastral nem oculta outro procedimento rejeitado',()=>{
  const accepted=candidates(1);const source=sources(1);
  const rejected={...accepted[0],codigo_sigtap:'0302060014',txt_exportado:false,cid_usado:'F82',pendencias:['CID incompatível']};
  const audit=buildBpaConferenceAudit({candidates:accepted,sources:source,pending:[{...source[0],pendencias:['CNS ausente; CPF válido cadastrado']}],rejected:[rejected,rejected],txtAvailable:true});
  expect(audit).toMatchObject({totalAtendimentos:1,totalRegistros:2,aptosNoTxt:1,comPendencias:1});
  expect(audit.rows[0].txt_exportado).toBe(true);
  expect(audit.rows[1].codigo_sigtap).toBe('0302060014');
 });
 it('a marcação de pendência não injeta HTML e registros fora da seleção não entram',()=>{
  const audit=buildBpaConferenceAudit({candidates:candidates(1),sources:sources(1),pending:[{id:'pront-0',pendencias:['<script>ataque</script>']}],rejected:[{...row,_ctx:{pront_id:'fora-do-filtro'}}],txtAvailable:true});
  expect(audit.rows).toHaveLength(1);
  const doc=new DOMParser().parseFromString(buildBpaConferenceGroups(audit.rows),'text/html');expect(doc.querySelector('script')).toBeNull();
  expect(doc.body.textContent).not.toContain('<script>ataque</script>');
  expect(audit.rows[0].pendencias).toContain('<script>ataque</script>');
 });
 it('numera pela ordem impressa mesmo quando a identificação agrupa entradas intercaladas',()=>{
  const rows=[{...row,paciente_cpf:'1'},{...row,paciente_cpf:'2'},{...row,paciente_cpf:'1'}];
  const doc=new DOMParser().parseFromString(buildBpaConferenceGroups(rows),'text/html');
  expect([...doc.querySelectorAll('[data-bpa-record]')].map(el=>el.getAttribute('data-bpa-record'))).toEqual(['1','2','3']);
 });
});
