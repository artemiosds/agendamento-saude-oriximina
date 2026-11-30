import React from "react";
import type { TriageQueueItem as Agendamento } from "./triageTypes";
import type { QueueViewInfo } from "@/lib/queueViewFilter";
import { differenceInMinutes } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { ClipboardList, Clock, MoreVertical, Loader2, Play, FastForward, Trash2 } from "lucide-react";
import ChamarPacienteButton from "@/components/ChamarPacienteButton";
import CondicaoBadges from "@/components/CondicaoBadges";
import PlannedProcedureChips from "@/components/agenda/PlannedProcedureChips";
import FilaPriorityMarkers from "@/components/FilaPriorityMarkers";

const TriagemQueueCard = React.memo(({ 
  item, 
  onOpen, 
  onRelease, 
  onRemove,
  isOpening,
  isActioning,
  pacienteNomeResolvido,
  especialidade,
  posicaoEspecialidade,
  posicaoGeral,
  filtroAtivo,
  queueInfo,viewPosition,
}: { 
  item: Agendamento,
  especialidade: string,
  posicaoEspecialidade: number,
  posicaoGeral: number,
  filtroAtivo: boolean,
  queueInfo?:QueueViewInfo,
  viewPosition?:number,
  onOpen: (ag: Agendamento) => void,
  onRelease: (ag: Agendamento) => void,
  onRemove: (ag: Agendamento) => void,
  isOpening: boolean,
  isActioning: boolean,
  pacienteNomeResolvido: string
}) => {
  const waitMinutes = item.filaCriadoEm ? differenceInMinutes(new Date(), new Date(item.filaCriadoEm)) : NaN;
  const waitLabel = !Number.isFinite(waitMinutes)||waitMinutes<0 ? "—" : waitMinutes >= 60 ? `${Math.floor(waitMinutes / 60)}h ${waitMinutes % 60}min` : `${waitMinutes}min`;
  const espBadge = item.profissionalId
    ? item.profissionalNome.toUpperCase()
    : null;

  return (
    <Card className={`clinical-premium ${item.prioridadeLegal && item.prioridadeLegal.tier<3?"triage-priority-card":""}`}>
      <CardContent className="triage-card-layout p-0">
        <div className="clinical-record-rail triage-position-rail">
          <div className="text-center min-w-0 w-full">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Posição na fila</p>
            <p className="triage-position font-bold leading-tight tabular-nums">{String(filtroAtivo ? posicaoEspecialidade : posicaoGeral).padStart(3, '0')}</p>
            <p className="text-xs font-medium text-primary">{filtroAtivo ? especialidade : 'Fila geral'}</p>
            {filtroAtivo && <p className="mt-1 text-xs text-muted-foreground">{posicaoGeral}º na fila geral</p>}
          </div>
          <span className="clinical-dock-icon clinical-tone-blue" aria-hidden="true"><ClipboardList className="w-4 h-4"/></span>
        </div>
        <div className="min-w-0 p-3 space-y-2">
          {!filtroAtivo && <p className="mb-1 text-xs text-muted-foreground">{posicaoEspecialidade}º em {especialidade}</p>}
          <p className="font-semibold text-sm sm:text-base break-words [overflow-wrap:anywhere]">{pacienteNomeResolvido}</p>
          <p className="clinical-record-type text-xs font-semibold">{especialidade}</p>
          <PlannedProcedureChips items={item.procedimentosAgendados||[]}/>
          {queueInfo&&<FilaPriorityMarkers info={queueInfo} position={viewPosition} showLegal={viewPosition!==undefined||!item.prioridadeLegal||item.prioridadeLegal.tier===3}/> }
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
            {item.pacienteDataNascimento && item.pacienteIdade != null ? (
              <span className={`font-medium ${item.pacienteIdade >= 60 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
                Nasc.: {item.pacienteDataNascimento} • {item.pacienteIdade} anos
              </span>
            ) : (
              <Badge variant="destructive" className="text-[10px]">Idade não informada</Badge>
            )}
            {item.pacienteIdade != null && item.pacienteIdade >= 60 && (
              <Badge className="bg-amber-500 hover:bg-amber-500 text-white text-[10px] px-1.5 py-0">PRIORIDADE IDOSO</Badge>
            )}
            {item.pacienteIsGestante && (
              <Badge className="bg-pink-500 hover:bg-pink-500 text-white text-[10px] px-1.5 py-0">PRIORIDADE GESTANTE</Badge>
            )}
            {item.pacienteIsPne && (
              <Badge className="bg-blue-500 hover:bg-blue-500 text-white text-[10px] px-1.5 py-0">PRIORIDADE PNE</Badge>
            )}
            {item.pacienteIsAutista && (
              <Badge className="bg-purple-500 hover:bg-purple-500 text-white text-[10px] px-1.5 py-0">PRIORIDADE TEA</Badge>
            )}
            <CondicaoBadges tipoCondicao={item.pacienteTipoCondicao} mobilidade={item.pacienteMobilidade} isAutista={item.pacienteIsAutista} />
          </div>
          <div className="mt-0.5 flex flex-wrap gap-1">
            {espBadge && (
              <Badge variant="outline" className="border-primary/30 text-[10px] text-primary">
                {espBadge}
              </Badge>
            )}
            {item.cid && (
              <Badge variant="outline" className="text-[10px]">
                CID: {item.cid}
              </Badge>
            )}
            <Badge variant="outline" className="text-[10px]">
              {item.filaStatus === "chegada_confirmada" ? "Chegada confirmada" : "Triagem em andamento"}
            </Badge>
          </div>
        <div className="clinical-inset rounded-lg border p-2 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs"><div><p className="clinical-field-label text-[10px] uppercase font-semibold">Chegada</p><p className="font-semibold tabular-nums">{item.filaHoraChegada||"—"}</p></div><div><p className="clinical-field-label text-[10px] uppercase font-semibold">Horário previsto</p><p className="font-semibold tabular-nums">{item.hora||"—"}</p></div><div><p className="clinical-field-label text-[10px] uppercase font-semibold">Espera</p><p className="font-semibold tabular-nums flex items-center gap-1"><Clock className="w-3 h-3"/>{waitLabel}</p></div></div>
        <div className="flex flex-wrap items-center gap-2">
          {item.unidadeId && (
            <ChamarPacienteButton
              unidadeId={item.unidadeId}
              pacienteNome={pacienteNomeResolvido}
              defaultLocal="Sala de Triagem"
              buttonLabel="Chamar na TV"
              className="border border-[#2A6F97] bg-[#EAF3F8] text-[#1B4D6B] hover:bg-[#D8EAF4] hover:text-[#153F58] focus-visible:ring-[#2A6F97] dark:border-sky-400 dark:bg-slate-900 dark:text-sky-200 dark:hover:bg-slate-800 dark:hover:text-sky-100"
            />
          )}
          <Button 
            size="sm" 
            className="clinical-record-action clinical-action-main" 
            onClick={() => onOpen(item)}
            disabled={isOpening || isActioning}
          >
            {isOpening ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="mr-1 h-3.5 w-3.5" />
            )}
            {isOpening ? "Abrindo..." : "Iniciar triagem"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" size="icon" variant="outline" aria-label="Mais ações da triagem" disabled={isOpening||isActioning} className="h-9 w-9">{isActioning?<Loader2 className="w-4 h-4 animate-spin"/>:<MoreVertical className="w-4 h-4"/>}</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem disabled={isOpening||isActioning} onSelect={()=>onRelease(item)}><FastForward className="w-4 h-4 mr-2"/>Liberar sem triagem</DropdownMenuItem>
              <DropdownMenuSeparator/>
              <DropdownMenuItem disabled={isOpening||isActioning} className="text-destructive" onSelect={()=>onRemove(item)}><Trash2 className="w-4 h-4 mr-2"/>Excluir da triagem</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        </div>
      </CardContent>
    </Card>
  );
});


TriagemQueueCard.displayName = "TriagemQueueCard";
export default TriagemQueueCard;
