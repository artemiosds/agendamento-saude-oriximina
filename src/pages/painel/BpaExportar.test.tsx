import React from 'react';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import { auditBpaTxtFinal, calcularCampoControleBpa, readRegistro03Field } from '@/lib/bpaTxtLayout';
const f=vi.hoisted(()=>({competencia:'202611',unknownAddress:0,missingAddress:0,procedure:'0301010072',missing:3,total:50,cbo:'225125',missingSex:0,agenda:false,blobs:[] as Blob[],print:vi.fn(),toast:{error:vi.fn(),info:vi.fn(),success:vi.fn(),warning:vi.fn()},queries:[] as string[]}));
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>({user:{id:'master',usuario:'admin.sms',role:'master',nome:'AUDITOR TESTE'}})}));
vi.mock('@/contexts/PermissionsContext',()=>({usePermissions:()=>({can:()=>true,loading:false})}));
vi.mock('@/components/bpa/BpaResolverSigtapModal',()=>({default:()=>null}));
vi.mock('@/services/bpaService',()=>({bpaService:{resolveBpaProcedimentosECids:async()=>[]}}));
vi.mock('@/lib/printLayout',()=>({loadDocumentConfig:async()=>({margens:{}}),buildDocumentShell:(_title:string,body:string)=>body,printViaIframe:(html:string)=>f.print(html)}));
vi.mock('sonner',()=>({toast:f.toast}));
vi.mock('@/lib/bpaSigtapCatalog',async original=>{
 const actual=await original<typeof import('@/lib/bpaSigtapCatalog')>();
 return {...actual,loadBpaSigtapCatalog:async(comp:string)=>actual.parseBpaSigtapCatalog(comp,{
  procedimentos:f.procedure.padEnd(261)+'I'+''.padEnd(68)+comp,registros:`${f.procedure}02${comp}`,ocupacoes:`${f.procedure}225125${comp}`,detalhes:'',cidDefinitions:'Z000'+'Exame medico geral'.padEnd(100),
 })};
});
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:async()=>({data:[{profissional_id:'prof1'}],error:null}),from:(table:string)=>{
 const filters=new Map<string,any>();let selected='*',range=[0,999];
 const q:any={select:(v:string)=>{selected=v;return q;},eq:(k:string,v:any)=>{filters.set(k,v);return q;},in:(k:string,v:any)=>{filters.set(k,v);return q;},gte:()=>q,lte:()=>q,not:()=>q,ilike:()=>q,order:()=>q,limit:()=>q,range:(a:number,b:number)=>{range=[a,b];return q;},
  maybeSingle:async()=>({data:table==='system_config'?{configuracoes:{}}:null,error:null}),
  then:(resolve:any,reject:any)=>{
   f.queries.push(table);
   let rows:any[]=[];
   if(table==='unidades')rows=[{id:'u1',nome:'UNIDADE TESTE',ativo:true,custom_data:{cnes:'1234567',cnpj:'12345678000199'}}];
   if(table==='funcionarios')rows=[{id:'prof1',nome:'PROFISSIONAL TESTE',profissao:'Médico',cbo:f.cbo,cns:'700000000000005'}];
   if(table==='pacientes')rows=Array.from({length:f.total+(f.agenda?1:0)},(_,i)=>({id:i===f.total?'p-extra':`p${i}`,nome:`PACIENTE TESTE ${i}`,cns:(i===f.total||i<f.total-f.missing)?'700000000000005':'',cpf:'',data_nascimento:'1990-01-01',sexo:(i===f.total||i<f.total-f.missingSex)?'F':'',municipio:'150530',nacionalidade:'010',endereco:i<f.missingAddress?'':i<f.unknownAddress?'Local sem tipo identificável':'Rua Teste',tipo_logradouro:i<f.missingAddress||i<f.unknownAddress?'':'Rua',logradouro:i<f.missingAddress?'':i<f.unknownAddress?'Local sem tipo identificável':'Teste',numero:'10',bairro:'CENTRO',cep:'68270000'}));
   if(table==='prontuarios')rows=Array.from({length:f.total},(_,i)=>({id:`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`,paciente_id:`p${i}`,paciente_nome:`PACIENTE TESTE ${i}`,profissional_id:'prof1',unidade_id:'u1',data_atendimento:`${f.competencia.slice(0,4)}-${f.competencia.slice(4,6)}-23`,status:'finalizado',hipotese:'Z000',custom_data:{procedimento_sigtap:f.procedure}}));
   if(table==='agendamentos'&&f.agenda)rows=[{id:'ag-extra',paciente_id:'p-extra',paciente_nome:'PACIENTE EXTRA',profissional_id:'prof1',profissional_nome:'PROFISSIONAL TESTE',unidade_id:'u1',data:'2026-11-23',hora:'08:00',status:'concluido',custom_data:{}}];
   if(table==='logradouros_dne')rows=[{codigo:'081',descricao:'Rua'}];
   for(const [key,value] of filters)if(Array.isArray(value))rows=rows.filter(row=>value.includes(row[key]));
   rows=rows.slice(range[0],range[1]+1);
   return Promise.resolve({data:rows,error:null}).then(resolve,reject);
  }};return q;
}}}));
import BpaExportar from './BpaExportar';
beforeEach(()=>{
 vi.clearAllMocks();f.competencia='202611';f.unknownAddress=0;f.missingAddress=0;f.procedure='0301010072';f.total=50;f.missing=3;f.cbo='225125';f.missingSex=0;f.agenda=false;f.blobs=[];f.queries=[];localStorage.clear();
 vi.stubGlobal('requestAnimationFrame',(callback:FrameRequestCallback)=>{callback(0);return 1;});
 Element.prototype.scrollIntoView=vi.fn();
 vi.stubGlobal('URL',class extends URL {static createObjectURL(blob:Blob|MediaSource){f.blobs.push(blob as Blob);return 'blob:bpa-test';}static revokeObjectURL() {}});
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
async function generate(flags:RegExp[]=[]){
 render(<BpaExportar/>);
 fireEvent.change(screen.getByLabelText(/Competência/),{target:{value:f.competencia}});
 for(const flag of flags)fireEvent.click(screen.getByLabelText(flag));
 const button=screen.getByRole('button',{name:'Gerar Arquivo BPA-I'});await waitFor(()=>expect(button).toBeEnabled());fireEvent.click(button);
 await waitFor(()=>expect(screen.getByRole('button',{name:'Gerar Arquivo BPA-I'})).toBeEnabled());
}
async function txt(){const reader=new FileReader();const data=await new Promise<ArrayBuffer>((resolve,reject)=>{reader.onload=()=>resolve(reader.result as ArrayBuffer);reader.onerror=reject;reader.readAsArrayBuffer(f.blobs[0]);});return new TextDecoder('iso-8859-1').decode(data);}
it('50 atendimentos: preserva os 47 registros válidos no TXT e imprime os 50 com três pendências',async()=>{
 await generate();
 expect(f.toast.error).not.toHaveBeenCalled();expect(f.blobs).toHaveLength(1);
 const content=await txt();const lines=content.split('\r\n').slice(0,-1);expect(lines[0]).toHaveLength(130);expect(lines.slice(1)).toHaveLength(47);expect(lines.slice(1).every(line=>line.length===351)).toBe(true);expect(content.startsWith('\uFEFF')).toBe(false);
 fireEvent.click(screen.getByRole('button',{name:'Imprimir Conferência'}));
 await waitFor(()=>expect(f.print).toHaveBeenCalledTimes(1));const doc=new DOMParser().parseFromString(f.print.mock.calls[0][0],'text/html');
 expect(doc.querySelectorAll('[data-bpa-record]')).toHaveLength(50);
 expect(doc.body.textContent).toContain('Atendimentos: 50');
 expect(doc.body.textContent).not.toContain('Aptos no Arquivo TXT');expect(doc.body.textContent).toContain('Fora do TXT: 3');
 expect(doc.querySelectorAll('.bpa-pending, .bpa-observation')).toHaveLength(0);expect(doc.querySelector('tbody')?.textContent).not.toContain('[PENDÊNCIA:');
});
it('habilita a conferência mesmo quando todos os registros estão pendentes e nenhum TXT é gerado',async()=>{
 f.total=3;f.missing=3;await generate();expect(f.blobs).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Imprimir Conferência (para revisar pendências)'}));
 await waitFor(()=>expect(f.print).toHaveBeenCalledTimes(1));
 const doc=new DOMParser().parseFromString(f.print.mock.calls[0][0],'text/html');expect(doc.querySelectorAll('[data-bpa-record]')).toHaveLength(3);
 expect(doc.body.textContent).not.toContain('Aptos no Arquivo TXT');
});

it('exporta por padrão 0301010048 com CBO 225120 na competência 202611 sem substituir os códigos',async()=>{
 f.total=3;f.missing=0;f.cbo='225120';f.procedure='0301010048';
 await generate();
 expect(f.blobs).toHaveLength(1);
 const lines=(await txt()).split('\r\n').slice(1,-1);
 expect(lines).toHaveLength(3);
 for(const line of lines){expect(readRegistro03Field(line,'procedimento')).toBe('0301010048');expect(readRegistro03Field(line,'cbo')).toBe('225120');}
 const checkbox=screen.getByLabelText(/Exportar com CBO incompatível/);
 expect(checkbox).toBeInTheDocument();expect(checkbox).toBeChecked();
 fireEvent.click(checkbox);expect(checkbox).not.toBeChecked();
 // The advanced-filter button only clears date/shift/blocks; the global reset
 // restores the export defaults, including the existing CBO exception.
 fireEvent.click(screen.getByRole('button',{name:'Limpar Filtros'}));
 expect(screen.getByLabelText(/Exportar com CBO incompatível/)).toBeChecked();
});
it.each([false,true])('CBO incompatível desmarcado impede exportação mesmo com pendências gerais: %s',async allowPending=>{
 f.total=3;f.missing=0;f.cbo='225120';f.procedure='0301010048';f.competencia='202610';
 await generate([/Exportar com CBO incompatível/,...(allowPending?[/Exportar mesmo com pendências críticas/]:[])]);
 expect(screen.getByLabelText(/Exportar com CBO incompatível/)).not.toBeChecked();
 expect(f.blobs).toHaveLength(0);
 expect(screen.getByText('CBO incompatível:').parentElement).toHaveTextContent('CBO incompatível: 3');
 fireEvent.click(screen.getByRole('button',{name:'Imprimir Conferência (para revisar pendências)'}));
 await waitFor(()=>expect(f.print).toHaveBeenCalled());
 const doc=new DOMParser().parseFromString(f.print.mock.calls[0][0],'text/html');
 expect(doc.querySelectorAll('[data-bpa-record]')).toHaveLength(3);
});
it('CBO compatível continua exportável com a exceção desmarcada',async()=>{
 f.total=3;f.missing=0;
 await generate([/Exportar com CBO incompatível/]);
 expect(f.blobs).toHaveLength(1);expect((await txt()).split('\r\n').slice(1,-1)).toHaveLength(3);
});
it('49 atendimentos em 202610: gera 48 linhas e três folhas, retendo apenas o logradouro indeterminado',async()=>{
 f.total=49;f.missing=0;f.cbo='225120';f.procedure='0301010048';f.competencia='202610';f.unknownAddress=1;
 await generate();
 expect(screen.getByLabelText(/Exportar com CBO incompatível/)).toBeChecked();
 expect(f.toast.error).not.toHaveBeenCalled();expect(f.blobs).toHaveLength(1);
 const content=await txt();const [header,...lines]=content.split('\r\n').slice(0,-1);
 expect(lines).toHaveLength(48);expect(header).toHaveLength(130);
 expect(header.slice(13,19)).toBe('000048');expect(header.slice(19,25)).toBe('000003');
 expect(header.slice(25,29)).toBe(calcularCampoControleBpa(lines.map(line=>({procedimento:readRegistro03Field(line,'procedimento'),quantidade:readRegistro03Field(line,'quantidade')}))));
 expect(lines.every(line=>line.length===351)).toBe(true);
 expect(auditBpaTxtFinal(content,'202610')).toEqual([]);expect(content.startsWith('\uFEFF')).toBe(false);
 expect(f.blobs[0].size).toBe(132+48*353);
 for(const line of lines){expect(readRegistro03Field(line,'procedimento')).toBe('0301010048');expect(readRegistro03Field(line,'cbo')).toBe('225120');}
 expect(screen.getByText('Total encontrado').parentElement).toHaveTextContent('49');
 expect(screen.getByText('Exportados no TXT').parentElement).toHaveTextContent('48');
 expect(screen.getByText('Fora do TXT (conferência)').parentElement).toHaveTextContent('1');
 expect(screen.getByText(/48 linhas geradas com sucesso/)).toBeInTheDocument();
 expect(screen.getByText('Rejeitados:').parentElement).toHaveTextContent('Rejeitados: 0');
 expect(screen.queryByText('CBO incompatível:')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Imprimir Conferência'}));
 await waitFor(()=>expect(f.print).toHaveBeenCalled());
 const doc=new DOMParser().parseFromString(f.print.mock.calls[0][0],'text/html');
 expect(doc.querySelectorAll('[data-bpa-record]')).toHaveLength(49);
 expect(doc.body.textContent).toContain('Fora do TXT: 1');
});
it.each(['unknown','missing'])('mantém erro físico de endereço fora do TXT mesmo com autorização de pendências: %s',async type=>{
 f.total=3;f.missing=0;f.cbo='225120';f.procedure='0301010048';
 if(type==='unknown')f.unknownAddress=1;else f.missingAddress=1;
 await generate([/Exportar mesmo com pendências críticas/]);
 expect(f.blobs).toHaveLength(1);expect((await txt()).split('\r\n').slice(1,-1)).toHaveLength(2);
});
it('preserva a autorização de pendências não estruturais na opção existente',async()=>{
 f.total=3;f.missing=0;f.missingSex=1;
 await generate([/Exportar mesmo com pendências críticas/]);
 expect(f.blobs).toHaveLength(1);expect((await txt()).split('\r\n').slice(1,-1)).toHaveLength(3);
});

it.each([false,true])('preserva a inclusão opcional da Agenda sem prontuário: %s',async include=>{
 f.total=3;f.missing=0;f.agenda=true;
 await generate(include?[/Incluir pacientes da Agenda sem prontuário/,/Exportar mesmo com pendências críticas/]:[]);
 expect(f.blobs).toHaveLength(1);expect((await txt()).split('\r\n').slice(1,-1)).toHaveLength(include?4:3);
});
