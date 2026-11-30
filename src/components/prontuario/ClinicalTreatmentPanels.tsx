import React, { memo } from "react";
import { useNavigate } from "react-router-dom";
import { Activity, Calendar, CalendarClock, CheckCircle, ClipboardList, Clock, Eraser, Eye, Link2, Loader2, MapPin, Pencil, Plus, Target, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn, todayLocalStr } from "@/lib/utils";
import type { ActiveCycle, ActivePTS, CycleSession } from "@/lib/clinicalTreatmentTypes";

export type ClinicalTreatmentAction = 'discharge' | 'createPts' | 'createCycle' | 'register' | 'schedule' | 'reschedule' | 'unschedule' | 'confirm' | 'clear' | 'linkPts';
type SharedProps = { onAction: (action: ClinicalTreatmentAction, session?: CycleSession) => void; funcionarios: { id: string; nome: string }[] };
type CycleProps = SharedProps & { sessaoCycle: ActiveCycle | null; sessaoCycleSessions: CycleSession[]; hasPts: boolean; canDischargeCycle: boolean; editId: string | null; confirmingSessionId: string | null; clearingCompletedSession: boolean; unidades: { id: string; nome: string }[]; loading: boolean };
type PtsProps = SharedProps & { sessaoPts: ActivePTS | null; cycleId: string | null; cyclePtsId: string | null; loading: boolean };
const Loading = () => <div role="status" className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-primary" /><span className="sr-only">Carregando</span></div>;

const sessionStatusLabels: Record<string, string> = {
  pendente_agendamento: "Ag. Agendamento",
  agendada: "Agendada",
  realizada: "Realizada",
  paciente_faltou: "Faltou",
  cancelada: "Cancelada",
  remarcada: "Remarcada",
};

export const ClinicalCyclePanel = memo(function ClinicalCyclePanel({ sessaoCycle, sessaoCycleSessions, hasPts, canDischargeCycle, editId, confirmingSessionId, clearingCompletedSession, unidades, funcionarios, onAction, loading }: CycleProps) {
  const navigate = useNavigate();
  if (loading) return <Loading />;
  return <>
    {/* 1. CICLO DE TRATAMENTO ATIVO */}
    <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between">
        <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Activity className="w-4 h-4 text-primary" /> Ciclo de Tratamento Ativo
        </h4>
        {sessaoCycle && (
          <div className="flex items-center gap-2">
            <Badge variant={['em_andamento', 'ativo'].includes(sessaoCycle.status) ? 'default' : sessaoCycle.status === 'concluido' ? 'secondary' : 'outline'} className="text-[10px] h-5">
              {['em_andamento', 'ativo'].includes(sessaoCycle.status) ? 'Em andamento' : sessaoCycle.status === 'concluido' ? 'Alta pendente' : sessaoCycle.status === 'finalizado_alta' ? 'Finalizado (Alta)' : sessaoCycle.status}
            </Badge>
            {canDischargeCycle && (['em_andamento', 'ativo'].includes(sessaoCycle.status) || (sessaoCycle.status === 'concluido' && sessaoCycle.total_sessions > 0 && sessaoCycle.sessions_done >= sessaoCycle.total_sessions)) && (
              <Button type="button" size="sm" variant="outline" className="h-7 text-xs border-destructive text-destructive" onClick={() => onAction('discharge')}>
                <CheckCircle className="w-3.5 h-3.5 mr-1" /> Dar Alta
              </Button>
            )}
          </div>
        )}
      </div>
      
      <div className="p-4 space-y-4">
        {sessaoCycle ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div className="flex items-start gap-2">
                <Activity className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Tratamento</span>
                  <strong className="text-foreground">{sessaoCycle.treatment_type}</strong>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Target className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Especialidade</span>
                  <strong className="text-foreground">{sessaoCycle.specialty || '—'}</strong>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <User className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Profissional</span>
                  <strong className="text-foreground">
                    {funcionarios.find(f => f.id === sessaoCycle.professional_id)?.nome || '—'}
                  </strong>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Unidade</span>
                  <strong className="text-foreground">
                    {unidades.find(u => u.id === sessaoCycle.unit_id)?.nome || '—'}
                  </strong>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Calendar className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Início</span>
                  <strong className="text-foreground">{new Date(sessaoCycle.start_date + 'T12:00:00').toLocaleDateString('pt-BR')}</strong>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Clock className="w-3.5 h-3.5 text-muted-foreground mt-0.5" />
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Previsão</span>
                  <strong className="text-foreground">{sessaoCycle.end_date_predicted ? new Date(sessaoCycle.end_date_predicted + 'T12:00:00').toLocaleDateString('pt-BR') : '—'}</strong>
                </div>
              </div>
            </div>

             <div className="pt-2 border-t space-y-2">
               <div className="flex justify-between text-xs items-center">
                 <span className="font-medium text-muted-foreground uppercase tracking-tight">Progresso do Ciclo</span>
                 <Badge variant="secondary" className="h-4 text-[10px]">{Math.round((sessaoCycle.sessions_done / sessaoCycle.total_sessions) * 100)}%</Badge>
               </div>
               <Progress value={(sessaoCycle.sessions_done / sessaoCycle.total_sessions) * 100} className="h-1.5" />
               <div className="flex justify-between text-[10px] text-muted-foreground">
                 <span>{sessaoCycle.sessions_done} realizadas</span>
                 <span>Total: {sessaoCycle.total_sessions} sessões</span>
               </div>
             </div>

             <div className="pt-2 space-y-2">
               <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest block mb-1">Sessões do ciclo</span>
               <div className="max-h-[300px] overflow-y-auto border rounded-lg divide-y bg-background">
                 {sessaoCycleSessions.map((s) => {
                   const isPendente = s.status === "pendente_agendamento";
                   const isAgendada = s.status === "agendada";
                   const isRealizada = s.status === "realizada";
                   const isFaltou = s.status === "paciente_faltou";
                   
                   const sessionStatusColors: Record<string, string> = {
                     pendente_agendamento: "bg-warning/10 text-warning",
                     agendada: "bg-info/10 text-info",
                     realizada: "bg-success/10 text-success",
                     paciente_faltou: "bg-destructive/10 text-destructive",
                     cancelada: "bg-muted text-muted-foreground",
                     remarcada: "bg-warning/10 text-warning",
                   };

                   return (
                     <div key={s.id} className="p-2.5 flex flex-col gap-1.5">
                       <div className="flex items-center gap-2">
                         <span className="text-xs font-mono font-bold text-primary w-8 shrink-0">
                           {s.session_number}/{s.total_sessions}
                         </span>
                         <div className="flex-1 min-w-0">
                           <p className="text-xs font-medium">
                             {s.scheduled_date ? new Date(s.scheduled_date + "T12:00:00").toLocaleDateString("pt-BR") : "Sem data"}
                             {isPendente && <span className="ml-1 text-[10px] text-warning opacity-80">· Pendente</span>}
                           </p>
                         </div>
                         <Badge className={cn("text-[9px] h-4 px-1.5 shrink-0", sessionStatusColors[s.status])}>
                           {sessionStatusLabels[s.status] || s.status}
                         </Badge>
                       </div>
                       
                       <div className="flex gap-1.5 flex-wrap">
                         {(isPendente || isAgendada) && sessaoCycle?.status === 'em_andamento' && (
                           <Button 
                             type="button" 
                             size="sm" 
                             variant="outline" 
                             className="h-6 text-[10px] px-2 border-primary text-primary hover:bg-primary/5"
                             onClick={() => {
                               onAction('schedule', s);
                             }}
                           >
                             <Calendar className="w-2.5 h-2.5 mr-1" /> Agendar
                           </Button>
                         )}
                         
                         {isAgendada && sessaoCycle?.status === 'em_andamento' && (
                           <>
                             <Button 
                               type="button" 
                               size="sm" 
                               variant="outline" 
                               className="h-6 text-[10px] px-2 border-warning text-warning hover:bg-warning/5"
                               onClick={() => onAction('reschedule', s)}
                             >
                               <CalendarClock className="w-2.5 h-2.5 mr-1" /> Remarcar
                             </Button>
                             <Button 
                               type="button" 
                               size="sm" 
                               variant="outline" 
                               className="h-6 text-[10px] px-2 border-destructive text-destructive hover:bg-destructive/5"
                               onClick={() => onAction('unschedule', s)}
                             >
                               <X className="w-2.5 h-2.5 mr-1" /> Desmarcar
                             </Button>
                             {s.scheduled_date === todayLocalStr() && (
                               <Button 
                                 type="button" 
                                 size="sm" 
                                 variant="default" 
                                 className="h-6 text-[10px] px-2 bg-success hover:bg-success/90"
                                 onClick={() => onAction('confirm', s)}
                                 disabled={confirmingSessionId === s.id}
                               >
                                 {confirmingSessionId === s.id ? <Loader2 className="w-2.5 h-2.5 animate-spin mr-1" /> : <CheckCircle className="w-2.5 h-2.5 mr-1" />}
                                 Confirmar
                               </Button>
                             )}
                           </>
                         )}

                         {isRealizada && (
                           <Button 
                             type="button" 
                             size="sm" 
                             variant="outline" 
                             className="h-6 text-[10px] px-2"
                             onClick={() => onAction('clear', s)}
                             disabled={clearingCompletedSession}
                           >
                             <Eraser className="w-2.5 h-2.5 mr-1" /> Limpar
                           </Button>
                         )}
                       </div>
                     </div>
                   );
                 })}
               </div>
             </div>

            {(() => {
              const nextSession = sessaoCycleSessions.find(s => s.status === 'agendada' && s.scheduled_date >= todayLocalStr());
              const waitingSchedule = sessaoCycleSessions.filter(s => s.status === 'pendente_agendamento' || !s.appointment_id).length;
              
              if (!nextSession && waitingSchedule === 0) return null;
              
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                  {nextSession && (
                    <div className="bg-primary/5 rounded-lg p-2 border border-primary/10">
                      <span className="text-[9px] text-primary uppercase font-bold tracking-widest block">Próxima Sessão</span>
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-xs font-semibold">{new Date(nextSession.scheduled_date + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                        <span className="text-[10px] text-muted-foreground font-mono">#{nextSession.session_number}</span>
                      </div>
                    </div>
                  )}
                  {waitingSchedule > 0 && (
                    <div className="bg-amber-500/5 rounded-lg p-2 border border-amber-500/10">
                      <span className="text-[9px] text-amber-600 uppercase font-bold tracking-widest block">Aguardando Agenda</span>
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-xs font-semibold">{waitingSchedule} sessões</span>
                        <span className="text-[10px] text-muted-foreground">Pendente</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex flex-wrap gap-2 pt-2 border-t">
              <Button 
                type="button"
                variant="outline" 
                size="sm" 
                className="h-8 text-xs gap-1.5"
                onClick={() => navigate(`/painel/tratamentos?cycleId=${sessaoCycle.id}`)}
              >
                <Eye className="w-3 h-3" /> Detalhes
              </Button>
              <Button 
                type="button"
                variant="default" 
                size="sm" 
                className="h-8 text-xs gap-1.5 gradient-primary"
                onClick={() => onAction('register')}
              >
                <CheckCircle className="w-3 h-3" /> Registrar sessão
              </Button>
              <Button 
                type="button"
                variant="outline" 
                size="sm" 
                className="h-8 text-xs gap-1.5"
                onClick={() => navigate(`/painel/tratamentos?cycleId=${sessaoCycle.id}&action=schedule`)}
              >
                <Calendar className="w-3 h-3" /> Agendar
              </Button>
              {!hasPts && (
                <Button 
                  type="button"
                  variant="outline" 
                  size="sm" 
                  className="h-8 text-xs gap-1.5 border-purple-200 text-purple-600 hover:bg-purple-50"
                  onClick={() => onAction('createPts')}
                >
                  <Link2 className="w-3 h-3" /> Vincular PTS
                </Button>
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-6 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
              <Activity className="w-5 h-5 text-muted-foreground/60" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">{editId ? 'Nenhum ciclo/PTS vinculado a este prontuário.' : 'Nenhum ciclo de tratamento ativo.'}</p>
              <p className="text-xs text-muted-foreground max-w-[280px]">{editId ? 'Este registro não possui ciclo compatível com o profissional e especialidade do prontuário.' : 'Crie um ciclo para acompanhar o progresso terapêutico.'}</p>
            </div>
            {!editId && (
              <Button type="button" variant="default" size="sm" className="gradient-primary h-8" onClick={() => onAction('createCycle')}>
                <Plus className="w-3.5 h-3.5 mr-1" /> Criar ciclo
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  </>;
});

export const ClinicalPtsPanel = memo(function ClinicalPtsPanel({ sessaoPts, cycleId, cyclePtsId, funcionarios, onAction, loading }: PtsProps) {
  const navigate = useNavigate();
  if (loading) return <Loading />;
  return <>
    {/* 2. PTS VINCULADO */}
    <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between">
        <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-primary" /> PTS Vinculado
        </h4>
        {sessaoPts && (
          <Badge variant="outline" className={cn(
            "text-[10px] h-5",
            sessaoPts.status === 'ativo' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-muted text-muted-foreground border-border'
          )}>
            {sessaoPts.status === 'ativo' ? 'Ativo' : sessaoPts.status}
          </Badge>
        )}
      </div>

      <div className="p-4 space-y-4">
        {sessaoPts ? (
          <>
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {sessaoPts.especialidades_envolvidas.map(e => (
                  <Badge key={e} variant="secondary" className="text-[10px] h-5 px-2 bg-primary/5 text-primary border-primary/10 hover:bg-primary/10">{e}</Badge>
                ))}
              </div>

              <div className="space-y-1">
                <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest block">Diagnóstico Funcional</span>
                <p className="text-sm text-foreground leading-relaxed line-clamp-2">{sessaoPts.diagnostico_funcional}</p>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest block">Objetivos Terapêuticos</span>
                <p className="text-sm text-foreground leading-relaxed line-clamp-2">{sessaoPts.objetivos_terapeuticos}</p>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <div className="rounded-lg p-2.5 border bg-primary/5 border-primary/10">
                  <div className="flex items-center gap-2 mb-1">
                    <Target className="w-3 h-3 text-primary" />
                    <span className="text-[10px] font-bold text-primary uppercase tracking-widest">Metas de Curto Prazo</span>
                  </div>
                  <p className="text-xs text-foreground line-clamp-2">{sessaoPts.metas_curto_prazo || 'Não informada'}</p>
                </div>
                <div className="rounded-lg p-2.5 border bg-muted/30 border-border">
                  <div className="flex items-center gap-2 mb-1">
                    <ClipboardList className="w-3 h-3 text-muted-foreground" />
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Metas Médio/Longo Prazo</span>
                  </div>
                  <p className="text-xs text-foreground line-clamp-2">{sessaoPts.metas_medio_prazo || sessaoPts.metas_longo_prazo || 'Não informada'}</p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 text-[10px] text-muted-foreground border-t">
                <span className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> {new Date(sessaoPts.created_at).toLocaleDateString('pt-BR')}
                </span>
                <span className="flex items-center gap-1">
                  <User className="w-3 h-3" /> {funcionarios.find(f => f.id === sessaoPts.professional_id)?.nome || '—'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t">
              <Button 
                type="button"
                variant="outline" 
                size="sm" 
                className="h-8 text-xs gap-1.5"
                onClick={() => navigate(`/painel/pts?id=${sessaoPts.id}`)}
              >
                <Eye className="w-3 h-3" /> Ver PTS
              </Button>
              <Button 
                type="button"
                variant="outline" 
                size="sm" 
                className="h-8 text-xs gap-1.5"
                onClick={() => navigate(`/painel/pts?id=${sessaoPts.id}&edit=true`)}
              >
                <Pencil className="w-3 h-3" /> Editar
              </Button>
              {!cyclePtsId && cycleId && (
                <Button 
                  type="button"
                  variant="outline" 
                  size="sm" 
                  className="h-8 text-xs gap-1.5 border-primary/20 text-primary hover:bg-primary/5"
                  onClick={() => onAction('linkPts')}
                >
                  <Link2 className="w-3 h-3" /> Vincular ao Ciclo
                </Button>
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-6 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
              <ClipboardList className="w-5 h-5 text-muted-foreground/60" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">PTS não cadastrado.</p>
              <p className="text-xs text-muted-foreground max-w-[280px]">Crie um Projeto Terapêutico Singular para registrar objetivos e metas.</p>
            </div>
            <Button type="button" variant="default" size="sm" className="gradient-primary h-8" onClick={() => onAction('createPts')}>
              <Plus className="w-3.5 h-3.5 mr-1" /> Criar PTS
            </Button>
          </div>
        )}
      </div>
    </div>
  </>;
});
