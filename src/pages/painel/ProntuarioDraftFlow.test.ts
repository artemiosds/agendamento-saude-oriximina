import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import ts from 'typescript';
import * as local from '@/lib/clinicalDraftRecovery';
import * as persistent from '@/lib/clinicalPersistentDraft';
import { resolveProntuarioProfessional } from '@/lib/prontuarioProfessional';
const source=fs.readFileSync('src/pages/painel/Prontuario.tsx','utf8');
const ast=ts.createSourceFile('Prontuario.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function extract(name:string) {
  let expression:ts.Expression|undefined;
  const visit=(n:ts.Node)=>{if(ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)expression=n.initializer;ts.forEachChild(n,visit)};
  visit(ast);if(!expression)throw Error('Handler ausente: '+name);
  if(ts.isCallExpression(expression)&&expression.expression.getText(ast)==='useCallback')expression=expression.arguments[0];
  return 'const '+name+' = '+expression.getText(ast)+';';
}
const names=['captureRecoveryDraft','performAutosave','closeEditor'];
const executable=ts.transpileModule(names.map(extract).join('\n')+'\nreturn {'+names.join(',')+'};',{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.None}}).outputText;
function harness(patient='A', appointment='agA') {
  const m=new Map<string,string>();
  const storage={get length(){return m.size},key:(i:number)=>[...m.keys()][i]??null,getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v)},removeItem:(k:string)=>{m.delete(k)}};
  const env:any={...local,...persistent,console:{log:vi.fn(),warn:vi.fn(),error:vi.fn()},setTimeout,clearTimeout,Date,
    user:{id:'prof',nome:'Profissional',unidadeId:'unit'},pacientes:[],sessionStorage:storage,
    todayLocalStr:()=> '2026-11-30',resolveProntuarioProfessional,
    getDynamicFieldsPayload:()=>({}),mergeFullCustomData:(f:any)=>f.custom_data,
    applySavedProntuarioToCache:vi.fn(),buildProcedureLinks:vi.fn(async()=>[]),syncProntuarioProcedimentos:vi.fn(async()=>{}),
    refreshRecoveryDrafts:vi.fn(),clearDraftForContext:vi.fn(),beginEditorContext:vi.fn(),
    toast:{info:vi.fn(),error:vi.fn(),success:vi.fn()},
    selectedProcIds:['procA'],listaExames:[{nome:'exame A'}],listaPrescricao:[{nome:'med A'}],especialidadeFields:{campo:'A'},
  };
  env.formRef={current:{paciente_id:patient,paciente_nome:patient,agendamento_id:appointment,profissional_id:'',profissional_nome:'',
    data_atendimento:'2026-11-30',tipo_registro:'sessao',soap_plano:'última letra: ç',custom_data:{clinical_metrics:{dor:4}}}};
  for(const name of ['loadingScheduledExamsRef','savingRef','finalizingRef','registeringSessionRef','autosaveInFlightRef','pendingAutosaveRef','closingDraft'])env[name]={current:false};
  for(const name of ['editIdRef','recordStatusRef','recordUpdatedAtRef','textTimer','autosaveTimerRef','editorDraftKeyRef'])env[name]={current:null};
  for(const name of ['textEpoch','textRevision','savedTextRevision'])env[name]={current:0};
  env.dialogOpenRef={current:true};env.lastAutosaveHashRef={current:''};
  env.selectedProcIdsRef={current:env.selectedProcIds};env.procDetailsRef={current:{procA:{quantidade:2,observacao:'A'}}};
  env.selectedCidsByProcRef={current:{procA:['M54']}};env.listaExamesRef={current:env.listaExames};env.listaPrescricaoRef={current:env.listaPrescricao};
  env.especialidadeFieldsRef={current:env.especialidadeFields};
  env.recoveryExtrasRef={current:{procedimentos:[{id:'procA',uuid:'uuidA',nome:'Procedimento A'}],customFields:{campo:'A'},
    sigtapJustificationByProc:{procA:'justificativa A'},soapEnabled:true,activeAtendimento:null}};
  env.procedimentos=env.recoveryExtrasRef.current.procedimentos;
  env.readLatestForm=()=>env.formRef.current;env.flushText=env.readLatestForm;
  env.syncCreatedProfessional=(r:any)=>{env.formRef.current={...env.formRef.current,profissional_id:r.profissional_id,profissional_nome:r.profissional_nome}};
  for(const n of ['setEditId','setAutosaveStatus','setAutosaveAt','setActiveAtendimento','setSessionRegistrationRequested','setSoapErrors'])env[n]=vi.fn();
  env.setDialogOpen=vi.fn((v:boolean)=>env.dialogOpenRef.current=v);
  env.acknowledgeTextSave=(epoch:number,revision:number)=>{if(epoch!==env.textEpoch.current)return false;env.savedTextRevision.current=revision;return revision===env.textRevision.current};
  const writes:any[]=[];const filters:any[]=[];const records=new Map<string,any>();let responseOverride:any=null;
  env.supabase={rpc:vi.fn(async()=>({})),from:vi.fn((table:string)=>{
    const q:any={};let write:any=null,verb='',id='record'+patient;
    q.insert=(r:any)=>{write=r;verb='insert';return q};q.update=(r:any)=>{write=r;verb='update';return q};
    q.eq=(key:string,v:any)=>{filters.push([key,v]);if(key==='id')id=v;return q};q.select=()=>q;q.maybeSingle=()=>q;q.single=()=>q;
    q.then=(success:any,failure:any)=>{
      if(verb==='insert')id='record'+write.paciente_id;
      writes.push({table,verb,record:write});const record={...write,id,profissional_id:'prof',profissional_nome:'Profissional',atualizado_em:'version-new'};
      if(!responseOverride)records.set(id,record);
      return Promise.resolve(responseOverride||{data:record,error:null}).then(success,failure);
    };return q;
  })};
  const h=new Function('env','with(env){'+executable+'}')(env);
  env.performAutosaveRef={current:h.performAutosave};
  env.persistTextBeforeLeaving=async()=>{const saved=await h.performAutosave();return saved&&!env.autosaveInFlightRef.current};
  return {env,...h,writes,filters,records,fail:(response:any)=>{responseOverride=response}};
}
describe('persistência: executa os handlers reais sem pacientes ou banco de produção',()=>{
 it('nova sessão é salva como rascunho sem registrar sessão, procedimentos realizados ou resetar faltas',async()=>{
   const h=harness();expect(await h.performAutosave()).toBe(true);
   expect(h.writes).toHaveLength(1);expect(h.writes[0].record.status).toBe('rascunho');
   expect(h.env.syncProntuarioProcedimentos).not.toHaveBeenCalled();expect(h.env.buildProcedureLinks).not.toHaveBeenCalled();
   expect(h.env.supabase.rpc).not.toHaveBeenCalled();
   const recovered=persistent.readPersistentClinicalDraft<any>(h.records.get('recordA'));
   expect(recovered.form.soap_plano).toBe('última letra: ç');expect(recovered.selectedCidsByProc).toEqual({procA:['M54']});
 });
 it('fechar com confirmação remota não depende do fallback de oito horas',async()=>{
   const h=harness();expect(await h.closeEditor()).toBe(true);
   expect(h.env.sessionStorage.length).toBe(0);expect(h.env.dialogOpenRef.current).toBe(false);
   expect(h.env.toast.success).toHaveBeenCalledWith('Rascunho salvo no prontuário. Você pode continuar em outro dia.');
   const afterReload=JSON.parse(JSON.stringify(h.records.get('recordA')));
   expect(persistent.readPersistentClinicalDraft<any>(afterReload).listaPrescricao).toEqual([{nome:'med A'}]);
 });
 it('A e B permanecem independentes no banco mesmo depois de fechar e reabrir a aba',async()=>{
   const h=harness('A','agA');
   await h.closeEditor();const storedA=JSON.stringify(h.records.get('recordA'));
   // Same professional, editor refs, tab storage and remote record map.
   h.env.formRef.current={...h.env.formRef.current,paciente_id:'B',paciente_nome:'B',agendamento_id:'agB',profissional_id:'',profissional_nome:'',soap_plano:'texto B'};
   h.env.editIdRef.current=null;h.env.recordStatusRef.current=null;h.env.recordUpdatedAtRef.current=null;
   h.env.dialogOpenRef.current=true;h.env.textEpoch.current+=1;
   h.env.selectedProcIdsRef.current=['procB'];h.env.procDetailsRef.current={procB:{quantidade:1,observacao:'B'}};
   h.env.selectedCidsByProcRef.current={procB:['F80']};h.env.listaPrescricaoRef.current=[{nome:'med B'}];
   h.env.recoveryExtrasRef.current={...h.env.recoveryExtrasRef.current,procedimentos:[{id:'procB',uuid:'uuidB',nome:'B'}],customFields:{campo:'B'}};
   await h.closeEditor();
   expect(JSON.stringify(h.records.get('recordA'))).toBe(storedA);
   expect(persistent.readPersistentClinicalDraft<any>(JSON.parse(storedA)).form.paciente_id).toBe('A');
   const recoveredB=persistent.readPersistentClinicalDraft<any>(h.records.get('recordB'));
   expect(recoveredB.form.soap_plano).toBe('texto B');expect(recoveredB.selectedProcIds).toEqual(['procB']);
   const storedB=JSON.stringify(h.records.get('recordB'));
   h.records.get('recordA').status='finalizado';
   expect(persistent.readPersistentClinicalDraft(h.records.get('recordA'))).toBeNull();
   expect(JSON.stringify(h.records.get('recordB'))).toBe(storedB);
 });
 it('registro finalizado existente conserva seu status e a gravação de vínculos atual',async()=>{
   const h=harness();h.env.editIdRef.current='recordA';h.env.recordStatusRef.current='finalizado';
   h.env.formRef.current.profissional_id='prof';h.env.formRef.current.profissional_nome='Profissional';
   expect(await h.performAutosave()).toBe(true);
   expect(h.writes[0].record.status).toBeUndefined();
   expect(h.writes[0].record.custom_data[persistent.PERSISTENT_CLINICAL_DRAFT]).toBeUndefined();
   expect(h.env.syncProntuarioProcedimentos).toHaveBeenCalledWith('recordA',[]);
 });
 it('rascunho atualizado usa versão e status para não sobrescrever uma conclusão concorrente',async()=>{
   const h=harness();h.env.editIdRef.current='recordA';h.env.recordStatusRef.current='rascunho';h.env.recordUpdatedAtRef.current='version-old';
   h.fail({data:null,error:null});
   expect(await h.performAutosave()).toBe(false);
   expect(h.filters).toEqual([['id','recordA'],['status','rascunho'],['atualizado_em','version-old']]);
   expect(h.env.clearDraftForContext).not.toHaveBeenCalled();
 });
 it('falha remota preserva a cópia da aba e não anuncia salvamento permanente',async()=>{
   const h=harness();h.fail({data:null,error:new Error('offline')});
   expect(await h.closeEditor()).toBe(true);
   expect(h.env.sessionStorage.length).toBe(1);expect(h.env.toast.success).not.toHaveBeenCalled();
   expect(h.env.toast.info).toHaveBeenCalledWith('Rascunho guardado somente nesta aba por até 8 horas. Retome e salve antes de fechar a aba.');
 });
});
