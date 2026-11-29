import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TooltipProvider } from "@/components/ui/tooltip";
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
  CalendarClock,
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
  const priorityText = [
    manchesterRisco ? `${manchesterRisco.subtitle} (Manchester)` : "",
    ...legalLabels,
  ].filter(Boolean).join(" · ") || prioridadeLabelText || "Normal";
  const mobilityLabels: Record<string, string> = { cadeira_rodas: "Cadeirante", acamado: "Acamado", muleta_andador: "Muleta / Andador" };
  const conditionText = [
    mobilityLabels[pacienteCondicao?.mobilidade || ""],
    ...CONDICOES_PACIENTE.filter(condition => condition.value !== "tea" && !(condition.value === "fisica" && mobilityLabels[pacienteCondicao?.mobilidade || ""]) && hasCondicao(pacienteCondicao?.tipoCondicao, condition.value)).map(condition => `Deficiência ${condition.label.toLowerCase()}`),
  ].filter(Boolean).join(" · ");
  const hasDetails = !!(f.observacoes || f.descricaoClinica || f.cid || f.dataSolicitacaoOriginal || absenceInfo);
  return (
    <Card className={cn("clinical-premium min-w-0 backdrop-blur-none transition-none hover:shadow-[var(--cp-shadow)]", isChamado && "ring-1 ring-primary/40")}
      style={{ borderLeft: manchesterRisco ? `4px solid ${manchesterRisco.color}`
        : isActive && (f.status !== "aguardando" || reservaTime) ? "4px solid hsl(var(--primary))"
        : f.prioridade === "urgente" ? "4px solid hsl(var(--destructive))"
        : isActive && waitMin >= 30 ? "4px solid hsl(var(--warning))"
        : isActive ? "4px solid hsl(var(--success))" : undefined }}>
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
          <Badge variant="outline" className={cn("max-w-full whitespace-normal text-[11px] leading-tight border bg-muted/30 text-foreground", !manchesterRisco && prioridadeBadgeClass)} title={priorityText}>
            {manchesterRisco && <span aria-hidden="true" className="h-2 w-2 rounded-full shrink-0 mr-1" style={{backgroundColor:manchesterRisco.color}}/>}{priorityText}
          </Badge>
          <p className={cn("text-[11px] font-medium", statusLabelClass, "bg-transparent p-0")}>{statusLabelText}</p>
          {isActive && <p className="flex items-center gap-1 text-[11px] leading-4 text-muted-foreground" aria-label={`Aguardando há ${waitLabel}`} title={`Aguardando há ${waitLabel} · Entrada: ${f.horaChegada} · Tempo de espera não equivale a risco clínico`}><Clock className="w-3 h-3 shrink-0"/><span>{waitLabel}</span></p>}
          {conditionText && <p className="text-[11px] text-foreground">{conditionText}</p>}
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
