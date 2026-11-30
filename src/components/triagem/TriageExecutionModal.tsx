import React, { useState, useMemo, useCallback, useEffect, useRef, useDeferredValue } from "react";
import type { TriageQueueItem as Agendamento, TriagePatientInfo as Paciente, TriagemForm } from "./triageTypes";
import type { ExameAgendado } from "@/lib/agendamentoSigtap";
import { useAuth } from "@/contexts/AuthContext";
import { useAgendamentos } from "@/contexts/AgendamentosContext";
import { useFila } from "@/contexts/FilaContext";
import { useCustomFields } from "@/hooks/useCustomFields";
import { saveCareTriageDraft, completeCareTriage } from "@/services/careFlowService";
import { supabase } from "@/integrations/supabase/client";
import { getTriageVitalAlerts, sanitizeVitalInput, validateTriageVitals } from "@/lib/triageVitals";
import { getTriagePendingFields } from "@/lib/triagePending";
import { MANCHESTER_LEVELS } from "@/lib/manchesterProtocol";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogAction, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { HeartPulse, Activity, Thermometer, Droplet, Ruler, Weight, Wind, Calculator, Loader2, Save, X, Clock, FastForward, CheckCircle, ClipboardList } from "lucide-react";
import { toast } from "sonner";
import PlannedProcedureChips from "@/components/agenda/PlannedProcedureChips";
import CustomFieldsRenderer from "@/components/CustomFieldsRenderer";
import ChamarPacienteButton from "@/components/ChamarPacienteButton";
import MedicamentoBusca from "./MedicamentoBusca";
import AlergiaBusca from "./AlergiaBusca";

// Stable subtrees do not reconcile medication searches, custom fields or TV
// controls when a vital field changes.
const TriageMedicationSearch = React.memo(MedicamentoBusca);
const TriageAllergySearch = React.memo(AlergiaBusca);
const TriageCustomFields = React.memo(CustomFieldsRenderer);
const TriageCallButton = React.memo(ChamarPacienteButton);

const VERSAO_FLUXO_TRIAGEM = "triagem-atomica-20261023-v2";
// Text is owned by the isolated editor, with no delayed write to lose on save.
const LightTextarea = React.memo(function LightTextarea({value,onCommit,...rest}:
  Omit<React.ComponentProps<typeof Textarea>, "value" | "onChange"> & {value:string;onCommit:(value:string)=>void}) {
  return <Textarea {...rest} value={value} onChange={event=>onCommit(event.target.value)}/>;
});

const COMORBIDADES_COMUNS = [
  "Hipertensão",
  "Diabetes",
  "Cardiopatia",
  "Asma",
  "DPOC",
  "Obesidade",
  "Dislipidemia",
  "Hipotireoidismo",
  "Hipertireoidismo",
  "Insuficiência Renal",
  "Hepatopatia",
  "Câncer",
  "Depressão",
  "Ansiedade",
  "TEA",
  "TDAH",
  "AVC prévio",
  "IAM prévio",
];

const ChecklistGrid = React.memo(function ChecklistGrid({
  options,
  selected,
  onToggle,
  textClass,
  spanClass,
}: {
  options: readonly string[];
  selected: string[];
  onToggle: (v: string) => void;
  textClass: string;
  spanClass: string;
}) {
  return (
    <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
      {options.map((s) => {
        const checked = selected.includes(s);
        return (
          <label
            key={s}
            className={`flex items-center gap-2 rounded-md border px-2 py-1.5 ${textClass} cursor-pointer transition-colors ${
              checked ? "border-primary bg-primary/5 text-primary" : "border-border hover:bg-muted/50"
            }`}
          >
            <input
              type="checkbox"
              className="h-3.5 w-3.5 accent-primary"
              checked={checked}
              onChange={() => onToggle(s)}
            />
            <span className={spanClass}>{s}</span>
          </label>
        );
      })}
    </div>
  );
});

const SINTOMAS_ACOLHIMENTO = [
  "alucinação", "delírios", "labilidade emocional", "embotamento afetivo", 
  "pensamento e fala alterada", "aparência alterada", "tristeza", "medo", 
  "ansiedade", "nervosismo", "falta de prazer", "perda de interesse", 
  "insônia ou sono alterado", "culpa", "agressividade", "raiva", 
  "pensamentos negativos", "autoagressão", "choro", "dificuldades em tomar decisões", 
  "baixa autoestima", "alteração do apetite", "preocupação", "tremor", 
  "falta de ar", "dor de cabeça", "tontura", "palpitação", 
  "desconforto abdominal", "cansaço", "inquietação", "angústia", 
  "irritabilidade", "memória alterada", "atenção e concentração alterada", 
  "orientação alterada de tempo e espaço", "presença de pensamento de morte"
];

interface TriageExecutionModalProps {
  selectedItem: Agendamento;
  pacienteInfo: Paciente | null;
  procedimentosAgendados: ExameAgendado[];
  resolvePaciente: (id: string, nome: string) => string;
  onClose: () => void;
  onCompleted: (item: Agendamento, prepareNext: boolean) => void;
}

const TriageExecutionModal = React.memo(function TriageExecutionModal({selectedItem,pacienteInfo,procedimentosAgendados,resolvePaciente,onClose,onCompleted}: TriageExecutionModalProps) {
  const { user } = useAuth();
  const { applyCareFlowAgendamentoUpdate, refreshAgendamentos } = useAgendamentos();
  const { refreshFila } = useFila();
  const { resolved: customConfig } = useCustomFields('triagem', user?.unidadeId);
  const [customData, setCustomData] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [loadingPreviousTriage, setLoadingPreviousTriage] = useState(false);
  const [previousTriageDate, setPreviousTriageDate] = useState<string | null>(null);
  const [confirmStableRoutine, setConfirmStableRoutine] = useState(false);
  const activeTriageIdRef = useRef<string | null>(selectedItem.id);
  const [form, setForm] = useState<TriagemForm>({
    peso: "",
    altura: "",
    pressaoArterial: "",
    temperatura: "",
    frequenciaCardiaca: "",
    saturacaoOxigenio: "",
    glicemia: "",
    dor: 0,
    classificacaoRisco: "",
    queixaPrincipal: pacienteInfo?.descricaoClinica || selectedItem.observacoes || "",
    historicoQueixa: "",
    alergias: [],
    medicamentos: [],
    comorbidades: [],
    sintomas30Dias: [],
    observacoes: "",
  });

  const toggleSintoma = useCallback((s: string) => {
    setForm((p) => ({
      ...p,
      sintomas30Dias: p.sintomas30Dias.includes(s)
        ? p.sintomas30Dias.filter((x) => x !== s)
        : [...p.sintomas30Dias, s],
    }));
  }, []);
  const toggleComorbidade = useCallback((c: string) => {
    setForm((p) => ({
      ...p,
      comorbidades: p.comorbidades.includes(c)
        ? p.comorbidades.filter((x) => x !== c)
        : [...p.comorbidades, c],
    }));
  }, []);

  const addAllergy = useCallback((value: string) => setForm(current => current.alergias.includes(value) ? current : {...current,alergias:[...current.alergias,value]}), []);
  const addMedication = useCallback((value: string) => setForm(current => current.medicamentos.includes(value) ? current : {...current,medicamentos:[...current.medicamentos,value]}), []);
  const changeCustomField = useCallback((field: string, value: unknown) => setCustomData(current => ({...current,[field]:value})), []);

  // Only measurements enter deferred validation; narrative edits and checklists
  // do not restart biometrics or clinical alerts.
  const vitals = useMemo(() => ({
    peso:form.peso, altura:form.altura, pressaoArterial:form.pressaoArterial,
    temperatura:form.temperatura, frequenciaCardiaca:form.frequenciaCardiaca,
    saturacaoOxigenio:form.saturacaoOxigenio, glicemia:form.glicemia,
  }), [form.peso,form.altura,form.pressaoArterial,form.temperatura,form.frequenciaCardiaca,form.saturacaoOxigenio,form.glicemia]);
  const deferredVitals = useDeferredValue(vitals);
  const vitalValidation = useMemo(() => validateTriageVitals(deferredVitals), [deferredVitals]);
  const vitalAlerts = useMemo(() => getTriageVitalAlerts(deferredVitals), [deferredVitals]);
  const normalizarAlturaCm = (value: string) => validateTriageVitals({ ...form, altura: value }).values.altura;
  const calcularImcTriagem = (peso: string, altura: string) => {
    const result = validateTriageVitals({ ...form, peso, altura });
    return result.errors.peso || result.errors.altura || result.errors.imc ? null : result.values.imc;
  };

  const imc = useMemo(() => {
    const value = vitalValidation.errors.peso || vitalValidation.errors.altura || vitalValidation.errors.imc ? null : vitalValidation.values.imc;
    if (value == null) return null;
    let label = "";
    if (value < 18.5) label = "Abaixo do peso";
    else if (value < 24.9) label = "Peso normal";
    else if (value < 29.9) label = "Sobrepeso";
    else if (value < 34.9) label = "Obesidade Grau I";
    else if (value < 39.9) label = "Obesidade Grau II";
    else label = "Obesidade Grau III";
    return { value: value.toFixed(2), label };
  }, [vitalValidation]);

  const puxarDadosAnteriores = useCallback(async (itemArg?: Agendamento, silent = false) => {
    const target = itemArg || selectedItem;
    if (!target || loadingPreviousTriage) return;
    setLoadingPreviousTriage(true);
    try {
      // Busca somente quando solicitado, limitado ao mesmo paciente e unidade.
      const { data: agendamentosAnteriores, error: agError } = await supabase
        .from('agendamentos')
        .select('id')
        .eq('paciente_id', target.pacienteId)
        .eq('unidade_id', target.unidadeId)
        .limit(300);
      if (agError) throw agError;
      const ids = (agendamentosAnteriores || []).map((item: { id: string }) => item.id);
      if (!ids.length) {
        if (!silent) toast.info('Não há triagem anterior registrada nesta unidade.');
        return;
      }
      const { data, error } = await supabase
        .from('triage_records')
        .select('alergias,medicamentos,custom_data,confirmado_em,criado_em')
        .in('agendamento_id', ids)
        .not('confirmado_em', 'is', null)
        .order('confirmado_em', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        if (!silent) toast.info('Não há triagem anterior concluída nesta unidade.');
        return;
      }
      // Se o profissional já trocou de paciente, descarta o resultado.
      if (activeTriageIdRef.current !== target.id) return;
      const list = (value: unknown): string[] => Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string' && !!item.trim())
        : [];
      const historicalComorbidities = list((data.custom_data as Record<string, unknown> | null)?.comorbidades);
      setForm(current => ({
        ...current,
        alergias: current.alergias.length ? current.alergias : list(data.alergias),
        medicamentos: current.medicamentos.length ? current.medicamentos : list(data.medicamentos),
        comorbidades: current.comorbidades.length ? current.comorbidades : historicalComorbidities,
      }));
      setPreviousTriageDate(data.confirmado_em || data.criado_em || null);
      if (!silent) toast.success('Dados anteriores carregados nos campos vazios. Confira e confirme com o paciente.');
    } catch (error) {
      console.error('Erro ao buscar triagem anterior:', error);
      if (!silent) toast.error('Não foi possível consultar a triagem anterior.');
    } finally {
      setLoadingPreviousTriage(false);
    }
  }, [selectedItem, loadingPreviousTriage]);

  // One history read per mounted encounter; discard late results after close.
  useEffect(() => {
    activeTriageIdRef.current = selectedItem.id;
    void puxarDadosAnteriores(selectedItem, true);
    return () => { activeTriageIdRef.current = null; };
    // The keyed modal owns one encounter. Manual imports use the current handler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pendingFields = useMemo(() => getTriagePendingFields(form), [form.pressaoArterial, form.peso, form.temperatura, form.saturacaoOxigenio, form.queixaPrincipal, form.classificacaoRisco]);

  const salvarRascunho = async () => {
    if (!selectedItem || saving || savingRef.current) return;
    const vitalValidation = validateTriageVitals(form);
    if (!vitalValidation.valid) { toast.error(Object.values(vitalValidation.errors)[0]); return; }
    savingRef.current = true;
    setSaving(true);
    try {
      const triagePayload: any = {
        agendamento_id: selectedItem.id,
        paciente_id_esperado: selectedItem.pacienteId,
        tecnico_id: user?.id || "",
        ...vitalValidation.values,
        pressao_arterial: form.pressaoArterial || null,
        alergias: form.alergias,
        medicamentos: form.medicamentos,
        queixa: form.queixaPrincipal || null,
        classificacao_risco: form.classificacaoRisco || '',
        observacoes: form.observacoes || '',
        custom_data: { ...customData, comorbidades: form.comorbidades, historico_queixa: form.historicoQueixa, sintomas_30_dias: form.sintomas30Dias },
        iniciado_em: new Date().toISOString(),
      };

      await saveCareTriageDraft(selectedItem.id, user?.id || '', triagePayload);
      if (activeTriageIdRef.current !== selectedItem.id) return;
      toast.success("Rascunho da triagem salvo!");
    } catch (error) {
      console.error("Erro ao salvar rascunho:", error);
      toast.error(error instanceof Error ? error.message : "Erro ao salvar rascunho da triagem.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const confirmarTriagem = async (encaminharEnfermagem: boolean, chamarProximo = false) => {
    if (!selectedItem || saving || savingRef.current) return;
    const vitalValidation = validateTriageVitals(form);
    if (!vitalValidation.valid) { toast.error(Object.values(vitalValidation.errors)[0]); return; }
    savingRef.current = true;
    setSaving(true);
    const etapa = "transacao_triagem";

    try {
      const triagePayload: any = {
        agendamento_id: selectedItem.id,
        paciente_id_esperado: selectedItem.pacienteId,
        tecnico_id: user?.id || "",
        ...vitalValidation.values,
        pressao_arterial: form.pressaoArterial || null,
        alergias: form.alergias,
        medicamentos: form.medicamentos,
        queixa: form.queixaPrincipal || null,
        classificacao_risco: form.classificacaoRisco || '',
        observacoes: form.observacoes || '',
        custom_data: { ...customData, comorbidades: form.comorbidades, historico_queixa: form.historicoQueixa, sintomas_30_dias: form.sintomas30Dias },
        confirmado_em: new Date().toISOString(),
      };

      const result = await completeCareTriage(selectedItem.id, user?.id || '', triagePayload, encaminharEnfermagem);
      if (activeTriageIdRef.current !== selectedItem.id) {
        void Promise.allSettled([refreshFila(), refreshAgendamentos()]);
        return;
      }
      applyCareFlowAgendamentoUpdate(result.agendamento);
      if (result.already_processed) toast.info('Esta triagem já foi concluída por outro terminal. A fila foi atualizada.');
      else toast.success(encaminharEnfermagem ? 'Encaminhado para enfermagem!' : 'Encaminhado diretamente!');
      onCompleted(selectedItem, chamarProximo && !result.already_processed);

      // Atualiza caches ao final
      void Promise.allSettled([refreshFila(), refreshAgendamentos()]);
    } catch (error) {
      console.error("Erro ao finalizar triagem:", error);
      const rawCode = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      const errorCode = /^[a-zA-Z0-9_-]{1,32}$/.test(rawCode) ? rawCode : null;
      void Promise.resolve(supabase.from("action_logs").insert({
        acao: "falha_finalizar_triagem",
        modulo: "triagem",
        entidade: "agendamento",
        entidade_id: selectedItem.id,
        user_id: user?.id || "",
        user_nome: user?.nome || "",
        role: user?.role || "",
        unidade_id: user?.unidadeId || "",
        status: "erro",
        error_code: errorCode,
        error_message: `Falha em ${etapa}`,
        detalhes: {
          etapa,
          versao_fluxo: VERSAO_FLUXO_TRIAGEM,
          encaminhamento: encaminharEnfermagem ? "enfermagem" : "direto",
          valores_triagem: {
            peso: form.peso || null,
            altura_informada: form.altura || null,
            altura_cm_normalizada: normalizarAlturaCm(form.altura),
            imc_calculado: calcularImcTriagem(form.peso, form.altura),
            temperatura: form.temperatura || null,
            frequencia_cardiaca: form.frequenciaCardiaca || null,
            saturacao_oxigenio: form.saturacaoOxigenio || null,
            glicemia: form.glicemia || null,
          },
        },
      })).then(({ error: logError }) => {
        if (logError) console.error("Erro ao registrar falha da triagem:", logError);
      }).catch((logError) => console.error("Erro ao registrar falha da triagem:", logError));
      toast.error(error instanceof Error ? error.message : "Não foi possível concluir a triagem. Confira a ficha e tente novamente.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const espLabel = useMemo(() => {
    return selectedItem?.profissionalId ? `Especialidade: ${selectedItem.profissionalNome}` : "";
  }, [selectedItem]);

  return <>
      <Dialog open onOpenChange={(open) => { if (!open && !savingRef.current) onClose(); }}>
        <DialogContent reducedEffects className="clinical-performance triage-premium-form shadow-sm max-h-[90dvh] w-[96vw] max-w-3xl overflow-y-auto">
          <DialogHeader className="clinical-hub-hero flex flex-col gap-2 pr-8 space-y-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <p className="clinical-hub-eyebrow">Ficha de triagem</p><DialogTitle className="clinical-hub-name font-display break-words">{selectedItem?resolvePaciente(selectedItem.pacienteId,selectedItem.pacienteNome):"Paciente"}</DialogTitle>
              {selectedItem&&<PlannedProcedureChips items={procedimentosAgendados}/> }
            </div>
            {selectedItem?.unidadeId && (
              <TriageCallButton
                unidadeId={selectedItem.unidadeId}
                pacienteNome={resolvePaciente(selectedItem.pacienteId, selectedItem.pacienteNome)}
                profissionalNome={selectedItem.profissionalNome}
                defaultLocal="Sala de Triagem"
                buttonLabel="Chamar Paciente"
                className="shrink-0 border border-[#2A6F97] bg-[#EAF3F8] text-[#1B4D6B] hover:bg-[#D8EAF4] hover:text-[#153F58] focus-visible:ring-[#2A6F97] dark:border-sky-400 dark:bg-slate-900 dark:text-sky-200 dark:hover:bg-slate-800 dark:hover:text-sky-100"
              />
            )}
          </DialogHeader>
          {(pacienteInfo || selectedItem) && (
            <div className="space-y-2">
              {espLabel && (
                <div className="rounded-lg border-2 border-primary/30 bg-primary/5 p-3">
                  <p className="text-xs text-muted-foreground">Especialidade Destino</p>
                  <p className="text-lg font-bold text-primary">{espLabel}</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/50 p-3 text-xs sm:grid-cols-3">
                {(pacienteInfo?.cid || selectedItem?.cid) && (
                  <span>
                    CID: <strong>{pacienteInfo?.cid || selectedItem?.cid}</strong>
                  </span>
                )}
                {pacienteInfo?.diagnostico_resumido && (
                  <span>
                    Diagnóstico: <strong>{pacienteInfo.diagnostico_resumido}</strong>
                  </span>
                )}
              </div>
              {pacienteInfo?.justificativa && (
                <p className="text-xs">
                  <strong>Justificativa:</strong> {pacienteInfo.justificativa}
                </p>
              )}
            </div>
          )}
          <div className="space-y-4">
            <h3 className="triage-section-title"><HeartPulse className="w-4 h-4"/>1. Sinais Vitais e Biometria</h3>
            <div className="triage-vital-grid grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div>
                <Label className="flex items-center gap-1.5"><Weight className="w-4 h-4 text-primary shrink-0"/>Peso (kg)</Label>
                <Input aria-label="Peso (kg)" type="text" inputMode="decimal" min="0.5" max="400" step="0.01" aria-invalid={!!vitalValidation.errors.peso} value={form.peso} onChange={(e) => setForm((p) => ({ ...p, peso: sanitizeVitalInput(e.target.value) }))} placeholder="70.5" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Ruler className="w-4 h-4 text-primary shrink-0"/>Altura (cm ou m)</Label>
                <Input aria-label="Altura (cm ou m)" type="text" inputMode="decimal" min="0.2" max="260" step="0.01" aria-invalid={!!vitalValidation.errors.altura} value={form.altura} onChange={(e) => setForm((p) => ({ ...p, altura: sanitizeVitalInput(e.target.value) }))} placeholder="170 ou 1.70" />
                <p className="mt-1 text-[10px] text-muted-foreground">Aceita 156 cm ou 1,56 m; o sistema normaliza automaticamente.</p>
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Calculator className="w-4 h-4 text-primary shrink-0"/>IMC</Label>
                <div className="mt-1 rounded-lg bg-muted p-2 text-sm">
                  {imc ? (
                    <span className="font-semibold">
                      {imc.value}  <span className="text-muted-foreground">{imc.label}</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Informe peso e altura</span>
                  )}
                </div>
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><HeartPulse className="w-4 h-4 text-primary shrink-0"/>Pressão Arterial</Label>
                <Input aria-label="Pressão Arterial" value={form.pressaoArterial} onChange={(e) => setForm((p) => ({ ...p, pressaoArterial: e.target.value }))} placeholder="120/80" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Thermometer className="w-4 h-4 text-primary shrink-0"/>Temperatura (°C)</Label>
                <Input aria-label="Temperatura (°C)" type="number" step="0.1" min="0" max="60" value={form.temperatura} onChange={(e) => setForm((p) => ({ ...p, temperatura: e.target.value }))} placeholder="36.5" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Activity className="w-4 h-4 text-primary shrink-0"/>FC (bpm)</Label>
                <Input aria-label="FC (bpm)" type="number" min="0" max="350" step="1" value={form.frequenciaCardiaca} onChange={(e) => setForm((p) => ({ ...p, frequenciaCardiaca: e.target.value }))} placeholder="72" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Wind className="w-4 h-4 text-primary shrink-0"/>SatO2 (%)</Label>
                <Input aria-label="SatO2 (%)" type="number" min="0" max="100" step="1" value={form.saturacaoOxigenio} onChange={(e) => setForm((p) => ({ ...p, saturacaoOxigenio: e.target.value }))} placeholder="98" />
              </div>
              <div>
                <Label className="flex items-center gap-1.5"><Droplet className="w-4 h-4 text-primary shrink-0"/>Glicemia (mg/dL)</Label>
                <Input aria-label="Glicemia (mg/dL)" type="number" step="0.01" min="0" max="9999.99" value={form.glicemia} onChange={(e) => setForm((p) => ({ ...p, glicemia: e.target.value }))} placeholder="Opcional" />
              </div>
            </div>
            {!vitalValidation.valid && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{Object.values(vitalValidation.errors).map(message => <p key={message}>{message}</p>)}</div>}
            {vitalAlerts.length > 0 && (
              <div role="status" aria-live="polite" className="space-y-2">
                {vitalAlerts.map((alert, index) => (
                  <div key={`${alert.field}-${index}`} className={`rounded-lg border p-3 text-sm ${alert.level === 'urgent' ? 'border-destructive/50 bg-destructive/10 text-destructive' : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'}`}>
                    <p className="font-semibold">{alert.level === 'urgent' ? 'Atenção clínica prioritária' : 'Atenção aos sinais vitais'}</p>
                    <p>{alert.message}</p>
                  </div>
                ))}
                <p className="text-[11px] text-muted-foreground">Avisos de apoio: não substituem avaliação profissional, não definem diagnóstico e não alteram automaticamente a classificação Manchester. Considere idade, gestação, sintomas, condições prévias e protocolo da unidade.</p>
              </div>
            )}
            <h3 className="triage-section-title"><Activity className="w-4 h-4"/>2. Avaliação Clínica e Risco</h3>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">Rotina estável</p>
                  <p className="text-xs text-muted-foreground">Atalho apenas para avaliação confirmada pelo profissional. Não preenche sinais vitais.</p>
                </div>
                <Button type="button" size="sm" variant="outline" className="border-emerald-600/40 text-emerald-700 dark:text-emerald-300" onClick={() => setConfirmStableRoutine(true)}>
                  Confirmar rotina estável
                </Button>
              </div>
            </div>
            <div>
              <Label className="text-base font-semibold">Escala de Dor (010): {form.dor}</Label>
              <Slider value={[form.dor]} onValueChange={(v) => setForm((p) => ({ ...p, dor: v[0] }))} max={10} min={0} step={1} className="mt-2" />
              <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                <span>Sem dor</span>
                <span>Dor máxima</span>
              </div>
            </div>
            <div>
              <Label className="text-base font-semibold">
                Classificação de Risco — Protocolo Manchester (opcional)
              </Label>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {MANCHESTER_LEVELS.map((m) => {
                  const isSelected = form.classificacaoRisco === m.level;
                  return (
                    <button
                      key={m.level}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, classificacaoRisco: m.level }))}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border-2 p-3 transition-colors text-center ${
                        isSelected
                          ? `border-[3px]`
                          : 'border-muted hover:border-muted-foreground/30'
                      }`}
                      style={{
                        borderColor: isSelected ? m.color : undefined,
                        backgroundColor: isSelected ? `${m.color}15` : undefined,
                      }}
                    >
                      <span
                        className="text-xs font-bold tracking-wide"
                        style={{ color: m.color }}
                      >
                        {m.label}
                      </span>
                      <span className="text-[10px] text-muted-foreground leading-tight">{m.subtitle}</span>
                      <span className="text-[10px] text-muted-foreground">{m.tempo}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <Label>Queixa Principal</Label>
              <LightTextarea rows={2} value={form.queixaPrincipal} onCommit={(v) => setForm((p) => ({ ...p, queixaPrincipal: v }))} placeholder="Queixa principal do paciente..." />
            </div>
            <div>
              <Label>Histórico da Doença Atual (HDA)</Label>
              <LightTextarea
                rows={4}
                value={form.historicoQueixa}
                onCommit={(v) => setForm((p) => ({ ...p, historicoQueixa: v }))}
                placeholder="Detalhe a evolução dos sintomas: início, duração, fatores de melhora/piora, tratamentos prévios..."
              />
            </div>
            <h3 className="triage-section-title"><ClipboardList className="w-4 h-4"/>3. Histórico, Alergias e Medicamentos</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => puxarDadosAnteriores()} disabled={loadingPreviousTriage || !selectedItem}>
                {loadingPreviousTriage ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Clock className="mr-2 h-4 w-4" />}
                Puxar dados anteriores
              </Button>
              {previousTriageDate && <Badge variant="outline" className="border-primary/40 text-xs text-primary">✓ Histórico importado da triagem de {new Date(previousTriageDate).toLocaleDateString('pt-BR')} — confirme com o paciente</Badge>}
            </div>
            <p className="text-[11px] text-muted-foreground">Apenas alergias, medicamentos e comorbidades ainda não preenchidos serão importados. Confirme todas as informações com o paciente; registros antigos podem estar desatualizados.</p>
            <details className="group rounded-md border border-border p-2">
              <summary className="cursor-pointer select-none text-sm font-medium flex items-center justify-between">
                <span>Sintomas nos últimos 30 dias{form.sintomas30Dias.length > 0 ? ` (${form.sintomas30Dias.length} selecionado${form.sintomas30Dias.length > 1 ? "s" : ""})` : ""}</span>
                <span className="text-xs text-muted-foreground group-open:hidden">Mostrar</span>
                <span className="text-xs text-muted-foreground hidden group-open:inline">Recolher</span>
              </summary>
              <div className="mt-2">
                <ChecklistGrid
                  options={SINTOMAS_ACOLHIMENTO}
                  selected={form.sintomas30Dias}
                  onToggle={toggleSintoma}
                  textClass="text-[11px]"
                  spanClass="leading-tight capitalize"
                />
              </div>
            </details>
            <details className="group rounded-md border border-border p-2" open>
              <summary className="cursor-pointer select-none text-sm font-medium flex items-center justify-between">
                <span>Comorbidades{form.comorbidades.length > 0 ? ` (${form.comorbidades.length} selecionada${form.comorbidades.length > 1 ? "s" : ""})` : ""}</span>
                <span className="text-xs text-muted-foreground group-open:hidden">Mostrar</span>
                <span className="text-xs text-muted-foreground hidden group-open:inline">Recolher</span>
              </summary>
              <div className="mt-2">
                <ChecklistGrid
                  options={COMORBIDADES_COMUNS}
                  selected={form.comorbidades}
                  onToggle={toggleComorbidade}
                  textClass="text-xs"
                  spanClass="leading-tight"
                />
              </div>
            </details>
            {form.comorbidades.length > 0 && (
              <p className="text-[11px] text-muted-foreground -mt-2">
                Comorbidades selecionadas: <strong>{form.comorbidades.join(", ")}</strong>
              </p>
            )}
             <div>
              <Label>Alergias</Label>
              <TriageAllergySearch
                onAdd={addAllergy}
              />
              {form.alergias.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {form.alergias.map((a, i) => (
                    <Badge key={`alergia-${a}-${i}`} variant="destructive" className="text-xs">
                      {a}{" "}
                      <button aria-label="Remover alergia" className="ml-1" onClick={() => setForm((p) => ({ ...p, alergias: p.alergias.filter((_, j) => j !== i) }))}>
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label>Medicamentos em uso</Label>
              <TriageMedicationSearch
                onAdd={addMedication}
              />
              {form.medicamentos.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {form.medicamentos.map((m, i) => (
                    <Badge key={`med-${m}-${i}`} variant="secondary" className="text-xs">
                      {m}{" "}
                      <button aria-label="Remover medicamento" className="ml-1" onClick={() => setForm((p) => ({ ...p, medicamentos: p.medicamentos.filter((_, j) => j !== i) }))}>
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label>Observações</Label>
              <LightTextarea rows={3} value={form.observacoes} onCommit={(v) => setForm((p) => ({ ...p, observacoes: v }))} placeholder="Observações relevantes da triagem..." />
            </div>
            {customConfig.fields.length > 0 && (
              <TriageCustomFields
                fields={customConfig.fields}
                values={customData}
                onChange={changeCustomField}
              />
            )}
            {pendingFields.length > 0 && (
              <div role="status" className="flex flex-wrap items-center gap-1 rounded-md border border-dashed border-border p-2">
                <span className="text-[11px] text-muted-foreground">Ainda não registrado (opcional, não impede concluir):</span>
                {pendingFields.map(f => (
                  <Badge key={f} variant="outline" className="text-[11px] font-normal text-muted-foreground">{f} pendente</Badge>
                ))}
              </div>
            )}
            <div className="sticky -bottom-6 z-10 -mx-6 -mb-6 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t bg-background px-6 py-3 triage-action-footer">
              <Button variant="outline" onClick={salvarRascunho} disabled={saving || !vitalValidation.valid}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} <Save className="mr-2 h-4 w-4" /> Salvar Rascunho
              </Button>
              <Button variant="outline" onClick={() => confirmarTriagem(false, true)} disabled={saving || !vitalValidation.valid}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FastForward className="mr-2 h-4 w-4" />}
                Concluir e preparar próximo
              </Button>
              <Button className="sm:col-span-2" onClick={() => confirmarTriagem(false)} disabled={saving || !vitalValidation.valid}
                title="Concluir a triagem e liberar o paciente para o profissional responsável">
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} <CheckCircle className="mr-2 h-4 w-4" /> Finalizar Triagem
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmStableRoutine} onOpenChange={setConfirmStableRoutine}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar avaliação de rotina estável?</AlertDialogTitle>
            <AlertDialogDescription>
              Ao confirmar, a ficha marcará dor 0 e classificação Manchester verde. Faça isso somente após avaliar o paciente e confirmar que ele nega dor e atende aos critérios clínicos de baixa urgência. Pressão, peso, temperatura, frequência cardíaca, saturação e glicemia permanecerão sem preenchimento até serem medidos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              setForm(current => ({ ...current, dor: 0, classificacaoRisco: 'verde' }));
              setConfirmStableRoutine(false);
              toast.success('Avaliação estável selecionada. Confira a ficha antes de concluir.');
            }}>
              Confirmo a avaliação
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

  </>;
});
export default TriageExecutionModal;
