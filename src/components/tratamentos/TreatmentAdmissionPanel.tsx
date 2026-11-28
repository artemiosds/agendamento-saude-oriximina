import { useLayoutEffect,useEffect,useMemo,useRef,useState } from "react";
import { Activity, AlertTriangle, CalendarDays, Printer, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { openPrintDocument } from "@/lib/printLayout";
import { nowMinutesInBrazil,todayLocalStr } from "@/lib/utils";
import { ACTIVE_TREATMENT_CYCLE_STATUSES } from "@/lib/treatmentCycleStatus";
import { admissionCycleLabels,admissionFrequencyLabel,requiredAdmissionForecast,suggestAdmissionFrequency,buildAdmissionPlan,defaultAdmissionOptions,summarizeAdmissionDays,type AdmissionOptions,type AdmissionFrequencyHistory,type AdmissionResult,type ExistingAdmissionCycle,type ExistingAdmissionSession } from "@/lib/treatmentAdmissionPlanning";
import { admissionReportTitle,DEFAULT_ADMISSION_REPORT_SECTIONS,renderAdmissionReport,type AdmissionReportMode,type AdmissionReportSections } from "@/lib/treatmentAdmissionPrint";
import { shortDate } from "@/lib/weeklyOfferPrint";
import type { CapacityPlanningInput,CapacityPlanningProfessionalInput } from "@/lib/treatmentCapacityPlanning";
import { toast } from "sonner";
import {admissionSnapshotFresh,readAdmissionPages} from "@/lib/treatmentAdmissionIntegrity";
import TreatmentAdmissionConsolidated from "./TreatmentAdmissionConsolidated";
import { readAdmissionQueue } from "@/services/treatmentAdmissionQueue";
import { NO_ADMISSION_QUEUE,summarizeAdmissionDemand,type AdmissionDemandSummary } from "@/lib/treatmentAdmissionDemand";
import AdmissionDemandSection from "./AdmissionDemandSection";
import AdmissionTimeline from "./AdmissionTimeline";
import AdmissionOccupancyChart from "./AdmissionOccupancyChart";

const EMPTY_HISTORY:AdmissionFrequencyHistory[]=[];
type Props={onRefreshCapacity?:()=>void;openRequest?:number;preferredProfessionalKey?:string;queueAvailable?:boolean;frequencyHistory?:AdmissionFrequencyHistory[];input:CapacityPlanningInput;professionals:CapacityPlanningProfessionalInput[];periodDays:number;loadedAt:number;disabled?:boolean;maySeeNames:boolean;scopeKey:string;onExtendForecast:(days:number)=>void};
const key=(p:CapacityPlanningProfessionalInput)=>p.id+"|"+p.unitId;
const weekdayLabels=["","Seg","Ter","Qua","Qui","Sex","Sáb"];
const date=(v:string|null|undefined)=>v?shortDate(v):"Não informada";
const count=(n:number)=>n.toLocaleString("pt-BR");
const freq=(s:string)=>/^\d+x_semana$/.test(s)?s.replace("x_semana","x/semana"):s==="mensal"?"Mensal":s==="manual"?"Manual":s==="semanal"?"Semanal":s||"Não informada";
const sectionLabels:Record<keyof AdmissionReportSections,string>={availability:"Mapa de vagas por dia, turno e horário",cycles:"Ciclos atuais e sessões",plans:"Novas admissões e calendário das sessões",projection:"Projeção semanal",timeline:"Linha do tempo integrada",sessionDetails:"Todas as datas e horários de cada sessão (detalhado)",guidance:"Orientações e metodologia"};
const statusLabels:Record<string,string>={realizada:"Realizada",agendada:"Agendada",pendente_agendamento:"Pendente de agendamento",em_andamento:"Em andamento",aguardando_vaga:"Aguardando vaga",em_fila:"Em fila",paciente_faltou:"Falta do paciente",profissional_faltou:"Falta do profissional",cancelada:"Cancelada",remarcada:"Remarcada",vinculo_inconsistente:"Vínculo inconsistente"};
const status=(s:string)=>statusLabels[s]||s||"Não informado";

function chunks<T>(rows:T[],size=100){const groups:T[][]=[];for(let i=0;i<rows.length;i+=size)groups.push(rows.slice(i,i+size));return groups;}
type Loaded={input:CapacityPlanningInput;scopeKey:string;key:string;params:string;loadedAt:number;result:AdmissionResult;names:Map<string,string>;namesRequested:boolean;completedAt:number;demand:AdmissionDemandSummary;queueAvailable:boolean};
const selectClass="w-full h-9 rounded-md border border-input bg-background px-2 text-sm";
export default function TreatmentAdmissionPanel({input,professionals,periodDays,loadedAt,disabled=false,maySeeNames,scopeKey,onExtendForecast,frequencyHistory=EMPTY_HISTORY,queueAvailable=false,onRefreshCapacity,preferredProfessionalKey="",openRequest=0}:Props) {
  const [open,setOpen]=useState(false);
  const [professionalKey,setProfessionalKey]=useState("");
  const [options,setOptions]=useState<AdmissionOptions>(defaultAdmissionOptions("",periodDays,[1]));
  const [frequencySource,setFrequencySource]=useState("");
  const [needsFrequencyConfirmation,setNeedsFrequencyConfirmation]=useState(false);
  const [loaded,setLoaded]=useState<Loaded|null>(null);
  const [busy,setBusy]=useState(false),[printing,setPrinting]=useState(false),[error,setError]=useState("");
  const [nominal,setNominal]=useState(false);
  const [mode,setMode]=useState<AdmissionReportMode>("completo");
  const [sections,setSections]=useState<AdmissionReportSections>({...DEFAULT_ADMISSION_REPORT_SECTIONS});
  const request=useRef(0);
  const selected=professionals.find(p=>key(p)===professionalKey);
  const availableWeekdays=useMemo(()=>[...new Set(input.availabilities.filter(a=>a.professionalId===selected?.id&&a.unitId===selected?.unitId).flatMap(a=>a.weekdays))].filter(d=>d>=1&&d<=6).sort((a,b)=>a-b),[input,selected?.id,selected?.unitId]);
  const params=JSON.stringify({...options,admissionDays:periodDays});
  const current=loaded&&loaded.input===input&&loaded.scopeKey===scopeKey&&loaded.key===professionalKey&&loaded.params===params&&loaded.loadedAt===loadedAt&&loaded.queueAvailable===queueAvailable&&!!selected?loaded:null;
  const result=current?.result;
  const names=maySeeNames&&!disabled&&nominal&&current?.namesRequested?current.names:undefined;
  const daily=useMemo(()=>result?summarizeAdmissionDays(result):null,[result]);
  const fresh=()=>admissionSnapshotFresh(input.today,todayLocalStr(),loadedAt);
  const [clock,setClock]=useState(()=>Date.now());
  useEffect(()=>{const now=Date.now();setClock(now);const delay=loadedAt+120_001-now;if(delay<=0)return;const timer=setTimeout(()=>setClock(Date.now()),delay);return ()=>clearTimeout(timer);},[loadedAt]);
  const expired=!admissionSnapshotFresh(input.today,todayLocalStr(),loadedAt,clock);
  useLayoutEffect(()=>{request.current++;setLoaded(null);setBusy(false);setError("");setNominal(false);},[input,scopeKey,loadedAt,queueAvailable,periodDays,disabled]);
  useLayoutEffect(()=>{if(!maySeeNames){setNominal(false);request.current++;setLoaded(null);setBusy(false);}},[maySeeNames]);
  useEffect(()=>{if(professionalKey&&!professionals.some(p=>key(p)===professionalKey)){setProfessionalKey("");setLoaded(null);request.current++;setBusy(false);}},[professionals,professionalKey]);
  useLayoutEffect(()=>()=>{request.current++;},[]);
  const invalidate=()=>{request.current++;setLoaded(null);setBusy(false);setError("");};
  const choose=(value:string)=>{
    invalidate();setProfessionalKey(value);setNominal(false);
    const p=professionals.find(x=>key(x)===value);
    setFrequencySource("");setNeedsFrequencyConfirmation(false);
    if(p){const suggestion=suggestAdmissionFrequency(p,input,frequencyHistory,periodDays);
      setOptions(suggestion.options);setFrequencySource(suggestion.source);setNeedsFrequencyConfirmation(suggestion.insufficient||suggestion.tied);}
  };
  useEffect(()=>{if(openRequest>0)setOpen(true);},[openRequest]);
  useEffect(()=>{if(open&&preferredProfessionalKey&&professionalKey!==preferredProfessionalKey&&professionals.some(p=>key(p)===preferredProfessionalKey))choose(preferredProfessionalKey);},[open,preferredProfessionalKey,professionalKey,professionals]);
  const update=(part:Partial<AdmissionOptions>)=>{invalidate();setOptions(o=>({...o,...part}));if(part.frequency!==undefined||part.weekdays!==undefined){setFrequencySource("Frequência ajustada manualmente.");setNeedsFrequencyConfirmation(false);}};
  const run=async()=>{
    if(!selected||disabled||busy||needsFrequencyConfirmation||loadedDays<needed)return;
    if(!fresh()){setError("Atualize a capacidade antes de simular. A grade deve ter sido carregada há menos de dois minutos.");return;}
    const o={...options,admissionDays:periodDays};
    if((o.frequency==="weekly"&&!o.weekdays.length)||!Number.isInteger(o.sessions)||o.sessions<1||o.sessions>200){setError("Selecione os dias e informe de 1 a 200 sessões.");return;}
    const p=selected, id=++request.current, useNames=maySeeNames&&nominal;
    setBusy(true);setLoaded(null);setError("");
    try{
      const cycles=await readAdmissionPages<ExistingAdmissionCycle>((from,to)=>(supabase as any).from("treatment_cycles").select("id,patient_id,professional_id,unit_id,status,total_sessions,sessions_done,frequency,start_date,end_date_predicted").eq("professional_id",p.id).eq("unit_id",p.unitId).in("status",[...ACTIVE_TREATMENT_CYCLE_STATUSES]).order("id").range(from,to),()=>id===request.current);
      if(id!==request.current)return;
      if(cycles.some(c=>c.professional_id!==p.id||c.unit_id!==p.unitId))throw Error("A consulta retornou ciclos fora do escopo.");
      const sessions:ExistingAdmissionSession[]=[];
      for(const group of chunks(cycles.map(c=>c.id))) {
        sessions.push(...await readAdmissionPages<ExistingAdmissionSession>((from,to)=>(supabase as any).from("treatment_sessions").select("cycle_id,patient_id,professional_id,session_number,status,scheduled_date,appointment_id").in("cycle_id",group).order("id").range(from,to),()=>id===request.current));
        if(id!==request.current)return;
      }
      const patientNames=new Map<string,string>();
      if(useNames)for(const group of chunks([...new Set(cycles.map(c=>c.patient_id).filter(Boolean))])){
        const found=await readAdmissionPages<{id:string;nome:string}>((from,to)=>(supabase as any).from("pacientes").select("id,nome").eq("unidade_id",p.unitId).in("id",group).order("id").range(from,to),()=>id===request.current);
        if(id!==request.current)return;
        for(const row of found)if(group.includes(row.id)&&row.nome)patientNames.set(row.id,row.nome);
      }
      if(id!==request.current)return;
      if(!fresh())throw Error("A grade expirou durante a consulta. Atualize antes de simular novamente.");
      const result=buildAdmissionPlan(input,p,cycles,sessions,o,nowMinutesInBrazil());
      const queue=queueAvailable?await readAdmissionQueue(input.queueDemand,[p],input.today,true,()=>id===request.current):NO_ADMISSION_QUEUE;
      if(id!==request.current)return;
      if(!fresh())throw Error("A grade expirou durante a consulta da demanda. Atualize e simule novamente.");
      const demand=summarizeAdmissionDemand(queue,p,input.today,result);
      setLoaded({input,scopeKey,key:key(p),params,loadedAt,result,names:patientNames,namesRequested:useNames,completedAt:Date.now(),demand,queueAvailable});
    }catch(e){if(id===request.current)setError(e instanceof Error?e.message:"Não foi possível consultar os ciclos ou calcular a projeção. Nenhum dado foi alterado.");}
    finally{if(id===request.current)setBusy(false);}
  };
  const print=async()=>{
    if(!current||disabled||printing)return;
    const generation=++request.current;const allowed=()=>generation===request.current&&admissionSnapshotFresh(input.today,todayLocalStr(),loadedAt,Date.now(),current.completedAt);
    if(!fresh()||Date.now()-current.completedAt>120_000){toast.error("Atualize a grade e refaça a simulação antes de imprimir.");return;}
    setPrinting(true);
    try{await openPrintDocument(admissionReportTitle(mode),renderAdmissionReport(current.result,mode,sections,mode==="completo"&&maySeeNames&&nominal?names:undefined,current.demand),{"Período":date(current.result.start)+" a "+date(current.result.admissionEnd),"Projeção até":date(current.result.forecastEnd),"Base consultada":new Date(current.loadedAt).toLocaleString("pt-BR"),"Simulação":new Date(current.completedAt).toLocaleString("pt-BR")},undefined,allowed);}
    catch{toast.error("Não foi possível gerar o planejamento assistencial.");}
    finally{setPrinting(false);}
  };
  const needed=requiredAdmissionForecast({...options,admissionDays:periodDays});
  const loadedDays=Math.round((Date.parse(input.endDate+"T00:00:00Z")-Date.parse(input.today+"T00:00:00Z"))/86400000)+1;
  useEffect(()=>{if(open&&selected&&!disabled&&Number.isInteger(options.sessions)&&options.sessions>=1&&options.sessions<=200&&!needsFrequencyConfirmation&&loadedDays<needed)onExtendForecast(needed);},[open,selected?.id,selected?.unitId,disabled,options.sessions,needsFrequencyConfirmation,loadedDays,needed,onExtendForecast]);
  return <section className="rounded-xl border border-border bg-card p-3 sm:p-4 space-y-4" aria-label="Planejamento inteligente de admissões">
    <div className="flex items-center gap-3"><span className="clinical-dock-icon clinical-tone-teal"><Activity className="w-4 h-4"/></span><div className="flex-1 min-w-0"><h3 className="font-semibold">Planejamento Inteligente de Admissões</h3><p className="text-xs text-muted-foreground">Ciclos atuais, novos pacientes e continuidade assistencial · {periodDays} dias</p></div><Button size="sm" variant="outline" onClick={()=>{if(open){invalidate();setNominal(false);}setOpen(!open);}}>{open?"Recolher planejamento":"Abrir planejamento"}</Button></div>
    {open&&<>
      {expired&&<div role="status" className="rounded-md border border-amber-500/40 p-2 text-sm"><strong>Base desatualizada.</strong> Atualize a disponibilidade e refaça a simulação antes de utilizar o planejamento. {onRefreshCapacity&&<Button size="sm" variant="outline" disabled={disabled} onClick={()=>{invalidate();onRefreshCapacity();}}>Atualizar disponibilidade</Button>}</div>}
      <p className="text-sm text-muted-foreground">Selecione um profissional no escopo atual. A simulação lê os ciclos e distribui as novas sessões em uma grade virtual, sem reservar horários. O mapa tradicional continua disponível.</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="space-y-1 text-sm sm:col-span-2">Profissional e unidade<select className={selectClass} value={professionalKey} onChange={e=>choose(e.target.value)} disabled={!!preferredProfessionalKey&&professionals.some(p=>key(p)===preferredProfessionalKey)}><option value="">Selecione</option>{professionals.map(p=><option key={key(p)} value={key(p)}>{p.name} · {p.profession} · {p.unitName||p.unitId}</option>)}</select></label>
        <label className="space-y-1 text-sm">Sessões por novo ciclo<Input type="number" min={1} max={200} value={options.sessions} onChange={e=>update({sessions:Number(e.target.value)})}/></label>
        <label className="space-y-1 text-sm">Turno<select className={selectClass} value={options.shift} onChange={e=>update({shift:e.target.value as AdmissionOptions["shift"]})}>{["qualquer","Manhã","Tarde","Noite"].map(s=><option key={s}>{s}</option>)}</select></label>
      </div>
      {selected&&<div className="rounded-lg border p-3 space-y-3">

        <div className="flex items-center gap-2 text-sm font-medium"><CalendarDays className="h-4 w-4"/>Frequência: {admissionFrequencyLabel(options)}</div>
        <label className="block text-sm">Modelo de frequência<select className={selectClass} value={options.frequency||"weekly"} onChange={e=>update({frequency:e.target.value as AdmissionOptions["frequency"]})}><option value="weekly">Semanal — dias escolhidos</option><option value="mensal">Mensal</option><option value="manual">Manual — referência semanal</option></select></label>
        {(!options.frequency||options.frequency==="weekly")&&<div className="flex flex-wrap gap-3">{[1,2,3,4,5,6].map(d=><label key={d} className="flex items-center gap-1 text-sm"><Checkbox checked={options.weekdays.includes(d)} disabled={!availableWeekdays.includes(d)} onCheckedChange={v=>update({weekdays:v===true?[...options.weekdays,d].sort():options.weekdays.filter(x=>x!==d)})}/>{weekdayLabels[d]}</label>)}</div>}
        {frequencySource&&<p className="text-xs text-muted-foreground">{frequencySource}</p>}
        {needsFrequencyConfirmation&&<Button size="sm" variant="outline" onClick={()=>{setNeedsFrequencyConfirmation(false);setFrequencySource(s=>s+" Parâmetros conferidos pelo usuário.");}}>Confirmar parâmetros atuais</Button>}
        <label className="flex items-start gap-2 text-sm"><Checkbox checked={options.searchMode==="optimized"} onCheckedChange={v=>update({searchMode:v===true?"optimized":"fixed"})}/><span>Comparar combinações de dias e horários automaticamente<span className="block text-xs text-muted-foreground">Mantém a quantidade de dias por semana e o turno escolhido. Pode testar outros dias da grade; desmarque para usar somente os dias selecionados.</span></span></label>
        <p className="text-xs text-muted-foreground">Sugestão editável, não prescrição. Mensal e manual seguem a referência de calendário do gerador de sessões existente; a grade deve alcançar o término de todos os ciclos.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">Margem gerencial (%)<Input type="number" min={0} max={50} step={1} value={options.marginPercent} onChange={e=>update({marginPercent:Number(e.target.value)})}/></label>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={options.includeEvaluation} onCheckedChange={v=>update({includeEvaluation:v===true})}/>Incluir avaliação inicial em vaga separada</label>
        </div>
        {maySeeNames&&<label className="flex items-center gap-2 text-sm"><Checkbox checked={nominal} onCheckedChange={v=>{invalidate();setNominal(v===true);}}/>Consultar nomes dos pacientes desta unidade (uso assistencial restrito)</label>}
        <div className="flex flex-wrap items-center gap-2"><Button disabled={disabled||busy||expired||needsFrequencyConfirmation||loadedDays<needed||((!options.frequency||options.frequency==="weekly")&&!options.weekdays.length)} onClick={()=>void run()}>{busy?"Consultando e simulando…":"Simular novas admissões"}</Button>{loadedDays<needed&&<Button variant="outline" disabled={disabled||busy} onClick={()=>onExtendForecast(needed)}>Carregar horizonte de {needed} dias</Button>}<span className="text-xs text-muted-foreground">Grade carregada até {date(input.endDate)}.</span></div>
      </div>}
      <TreatmentAdmissionConsolidated onRefreshCapacity={onRefreshCapacity} input={input} professionals={professionals} frequencyHistory={frequencyHistory} queueAvailable={queueAvailable} periodDays={periodDays} loadedAt={loadedAt} disabled={disabled} scopeKey={scopeKey} onExtendForecast={onExtendForecast}/>
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      {result&&!expired&&!disabled&&<div className="space-y-4">

        <div className="grid gap-2 grid-cols-2 xl:grid-cols-4">{[["Vagas pontuais protegidas",count(result.pointSlots)],["Pacientes em ciclos ativos",count(result.patients)],["Admissões recomendadas",result.recommended===null?"Não confirmadas":count(result.recommended)],["Sessões dos novos ciclos",count(result.plans.reduce((n,p)=>n+p.sessions.length,0))]].map(([label,value])=><div key={label} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold tabular-nums">{value}</p></div>)}</div>
        <div className="rounded-lg border p-3 text-sm"><p><strong>{result.recommended===null?"Cenário condicional — revisão necessária":result.recommended?"Capacidade projetada encontrada":"Nenhum ciclo completo encontrado"}</strong> · {result.potential} proposta(s) simulada(s).</p><p>Inícios: {date(result.start)} a {date(result.admissionEnd)}. Projeção até {date(result.forecastEnd)}. Sessões sem cobertura futura verificável: {result.unresolved}.</p>{result.reasons.length>0&&<ul className="mt-2 space-y-1 text-amber-700 dark:text-amber-300">{result.reasons.map(s=><li key={s} className="flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0"/>{s}</li>)}</ul>}</div>
        {current&&<AdmissionDemandSection demand={current.demand}/>}
        {result.search&&<details className="rounded-lg border p-3"><summary className="cursor-pointer font-semibold">Comparação inteligente · {result.search.scenarios.length} cenários</summary><p className="mt-2 text-sm"><strong>Melhor cenário encontrado:</strong> {result.search.selected.label} · {result.search.selected.count} proposta(s) {result.recommended===null?"condicionais":"simuladas"}. Seleção original: {result.search.baselineCount}.</p><div className="mt-2 max-h-56 overflow-auto"><table className="w-full text-xs text-left"><thead><tr><th>Cenário</th><th>Turno</th><th>Ciclos</th></tr></thead><tbody>{result.search.scenarios.map((s,i)=><tr key={i} className={s===result.search?.selected?"bg-muted font-semibold":"border-t"}><td className="p-1">{s.label}</td><td>{s.shift}</td><td>{s.count}</td></tr>)}</tbody></table></div><p className="text-xs text-muted-foreground">Alternativas independentes, não somáveis. Não representa o máximo matemático; confira os dias de cada proposta.</p></details>}
        <AdmissionOccupancyChart result={result}/>
        <AdmissionTimeline result={result} names={names}/>
        <details className="rounded-lg border p-3"><summary className="cursor-pointer font-semibold">Novas admissões · início, término e calendário</summary><div className="mt-2 space-y-2 max-h-[520px] overflow-y-auto">{result.plans.map(p=><details key={p.number} className="rounded border p-2 text-sm"><summary className="cursor-pointer"><strong>Novo {String(p.number).padStart(2,"0")}</strong> · {date(p.start)} a {date(p.end)} · {p.sessions.length} sessões{p.weekdays?.length?" · "+p.weekdays.map(d=>weekdayLabels[d]).join("/"):""} · {result.recommended===null?"condicional":"simulado"}</summary>{p.evaluation&&<p className="mt-2">Avaliação: {date(p.evaluation.date)} · {p.evaluation.shift} · {p.evaluation.time}</p>}<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1 mt-2">{p.sessions.map((s,i)=><div key={s.date} className="rounded bg-muted p-1.5 text-xs">{i+1}. {date(s.date)} · {s.shift} {s.time}</div>)}</div>{p.skippedDates>0&&<p className="text-xs text-muted-foreground mt-2">{p.skippedDates} data(s) ajustada(s) ou sem encaixe durante a busca; conferir continuidade.</p>}</details>)}{!result.plans.length&&<p className="text-sm text-muted-foreground">Não foi possível completar um novo ciclo com estes parâmetros.</p>}</div></details>
        <details className="rounded-lg border p-3"><summary className="cursor-pointer font-semibold">Pacientes em tratamento · {result.cycles.length} ciclos</summary>{nominal&&maySeeNames&&current?.namesRequested&&names&&names.size<result.patients&&<p className="text-xs text-muted-foreground mt-2">Nomes não encontrados dentro do escopo autorizado permanecem identificados por número.</p>}<div className="mt-2 max-h-[520px] overflow-y-auto space-y-2">{admissionCycleLabels(result.cycles,names).map(({cycle:c,label})=><details key={c.cycleId} className="rounded border p-2 text-sm"><summary className="cursor-pointer"><strong>{label}</strong> · {c.done}/{c.total} realizadas · {c.remaining} restantes · {c.review?"Revisar":"Conferido"}</summary><p className="mt-2 text-xs">{status(c.status)} · Frequência: {freq(c.frequency)} · Início: {date(c.start)} · Término cadastrado: {date(c.predictedEnd)} · Última data registrada: {date(c.lastKnownDate)}</p><p className="text-xs">Agendadas verificadas: {c.booked} · Pendentes datadas: {c.datedPending} · Sem cobertura: {c.unresolved}</p><div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3 mt-2">{c.sessions.map((s,i)=><div key={i} className="rounded bg-muted p-1.5 text-xs">{s.number}. {date(s.date)}{s.time?" · "+s.time:""} · {status(s.status)}</div>)}</div></details>)}{!result.cycles.length&&<p className="text-sm text-muted-foreground">Nenhum ciclo ativo encontrado no escopo.</p>}</div><p className="text-xs text-muted-foreground mt-2">Término cadastrado não é alta. Datas de sessão sem vínculo não representam agendamento confirmado.</p></details>
        <details className="rounded-lg border p-3"><summary className="cursor-pointer font-semibold">Mapa de vagas dos {periodDays} dias · antes e depois da simulação</summary>
        {daily&&<div className="mt-2 space-y-2"><div className="grid grid-cols-3 sm:grid-cols-4 gap-2">{[["Manhã",daily.totals.morning],["Tarde",daily.totals.afternoon],["Noite",daily.totals.night],["Total",daily.totals.total]].map(([label,n])=><div key={label} className="rounded border p-2 text-sm"><p className="text-xs text-muted-foreground">{label}</p><strong>{n}</strong></div>)}</div><div className="overflow-auto max-h-64"><table className="w-full text-xs text-left"><thead className="sticky top-0 bg-card"><tr>{["Data","Manhã","Tarde","Noite","Total","Novos atend.","Saldo"].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{daily.rows.map(d=><tr key={d.date} className="border-t"><td className="p-2">{date(d.date)}</td><td>{d.morning}</td><td>{d.afternoon}</td><td>{d.night}</td><td className="font-semibold">{d.total}</td><td>{d.projected}</td><td>{d.remaining}</td></tr>)}</tbody></table></div><p className="text-xs text-muted-foreground">Proteção virtual no período: {daily.totals.protection}. Dias não consultados não são tratados como zero.</p></div>}
        <h4 className="mt-3 text-sm font-medium">Detalhamento dos horários</h4><div className="mt-2 overflow-auto max-h-96"><table className="w-full text-xs text-left"><thead className="sticky top-0 bg-card"><tr>{["Data","Turno / hora","Vagas antes","Proteção virtual","Novos atend.","Saldo virtual"].map(s=><th key={s} className="p-2">{s}</th>)}</tr></thead><tbody>{result.days.filter(d=>d.date<=result.admissionEnd).map(d=><tr key={d.date+d.time} className="border-t"><td className="p-2">{date(d.date)}</td><td>{d.shift} · {d.time}</td><td>{d.available}</td><td>{d.backlogBuffer+d.margin}</td><td>{d.projected}</td><td>{d.remaining}</td></tr>)}</tbody></table></div><p className="text-xs text-muted-foreground">Saldo virtual = vagas antes − proteção virtual − novos atendimentos. Nenhuma vaga foi reservada.</p></details>
        <div className="flex gap-2 items-start rounded border p-3 text-sm"><ShieldCheck className="h-5 w-5 shrink-0 text-teal-700"/><div><strong>Orientações</strong><p>{result.recommended===null?"Trate este cenário como condicionado à revisão das pendências e da grade.":result.recommended?"Considere as admissões sugeridas e confira a Agenda antes de confirmar cada atendimento.":"Ajuste os parâmetros ou avalie a ampliação de disponibilidade. As vagas pontuais permanecem utilizáveis conforme a indicação clínica."} Nenhuma recomendação é uma reserva ou autorização de alta.</p></div></div>
        <div className="rounded-lg border p-3 space-y-3"><div className="flex items-center gap-2 font-semibold text-sm"><Printer className="w-4 h-4"/>Relatório de planejamento</div><label className="text-sm">Modelo<select className={selectClass} value={mode} onChange={e=>{request.current++;setMode(e.target.value as AdmissionReportMode);}}><option value="completo">Assistencial completo</option><option value="gerencial">Gerencial por profissional (sem nomes)</option><option value="operacional">Operacional (sem nomes)</option></select></label>{mode==="completo"&&<div className="grid gap-2 sm:grid-cols-2">{(Object.keys(sectionLabels) as (keyof AdmissionReportSections)[]).map(k=><label key={k} className="flex items-center gap-2 text-sm"><Checkbox checked={sections[k]} onCheckedChange={v=>{request.current++;setSections(s=>({...s,[k]:v===true}));}}/>{sectionLabels[k]}</label>)}</div>}<Button variant="outline" disabled={disabled||printing} onClick={()=>void print()}><Printer className="w-4 h-4 mr-2"/>{printing?"Preparando…":"Imprimir planejamento assistencial"}</Button><p className="text-xs text-muted-foreground">Os relatórios utilizam a mesma simulação apresentada acima. Para um documento mais compacto, desmarque o detalhamento das sessões; mantenha-o para orientar cada início e atendimento. A impressão tradicional de vagas permanece disponível no cabeçalho.</p></div>
      </div>}
    </>}
  </section>;
}
