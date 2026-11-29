import { examesAgendados } from '@/lib/agendamentoSigtap';
import PlannedProcedureChips from '@/components/agenda/PlannedProcedureChips';
import { isDiagnosticAppointment, getEffectiveDiagnosticStatus, getDiagnosticStatusLabel } from '@/lib/diagnosticExams';
import { RadarBalcaoTag } from "@/components/agenda/RadarBalcao";
import CondicaoBadges from "@/components/CondicaoBadges";
import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/action-button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MoreHorizontal,
  Clock,
  Paperclip,
  Eye,
  Pencil,
  CheckCircle2,
  XCircle,
  Play,
  RotateCcw,
  X,
  Trash2,
  Printer,
  Ticket,
} from "lucide-react";
import ContactActionButton from "@/components/ContactActionButton";
import ChamarPacienteButton from "@/components/ChamarPacienteButton";
import { AgendaNotificacaoIndividual } from "@/components/AgendaNotificacoes";
import { formatCNS } from "@/lib/cnsUtils";
import { getManchesterBadgeStyle } from "@/lib/manchesterProtocol";
import { cn, todayLocalStr } from "@/lib/utils";
import { isArrivalAlreadyProcessed } from "@/lib/triageCompletion";
import PassaporteClinico from "@/components/prontuario/PassaporteClinico";

import FilaPriorityMarkers from "@/components/FilaPriorityMarkers";
import type {QueueViewInfo} from "@/lib/queueViewFilter";
import type {AgendaQueuePosition} from "@/lib/agendaQueuePosition";

export interface AgendaItemCardProps {
  queueViewInfo?:QueueViewInfo;
  queueViewPosition?:number;
  queuePosition?:AgendaQueuePosition;
  onOverlayChange?: (id: string, open: boolean) => void;
  currentDate?: string;
  clockMinute?: number;
  ag: any;
  showMorningDivider: boolean;
  paciente: any | undefined;
  unidade: any | undefined;
  pacienteNomeResolved: string;
  salaChamadaPadrao?: string;
  lastAppt: any | undefined;
  triageRisco: string | undefined;
  iniciadoEm: string | null | undefined;
  displayStatus: string;
  displayStatusLabel: string;
  displayStatusClass: string;
  tipoInfo?: { label: string; class: string; icon: string };
  user: any;
  isProfissional: boolean;
  canViewClinical?: boolean;
  isMaster: boolean;
  coordenadorPodeConcluir: boolean;
  canEdit: boolean;
  canAprovar: boolean;
  canRetorno: boolean;
  canDelete: boolean;
  canAgendaEdit: boolean;
  alertaMinutosEmAtendimento: number;
  statusActions: ReadonlyArray<{ key: string; label: string; icon: any; color: string }>;
  onOpenDetalhe: (ag: any) => void;
  onOpenEdit: (ag: any) => void;
  onAprovar: (ag: any) => void;
  onRejeitarInit: (ag: any) => void;
  onIniciarAtendimento: (ag: any) => void;
  onContinuar: (ag: any) => void;
  onVerProntuario: (ag: any) => void;
  onAbrirRetorno: (ag: any) => void;
  onStatusChange: (id: string, key: string) => void;
  onCancelInit: (ag: any) => void;
  onConcluir: (payload: {
    id: string;
    pacienteNome: string;
    profissionalNome: string;
    profissionalId: string;
    hora: string;
    iniciado_em: string | null;
  }) => void;
  onDeleteInit: (ag: any) => void;
  onImprimirFicha?: (ag: any) => void;
  onImprimirComprovante?: (ag: any) => void;
}

const AgendaItemCardBase: React.FC<AgendaItemCardProps> = ({
  currentDate,
  ag,
  showMorningDivider,
  paciente,
  unidade,
  pacienteNomeResolved,
  salaChamadaPadrao,
  lastAppt,
  triageRisco,
  queueViewInfo,queueViewPosition,queuePosition,
  iniciadoEm,
  displayStatus,
  displayStatusLabel,
  displayStatusClass,
  tipoInfo,
  user,
  isProfissional,
  canViewClinical,
  isMaster,
  coordenadorPodeConcluir,
  canEdit,
  canAprovar,
  canRetorno,
  canDelete,
  canAgendaEdit,
  alertaMinutosEmAtendimento,
  statusActions,
  onOpenDetalhe,
  onOpenEdit,
  onAprovar,
  onRejeitarInit,
  onIniciarAtendimento,
  onContinuar,
  onVerProntuario,
  onAbrirRetorno,
  onStatusChange,
  onCancelInit,
  onConcluir,
  onOverlayChange,
  onDeleteInit,
  onImprimirFicha,
  onImprimirComprovante,
}) => {
  const diagnosticRow = { tipo: ag.tipo, status: ag.status, custom_data: ag.customData };
  const diagnosticStatus = isDiagnosticAppointment(diagnosticRow) ? getEffectiveDiagnosticStatus(diagnosticRow) : null;
  const badge = tipoInfo || { label: ag.tipo, class: "bg-muted text-muted-foreground", icon: "⚪" };
  const today = currentDate ?? todayLocalStr();
  const ehHoje = ag.data === today;
  const isFuture = ag.data > today;
  // "confirmado_chegada" só existe quando a Triagem de Enfermagem está habilitada
  // (sem triagem, a chegada já grava "apto_atendimento"). Por isso não libera o início.
  const STATUS_LIBERADOS = ["aguardando_atendimento", "apto_atendimento"];
  const canStart = isProfissional && STATUS_LIBERADOS.includes(ag.status) && !isFuture;
  const isEmAtendimento = ag.status === "em_atendimento";
  const ehPendenteOnline = ag.origem === "online" && ag.status === "pendente";
  const anexoUrl = (ag as any).attachment_url || ag.attachmentUrl;

  const typeColorBar: Record<string, string> = {
    Consulta: "border-l-[#3B82F6]",
    Retorno: "border-l-[#10B981]",
    Procedimento: "border-l-[#8B5CF6]",
    Exame: "border-l-[#F59E0B]",
    Urgência: "border-l-[#EF4444]",
    "Sessão de Tratamento": "border-l-[#F97316]",
  };

  const exames = React.useMemo(()=>examesAgendados(ag.customData, ag.procedimentoSigtap, ag.nomeProcedimento),[ag.customData,ag.procedimentoSigtap,ag.nomeProcedimento]);
  return (
    <React.Fragment>
      {showMorningDivider && (
        <div className="flex items-center gap-2 px-3 py-1.5 mt-2 mb-1 rounded-md bg-amber-50 dark:bg-amber-950/30 border-l-4 border-amber-500">
          <Clock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
          <span className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-200">
            Pendentes da manhã
          </span>
        </div>
      )}
      <Card
        className={cn(
          "shadow-card border-0 border-l-4 backdrop-blur-none transition-none hover:shadow-card",
          typeColorBar[ag.tipo] || "border-l-muted",
          isEmAtendimento && "ring-2 ring-primary/50",
          ehPendenteOnline && "ring-1 ring-warning/40",
        )}
      >
      <CardContent className="p-3 sm:p-4 space-y-2">
        <div className="flex items-start gap-3">
          <span className="text-lg font-mono font-bold text-primary w-14 shrink-0">{ag.hora}</span>
          <div className="flex-1 min-w-0">
            <RadarBalcaoTag ag={ag as any} />
            <PlannedProcedureChips items={exames}/>
            {(ag.origem as string) === 'externo' && (
              <span className="inline-block mb-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                🔗 Agendado por externo
              </span>
            )}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <p className="font-semibold text-foreground cursor-default truncate">
                    {badge.icon} {pacienteNomeResolved}
                    {anexoUrl && <Paperclip className="w-3.5 h-3.5 inline ml-1 text-info" />}
                  </p>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-xs">
                  <p className="text-xs">
                    <strong>Paciente:</strong> {pacienteNomeResolved}
                  </p>
                  {paciente?.telefone && (
                    <p className="text-xs">
                      <strong>Tel:</strong> {paciente.telefone}
                    </p>
                  )}
                  {paciente?.cpf && (
                    <p className="text-xs">
                      <strong>CPF:</strong> {paciente.cpf}
                    </p>
                  )}
                  {paciente?.cns && (
                    <p className="text-xs">
                      <strong>CNS:</strong> {formatCNS(paciente.cns)}
                    </p>
                  )}
                  <p className="text-xs">
                    <strong>Tipo:</strong> {badge.label}
                  </p>
                <p className="text-xs">
                  <strong>Origem:</strong> {(ag.origem as string) === 'externo' ? '🔗 Externo' : ag.origem}
                </p>
                {(ag as any).agendadoPorExterno && (
                  <p className="text-xs text-primary font-medium">
                    📋 Agendado por externo
                  </p>
                )}
                {lastAppt && (
                  <>
                    <hr className="my-1 border-border" />
                    <p className="text-xs font-semibold">Último atendimento:</p>
                    <p className="text-xs">
                      {new Date(lastAppt.data + "T12:00:00").toLocaleDateString("pt-BR")} —{" "}
                      {lastAppt.profissional}
                    </p>
                    {lastAppt.procedimentos && <p className="text-xs">📋 {lastAppt.procedimentos}</p>}
                    {lastAppt.queixa && <p className="text-xs">QP: {lastAppt.queixa.substring(0, 80)}</p>}
                  </>
                )}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          {canViewClinical && ag.pacienteId && <PassaporteClinico patientId={ag.pacienteId} professionalId={user.id} profession={user.profissao || ""} enabled onOpenChange={open => onOverlayChange?.(ag.id, open)} />}
          <p className="text-sm text-muted-foreground">{ag.profissionalNome}</p>
          {queuePosition&&<div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs" title="Estimativa dinâmica da fila de hoje deste profissional nesta unidade, não alterada pelos filtros. A prioridade clínica pode alterar a ordem."><span className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 py-1 text-primary font-semibold tabular-nums">{queuePosition.present}º de {queuePosition.presentTotal} presentes</span>{queuePosition.ready!==null&&<span className="rounded-md border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 px-2 py-1 font-semibold tabular-nums">{queuePosition.ready}º de {queuePosition.readyTotal} aptos</span>}<span className="text-[10px] text-muted-foreground">{queuePosition.partial?"Estimativa · dados a conferir":"Posição estimada"}</span></div>}
            {lastAppt && isProfissional && (
              <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                📋 Último: {new Date(lastAppt.data + "T12:00:00").toLocaleDateString("pt-BR")} —{" "}
                {lastAppt.queixa?.substring(0, 50) || lastAppt.procedimentos || "sem resumo"}
              </p>
            )}
            {ehPendenteOnline && <p className="text-xs text-warning mt-0.5">⏳ Aguardando aprovação</p>}
          </div>
          <ContactActionButton
            phone={paciente?.telefone}
            patientName={ag.pacienteNome}
            unitName={unidade?.nome}
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", badge.class)}>
            {badge.label}
          </span>
          {(() => {
            const dob = paciente?.dataNascimento as string | undefined;
            let idade: number | null = null;
            if (dob) {
              const iso = /^\d{4}-\d{2}-\d{2}/.test(dob)
                ? dob.slice(0, 10)
                : /^(\d{2})\/(\d{2})\/(\d{4})/.test(dob)
                  ? `${dob.slice(6, 10)}-${dob.slice(3, 5)}-${dob.slice(0, 2)}`
                  : null;
              if (iso) {
                const d = new Date(iso + "T12:00:00");
                if (!isNaN(d.getTime())) {
                  const now = new Date();
                  let a = now.getFullYear() - d.getFullYear();
                  const md = now.getMonth() - d.getMonth();
                  if (md < 0 || (md === 0 && now.getDate() < d.getDate())) a--;
                  idade = a;
                }
              }
            }
            return (
              <>
                {idade != null && idade >= 60 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-amber-500 text-white">PRIORIDADE IDOSO</span>
                )}
                {paciente?.isGestante && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-pink-500 text-white">PRIORIDADE GESTANTE</span>
                )}
                {paciente?.isPne && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-blue-500 text-white">PRIORIDADE PNE</span>
                )}
                {paciente?.isAutista && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-purple-500 text-white">PRIORIDADE TEA</span>
                )}
                <CondicaoBadges tipoCondicao={(paciente as any)?.tipo_condicao} mobilidade={(paciente as any)?.mobilidade} isAutista={paciente?.isAutista} />
              </>
            );
          })()}
          {queueViewInfo&&<FilaPriorityMarkers info={queueViewInfo} position={queueViewPosition} showLegal={queueViewPosition!==undefined} showRisk={queueViewPosition!==undefined}/>}
          {(() => {
            const riscoRaw = triageRisco;
            if (!riscoRaw) return null;
            const m = getManchesterBadgeStyle(riscoRaw);
            if (m.label === '—') return null;
            return (
              <span
                className={cn(
                  "text-xs px-2 py-0.5 rounded-full font-semibold border inline-flex items-center gap-1.5",
                  m.bg,
                  m.text,
                  m.pulse && "animate-pulse",
                )}
                style={{ borderColor: m.color }}
                title={`Classificação de risco: ${m.label}`}
              >
                <span
                  className="inline-block w-2 h-2 rounded-full"
                  style={{ backgroundColor: m.color }}
                />
                Risco {m.label}
              </span>
            );
          })()}
          <span
            className={cn(
              "text-xs px-2.5 py-1 rounded-full font-medium shrink-0",
             displayStatusClass || "bg-muted text-muted-foreground",
           )}
         >
           {displayStatusLabel || ag.status}
          </span>
          {diagnosticStatus && <span className="text-xs px-2 py-1 rounded-full font-medium border border-primary/20 text-primary bg-primary/5" title="Situação técnica do exame; não substitui o status assistencial">Exame: {getDiagnosticStatusLabel(diagnosticStatus)}</span>}
          {ag.googleEventId && (
            <span
              className={cn(
                "text-xs px-1.5 py-0.5 rounded font-medium",
                ag.syncStatus === "ok"
                  ? "bg-success/10 text-success"
                  : ag.syncStatus === "erro"
                    ? "bg-destructive/10 text-destructive"
                    : "bg-warning/10 text-warning",
              )}
            >
              📅
            </span>
          )}
        </div>

        <div className="flex gap-1 flex-wrap">
          <Button
            size="sm"
            variant="ghost"
            className="h-8 px-2 text-xs"
            onClick={() => onOpenDetalhe(ag)}
            title="Detalhes"
          >
            <Eye className="w-3.5 h-3.5" />
          </Button>
          {ag.data === today && !["cancelado", "concluido", "falta", "paciente_faltou"].includes(ag.status) && (
            <ChamarPacienteButton
              unidadeId={ag.unidadeId}
              pacienteNome={pacienteNomeResolved || ag.pacienteNome}
              profissionalNome={ag.profissionalNome}
              defaultLocal={salaChamadaPadrao}
              priorizarSalaPadrao={!!salaChamadaPadrao}
            />
          )}
          {onImprimirFicha && (
            <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-xs"
                  onClick={() => onImprimirFicha(ag)}
                  aria-label="Imprimir Ficha de Atendimento"
                >
                  <Printer className="w-3.5 h-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Imprimir Ficha de Atendimento</TooltipContent>
            </Tooltip>
            </TooltipProvider>
          )}
          {onImprimirComprovante && ag.status !== "cancelado" && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-xs gap-1.5"
              onClick={() => onImprimirComprovante(ag)}
              title={ag.customData?.sala_tipo === "aparelho_diagnostico" ? "Imprimir comprovante do exame com preparo" : "Imprimir Comprovante de Agendamento"}
              aria-label={ag.customData?.sala_tipo === "aparelho_diagnostico" ? "Imprimir comprovante do exame com preparo" : "Imprimir Comprovante de Agendamento"}
            >
              <Ticket className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{ag.customData?.sala_tipo === "aparelho_diagnostico" ? "Comprovante do exame" : "Comprovante"}</span>
            </Button>
          )}
          {/* Botão individual de aviso — MASTER e RECEPCAO */}
          {(user?.role === "master" || user?.role === "recepcao") && (
            <AgendaNotificacaoIndividual
              ag={ag}
              paciente={paciente}
              unidade={unidade}
            />
          )}
          {canEdit && !["cancelado", "concluido"].includes(ag.status) && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-xs"
              onClick={() => onOpenEdit(ag)}
              title="Editar"
            >
              <Pencil className="w-3.5 h-3.5" />
            </Button>
          )}

          {/* NOVO: aprovação inline */}
          {ehPendenteOnline && canAprovar && (
            <>
              <Button
                size="sm"
                className="h-8 px-2 bg-success text-success-foreground hover:bg-success/90"
                onClick={() => onAprovar(ag)}
                title="Aprovar"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2 border-destructive text-destructive hover:bg-destructive/10"
                onClick={() => onRejeitarInit(ag)}
                title="Rejeitar"
              >
                <XCircle className="w-3.5 h-3.5" />
              </Button>
            </>
          )}

          {isProfissional && (
            <>
              {(ag.status === "pendente" || ag.status === "confirmado") && ehHoje && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-3 text-xs cursor-not-allowed opacity-50"
                        disabled
                      >
                        ⏳ Aguardando chegada
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Aguardando confirmação de chegada pela recepção</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
              {(ag.status === "confirmado_chegada" || ag.status === "chegada_confirmada") && ehHoje && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 px-3 text-xs cursor-not-allowed opacity-50 border-warning text-warning"
                        disabled
                      >
                        🩺 Aguardando Triagem
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Aguardando liberação pela Triagem de Enfermagem</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
              {ag.status === "aguardando_triagem" && ehHoje && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 px-3 text-xs cursor-not-allowed opacity-50 border-warning text-warning"
                        disabled
                      >
                        🩺 Em triagem
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Aguardando técnico de enfermagem concluir a triagem</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
              {canStart && (
                <ActionButton
                  size="sm"
                  className="h-8 px-3 text-xs bg-success text-success-foreground hover:bg-success/90"
                  onClick={() => onIniciarAtendimento(ag)}
                  loadingText="Iniciando..."
                >
                  <Play className="w-3.5 h-3.5 mr-1" /> Iniciar atendimento
                </ActionButton>
              )}
              {isEmAtendimento && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-3 text-xs"
                  onClick={() => onContinuar(ag)}
                >
                  <Clock className="w-3.5 h-3.5 mr-1" /> Continuar
                </Button>
              )}
              {ag.status === "concluido" && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-3 text-xs"
                  onClick={() => onVerProntuario(ag)}
                >
                  ✅ Ver prontuário
                </Button>
              )}
              {(ag.status === "falta" || ag.status === "cancelado") && (
                <span className="text-xs text-muted-foreground px-2 py-1">
                  {ag.status === "falta" ? "Faltou" : "Cancelado"}
                </span>
              )}
              {isFuture && !["falta", "cancelado", "concluido"].includes(ag.status) && (
                <span className="text-xs text-muted-foreground px-2 py-1">
                  📅 Agendado para{" "}
                  {new Date(ag.data + "T12:00:00").toLocaleDateString("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                  })}
                </span>
              )}
            </>
          )}
          {canRetorno && ag.status === "concluido" && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-3 text-xs border-accent text-accent-foreground"
              onClick={() => onAbrirRetorno(ag)}
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1" /> Retorno
            </Button>
          )}
          {/* Master/Coordenador: Concluir Atendimento manualmente */}
          {(isMaster || (coordenadorPodeConcluir && user?.role === "coordenador") || (user?.role === "profissional" && ag.profissionalId === user?.id)) &&
            ag.status !== "cancelado" && ag.status !== "concluido" && !ehPendenteOnline && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-3 text-xs border-info text-info"
              title="Concluir atendimento (registrar procedimento e CID)"
              onClick={() => onConcluir({
                id: ag.id,
                pacienteNome: ag.pacienteNome,
                profissionalNome: ag.profissionalNome,
                profissionalId: ag.profissionalId,
                hora: ag.hora,
                iniciado_em: iniciadoEm ?? null,
              })}
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Concluir
            </Button>
          )}
          {/* Alerta de atendimento em aberto há muito tempo (Master) */}
          {isMaster && ag.status === "em_atendimento" && (() => {
            const ini = iniciadoEm;
            if (!ini) return null;
            const mins = Math.floor((Date.now() - new Date(ini).getTime()) / 60000);
            if (mins < alertaMinutosEmAtendimento) return null;
            return (
              <span
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold bg-destructive/10 text-destructive border border-destructive/30"
                title={`Em atendimento há ${mins} min sem finalização`}
              >
                🔴 {mins} min sem finalizar
              </span>
            );
          })()}
          {ag.status !== "cancelado" &&
            ag.status !== "concluido" &&
            !ehPendenteOnline &&
            (isMaster || isProfissional || user?.role === "recepcao" || canAgendaEdit) &&
            (() => {
              const visiveis = statusActions.filter(sa => {
                if (sa.key === "confirmado_chegada" && isArrivalAlreadyProcessed(ag.status)) return false;
                if (isProfissional) {
                  return sa.key === "falta" && ag.profissionalId === user?.id;
                }
                return true;
              });
              const chegada = visiveis.find(sa => sa.key === "confirmado_chegada");
              const falta = visiveis.find(sa => sa.key === "falta");
              const outras = visiveis.filter(sa => sa.key !== "confirmado_chegada" && sa.key !== "falta");
              return (
                <>
                  {chegada && (
                    <Button
                      size="sm"
                      className="h-9 px-3 gap-1.5 text-sm font-semibold bg-success text-success-foreground hover:bg-success/90"
                      onClick={() => onStatusChange(ag.id, chegada.key)}
                      disabled={ag.status === chegada.key}
                      title={chegada.label}
                    >
                      <chegada.icon className="w-4 h-4" /> Confirmar chegada
                    </Button>
                  )}
                  {falta && (
                    <Button
                      size="sm"
                      variant="outline"
                      className={cn("h-8 px-2 gap-1 text-xs border-destructive/40 text-destructive", ag.status === falta.key && falta.color)}
                      onClick={() => onStatusChange(ag.id, falta.key)}
                      disabled={ag.status === falta.key}
                      title={falta.label}
                    >
                      <falta.icon className="w-3.5 h-3.5" /> Faltou
                    </Button>
                  )}
                  {outras.length > 0 && (
                    <DropdownMenu onOpenChange={open => onOverlayChange?.(ag.id, open)}>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="outline" className="h-8 px-2 gap-1 text-xs" title="Mais ações">
                          <MoreHorizontal className="w-3.5 h-3.5" /> Mais ações
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {outras.map(sa => (
                          <DropdownMenuItem
                            key={sa.key}
                            disabled={ag.status === sa.key}
                            onSelect={() => onStatusChange(ag.id, sa.key)}
                            className="gap-2"
                          >
                            <sa.icon className="w-4 h-4" /> {sa.label}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </>
              );
            })()}
          {!isProfissional && ag.status !== "cancelado" && ag.status !== "concluido" && !ehPendenteOnline && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-2 text-xs border-destructive/50 text-destructive"
              title="Cancelar Agendamento"
              onClick={() => onCancelInit(ag)}
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          )}
          {canDelete && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-xs text-destructive"
              title="Excluir"
              onClick={() => onDeleteInit(ag)}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
    </React.Fragment>
  );
};

function shallowEqual(a: object | null | undefined, b: object | null | undefined): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key =>
    Object.prototype.hasOwnProperty.call(b, key) && Object.is(a[key], b[key]));
}

/** Compare every prop: permissions and callback changes must never be skipped.
 * Only small, derived display records tolerate new object identities. Clinical
 * source records (ag, paciente, user, lastAppt) retain React's identity comparison. */
function areAgendaItemCardPropsEqual(previous: AgendaItemCardProps, next: AgendaItemCardProps): boolean {
  const keys = Object.keys(previous) as (keyof AgendaItemCardProps)[];
  if (keys.length !== Object.keys(next).length) return false;
  return keys.every(key => {
    if (!Object.prototype.hasOwnProperty.call(next, key)) return false;
    const a = previous[key], b = next[key];
    if (Object.is(a, b)) return true;
    if (key === "tipoInfo" || key === "queuePosition") return shallowEqual(previous[key], next[key]);
    if (key === "queueViewInfo") {
      const left = previous.queueViewInfo, right = next.queueViewInfo;
      if (!left || !right || !shallowEqual(left.patient, right.patient)) return false;
      return shallowEqual({ ...left, patient: undefined }, { ...right, patient: undefined });
    }
    return false;
  });
}

export const AgendaItemCard = React.memo(AgendaItemCardBase, areAgendaItemCardPropsEqual);
export default AgendaItemCard;
