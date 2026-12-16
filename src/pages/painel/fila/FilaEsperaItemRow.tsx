import React from "react";
import { PatientProfessionCarenessNotice } from "@/components/PatientProfessionCarenessNotice";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Bell,
  Play,
  CheckCircle,
  XCircle,
  Pencil,
  Trash2,
  Clock,
  ArrowRight,
  Timer,
  FileUp,
  Eye,
  CalendarClock, Activity, Crown, ShieldCheck, Accessibility, Baby, Sparkles,
} from "lucide-react";
import { CONDICOES_PACIENTE, hasCondicao } from "@/lib/condicoesPaciente";
import ContactActionButton from "@/components/ContactActionButton";
import { cn } from "@/lib/utils";
import PassaporteClinico from "@/components/prontuario/PassaporteClinico";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MoreVertical } from "lucide-react";

export interface FilaEsperaItemRowProps {
  f: any;
  numero: number;
  pacienteNomeResolved: string;
  pacienteTelefone?: string;
  pacienteCondicao?: { tipoCondicao?: string; mobilidade?: string; isAutista?: boolean };
  atendimentoProfissionalNome?: string;
  profissionalCboLabel?: string;
  profLabel: string; // "Nome — Profissão" ou "Qualquer profissional"
  unidadeNome: string;
  isChamado: boolean;
  isActive: boolean;
  waitMin: number;
  waitBgClass: string;
  waitTextClass: string;
  waitLabel: string;
  reservaTime: { expired?: boolean; minutes: number; seconds: number; slot?: any } | null;
  manchesterRisco: { color: string; subtitle: string; pulse?: boolean } | null;
  absenceInfo?: { date: string; reason: string; obs?: string };
  absenceBlocked?: boolean;
  prioridadeBadgeClass: string;
  prioridadeLabelText: string;
  legalPriorityLabels?: string[];
  statusLabelText: string;
  statusLabelClass: string;
  canManage: boolean;
  passportProfessionalId?: string;
  passportProfession?: string;
  onConfirmarEncaixe: (f: any, slot: any) => void;
  onExpirarReserva: (f: any, slot: any) => void;
  onChamar: (f: any) => void;
  onIniciar: (f: any) => void;
  onFinalizar: (f: any) => void;
  onMarcarFalta: (f: any) => void;
  onReagendar: (f: any) => void;
  onDetalhes: (f: any) => void;
  onEditar: (f: any) => void;
  onRemover: (f: any) => void;
}

const FilaEsperaItemRowBase: React.FC<FilaEsperaItemRowProps> = ({
  f,
  numero,
  pacienteNomeResolved,
  pacienteTelefone,
  pacienteCondicao,
  profLabel,
  atendimentoProfissionalNome,
  profissionalCboLabel,
  unidadeNome,
  isChamado,
  isActive,
  waitMin,
  waitBgClass,
  waitTextClass,
  waitLabel,
  reservaTime,
  manchesterRisco,
  absenceInfo,
  absenceBlocked,
  prioridadeBadgeClass,
  prioridadeLabelText,
  legalPriorityLabels = [],
  statusLabelText,
  statusLabelClass,
  canManage,
  passportProfessionalId,
  passportProfession,
  onConfirmarEncaixe,
  onExpirarReserva,
  onChamar,
  onIniciar,
  onFinalizar,
  onMarcarFalta,
  onReagendar,
  onDetalhes,
  onEditar,
  onRemover,
}) => {
  const [removeOpen, setRemoveOpen] = React.useState(false);
  const legacyActions = f.status !== "encaixado" && f.status !== "atendido" && f.status !== "cancelado" && !isChamado;
  const legalLabels = [...new Set([
    ...legalPriorityLabels,
    ...(prioridadeLabelText && prioridadeLabelText !== "Normal" && !(prioridadeLabelText === "Idoso 60+" && legalPriorityLabels.includes("Idoso 80+")) ? [prioridadeLabelText] : []),
    ...(pacienteCondicao?.isAutista || hasCondicao(pacienteCondicao?.tipoCondicao, "tea") ? ["TEA"] : []),
  ])];
  const priorityStyle = (label: string) => {
    if (/80/.test(label)) return {Icon:Crown,style:"border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",title:"Prioridade especial da pessoa idosa 80+"};
    if (/60|idoso/i.test(label)) return {Icon:ShieldCheck,style:"border-sky-300 bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200",title:"Prioridade da pessoa idosa"};
    if (/tea|autis/i.test(label)) return {Icon:Sparkles,style:"border-cyan-300 bg-cyan-50 text-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-200",title:"Pessoa com transtorno do espectro autista"};
    if (/gestante|lactante/i.test(label)) return {Icon:Baby,style:"border-pink-300 bg-pink-50 text-pink-900 dark:bg-pink-950/40 dark:text-pink-200",title:label};
    return {Icon:Accessibility,style:"border-violet-300 bg-violet-50 text-violet-900 dark:bg-violet-950/40 dark:text-violet-200",title:label};
  };
  const legalOnly = legalLabels.filter(label => /idoso|80|60|tea|autis|gestante|lactante|pne|pcd/i.test(label));
  const otherPriority = legalLabels.filter(label => !legalOnly.includes(label));
  const waitValid = Number.isFinite(waitMin) && waitMin >= 0;
  const waitBand = !waitValid ? "text-muted-foreground" : waitMin <= 15 ? "text-success" : waitMin <= 30 ? "text-warning" : "text-destructive";
  const waitFill = !waitValid ? "bg-muted" : waitMin <= 15 ? "bg-success" : waitMin <= 30 ? "bg-warning" : "bg-destructive";
  const inService = f.status === "em_atendimento";
  const mobilityLabels: Record<string, string> = { cadeira_rodas: "Cadeirante", acamado: "Acamado", muleta_andador: "Muleta / Andador" };
  const conditionText = [
    mobilityLabels[pacienteCondicao?.mobilidade || ""],
    ...CONDICOES_PACIENTE.filter(condition => condition.value !== "tea" && !(condition.value === "fisica" && mobilityLabels[pacienteCondicao?.mobilidade || ""]) && hasCondicao(pacienteCondicao?.tipoCondicao, condition.value)).map(condition => `Deficiência ${condition.label.toLowerCase()}`),
  ].filter(Boolean).join(" · ");
  const hasDetails = !!(f.observacoes || f.descricaoClinica || f.cid || f.dataSolicitacaoOriginal || absenceInfo);
  return (
    <Card className={cn("clinical-premium min-w-0 backdrop-blur-none transition-none hover:shadow-[var(--cp-shadow)]", isChamado && "ring-1 ring-primary/40", inService && "!border-emerald-500/50 !bg-emerald-500/[0.03]")}
      style={{ backgroundImage: inService ? undefined : "linear-gradient(135deg, hsl(var(--card)), hsl(var(--muted) / .3))", borderLeft: manchesterRisco ? `4px solid ${manchesterRisco.color}`
        : isActive && (f.status !== "aguardando" || reservaTime) ? "4px solid hsl(var(--primary))"
        : f.prioridade === "urgente" ? "4px solid hsl(var(--destructive))"
        : isActive && waitMin >= 30 ? "4px solid hsl(var(--warning))"
        : isActive ? "4px solid hsl(var(--success))" : undefined }}>
      {inService && <div className="flex flex-wrap items-center gap-2 rounded-t-[inherit] border-b border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200" role="status">
        <Activity className="h-4 w-4 shrink-0" aria-hidden="true"/>
        <strong className="min-w-0 break-words">{atendimentoProfissionalNome ? `Em atendimento com ${atendimentoProfissionalNome}` : "Em atendimento · Profissional não informado"}</strong>
        {profissionalCboLabel && <Badge variant="outline" className="border-emerald-600/30 bg-card text-foreground whitespace-normal text-[10px]">{profissionalCboLabel}</Badge>}
      </div>}
      <CardContent className="p-2 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(9rem,.55fr)_13rem] gap-2.5 items-center">
        <div className="flex items-start gap-2 min-w-0">
          <span className={cn("w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0", isActive ? `${waitBgClass} ${waitTextClass}` : "bg-muted text-muted-foreground")} aria-label={`Posição ${numero}`}>#{numero}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 min-w-0">
              <p className="flex-1 min-w-0 text-sm font-semibold leading-tight text-foreground break-words">{pacienteNomeResolved}</p>
              <TooltipProvider><ContactActionButton phone={pacienteTelefone} patientName={f.pacienteNome} unitName={unidadeNome} size="icon" className="shrink-0 [&_button]:h-6 [&_button]:w-6 [&_button]:p-0"/></TooltipProvider>
            </div>
            <p className="flex items-center gap-1.5 text-[11px] leading-4 text-muted-foreground min-w-0">
              <span className="min-w-0 flex-1 truncate" title={unidadeNome || f.setor}>{unidadeNome || f.setor}</span>
              <span aria-hidden="true">·</span><span className="min-w-0 flex-1 truncate" title={profLabel}>{profLabel}</span>
            </p>
            {f.customData?.origem_fluxo === "abandono_ciclo" && <Badge variant="outline" className="mt-1 text-[10px]">Origem: Abandono de Ciclo</Badge>}
            {f.customData?.origem_fluxo === "continuidade_pos_alta" && <><Badge variant="outline" className="mt-1 text-[10px]">Continuidade pós-alta</Badge><PatientProfessionCarenessNotice patientId={f.pacienteId} unitId={f.unidadeId} specialty={f.especialidadeDestino} compact /></>}
            {absenceBlocked && <Badge variant="outline" className="mt-1 text-[10px] border-amber-500/50 text-amber-700">Bloqueado por faltas (geral ou para profissional)</Badge>}
            {hasDetails && <details className="mt-1 text-xs">
              <summary className="cursor-pointer text-muted-foreground">Observações e histórico{absenceInfo ? " · Falta anterior" : ""}</summary>
              <div className="pt-1 space-y-1 text-muted-foreground break-words">
                {absenceInfo && <div className="text-destructive"><p>Última falta: {absenceInfo.date}</p><p>Motivo: {absenceInfo.reason}</p>{absenceInfo.obs && <p>{absenceInfo.obs}</p>}</div>}
                {f.dataSolicitacaoOriginal && <p>Solicitação original: {f.dataSolicitacaoOriginal}</p>}
                {f.observacoes && <p>Observações: {f.observacoes}</p>}
                {f.descricaoClinica && <p>Descrição clínica: {f.descricaoClinica}</p>}
                {f.cid && <p>CID: {f.cid}</p>}
              </div>
            </details>}
          </div>
        </div>
        <div className="min-w-0 space-y-1 text-xs">
          {legalOnly.length > 0 && <div className="flex flex-wrap gap-1" aria-label="Prioridades legais">
            {legalOnly.map(label => {const {Icon,style,title}=priorityStyle(label);return <Badge key={label} variant="outline" title={title} className={cn("gap-1 whitespace-normal text-[10px] font-semibold leading-tight px-1.5 py-0.5",style)}><Icon className="w-3 h-3 shrink-0" aria-hidden="true"/>{label}</Badge>;})}
          </div>}
          {manchesterRisco && <Badge variant="outline" className="max-w-full whitespace-normal text-[10px] border text-foreground bg-card gap-1" style={{borderColor:manchesterRisco.color}}>
            <span aria-hidden="true" className="h-2 w-2 rounded-full shrink-0" style={{backgroundColor:manchesterRisco.color}}/>{manchesterRisco.subtitle} (Manchester)
          </Badge>}
          {otherPriority.map(label=><Badge key={label} variant="outline" className={cn("whitespace-normal text-[10px]",prioridadeBadgeClass)} title="Prioridade informada na fila">{label}</Badge>)}
          {!legalOnly.length && !otherPriority.length && !manchesterRisco && <Badge variant="outline" className="text-[10px] bg-muted/30 text-foreground">Normal</Badge>}
          {f.status === "encaixado" ? <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">Encaixado na grade · {profLabel}</Badge> : !inService && <p className={cn("text-[11px] font-medium", statusLabelClass, "bg-transparent p-0")}>{statusLabelText}</p>}
          {isActive && <TooltipProvider delayDuration={150}><Tooltip><TooltipTrigger asChild>
            <div className="space-y-1 max-w-52" tabIndex={0} aria-label={`Aguardando há ${waitLabel}`}>
              <p className={cn("flex items-center gap-1 text-[11px] font-medium leading-4",waitBand)}><Clock className="w-3 h-3 shrink-0"/><span>{waitLabel}</span><span className="text-muted-foreground font-normal">de permanência</span></p>
              <div role="meter" aria-label="Tempo de permanência na fila" aria-valuemin={0} aria-valuemax={Math.max(60,waitValid?waitMin:0)} aria-valuenow={waitValid?waitMin:undefined} aria-valuetext={waitValid?`${waitLabel} de permanência; não define risco clínico`:"Tempo indisponível"} className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div className={cn("h-full rounded-full",waitFill)} style={{width:waitValid?`${Math.min(100,Math.max(0,waitMin/60*100))}%`:"0%"}}/>
              </div>
            </div>
          </TooltipTrigger><TooltipContent><p>Entrada: {f.horaChegada || "Não informada"} · Permanência: {waitLabel}</p><p className="text-[10px]">Indicador de tempo; a classificação Manchester permanece independente.</p></TooltipContent></Tooltip></TooltipProvider>}
          {conditionText && <Badge variant="outline" className="text-[10px] whitespace-normal gap-1 border-violet-300 bg-violet-50 text-violet-900 dark:bg-violet-950/40 dark:text-violet-200"><Accessibility className="w-3 h-3 shrink-0" aria-hidden="true"/>{conditionText}</Badge>}
          <div className="flex flex-wrap items-center gap-1">
            {passportProfessionalId && f.pacienteId && <PassaporteClinico patientId={f.pacienteId} professionalId={passportProfessionalId} profession={passportProfession || ""} enabled/>}
            {f.origemCadastro === "demanda_reprimida" && <span className="inline-flex gap-1 items-center text-[11px] text-muted-foreground"><FileUp className="w-3 h-3"/>Demanda reprimida</span>}
          </div>
        </div>
        <div className="min-w-0 flex flex-col gap-1.5 md:items-stretch">
          {isChamado && reservaTime && <div className={cn("text-xs font-medium", reservaTime.expired ? "text-destructive" : "text-primary")}>
            <span className="inline-flex items-center gap-1 tabular-nums"><Timer className="w-3.5 h-3.5"/>{reservaTime.expired ? "Reserva expirada" : `Reserva: ${String(reservaTime.minutes).padStart(2,"0")}:${String(reservaTime.seconds).padStart(2,"0")}`}</span>
            {reservaTime.slot && <p className="text-[11px] text-muted-foreground truncate" title={`${reservaTime.slot.hora} · ${reservaTime.slot.profissionalNome}`}>Vaga: {reservaTime.slot.hora} · {reservaTime.slot.profissionalNome}</p>}
          </div>}
          {canManage && <>
            {isChamado && reservaTime?.slot && <div className="flex flex-col gap-1.5">
              <Button type="button" size="sm" className="clinical-record-action clinical-action-main h-8" disabled={!!reservaTime.expired} onClick={()=>onConfirmarEncaixe(f,reservaTime.slot)} title="Confirmar Encaixe"><CheckCircle className="w-3.5 h-3.5 mr-1"/>Confirmar Encaixe</Button>
            </div>}
            {!isChamado && f.status === "aguardando" && !reservaTime?.slot && <Button type="button" size="sm" variant="outline" className="clinical-record-action clinical-action-main h-8" onClick={()=>onReagendar(f)}><CalendarClock className="w-3.5 h-3.5 mr-1"/>Encaixar / Agendar</Button>}
            <div className="flex items-center gap-1.5 md:justify-end">
              {isChamado && reservaTime?.slot && <Button type="button" size="sm" variant="outline" className="clinical-record-action h-8 flex-1" onClick={()=>onExpirarReserva(f,reservaTime.slot)} title="Expirar Reserva / Chamar Próximo"><ArrowRight className="w-3.5 h-3.5 mr-1"/>Próximo</Button>}
              {!isChamado && f.status === "aguardando" && <Button type="button" size="sm" variant="outline" className="clinical-record-action h-8 flex-1" onClick={()=>onChamar(f)} title="Registrar chamada e notificar paciente"><Bell className="w-3.5 h-3.5 mr-1"/>Chamar</Button>}
              <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" className="clinical-record-action h-8 w-8 shrink-0" aria-label="Mais ações do paciente" title="Mais ações"><MoreVertical className="w-4 h-4"/></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {legacyActions && <>
                    <DropdownMenuItem onSelect={()=>onIniciar(f)}><Play className="w-4 h-4 mr-2"/>Iniciar na fila</DropdownMenuItem>
                    <DropdownMenuItem onSelect={()=>onFinalizar(f)}><CheckCircle className="w-4 h-4 mr-2"/>Finalizar fila</DropdownMenuItem>
                    <DropdownMenuItem onSelect={()=>onMarcarFalta(f)}><XCircle className="w-4 h-4 mr-2"/>Marcar falta</DropdownMenuItem>
                    {(f.status !== "aguardando" || !!reservaTime?.slot) && <DropdownMenuItem onSelect={()=>onReagendar(f)}><CalendarClock className="w-4 h-4 mr-2"/>Agendar / reagendar</DropdownMenuItem>}
                    <DropdownMenuSeparator/>
                  </>}
                  <DropdownMenuItem onSelect={()=>onDetalhes(f)}><Eye className="w-4 h-4 mr-2"/>Ver detalhes da ficha</DropdownMenuItem>
                  <DropdownMenuItem onSelect={()=>onEditar(f)}><Pencil className="w-4 h-4 mr-2"/>Editar registro</DropdownMenuItem>
                  <DropdownMenuSeparator/>
                  <DropdownMenuItem className="text-destructive" onSelect={()=>setRemoveOpen(true)}><Trash2 className="w-4 h-4 mr-2"/>Remover da fila</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <AlertDialog open={removeOpen} onOpenChange={setRemoveOpen}><AlertDialogContent>
              <AlertDialogHeader><AlertDialogTitle>Remover da fila?</AlertDialogTitle><AlertDialogDescription>Esta ação exclui o registro de {pacienteNomeResolved} da fila. Confirme somente se realmente deseja removê-lo.</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={()=>onRemover(f)}>Remover</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent></AlertDialog>
          </>}
        </div>
      </CardContent>
    </Card>
  );
};

export const FilaEsperaItemRow = React.memo(FilaEsperaItemRowBase);
export default FilaEsperaItemRow;
