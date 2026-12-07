import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useOperacional } from '@/contexts/OperacionalContext';
import { usePermissions } from "@/contexts/PermissionsContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, PlusCircle, Pencil, Trash2, Loader2, Eye, EyeOff, UserPlus, Ticket, Search, User, ClipboardList, Calendar, Building2, MoreVertical, CheckCircle, XCircle, History, List } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUnidadeFilter } from "@/hooks/useUnidadeFilter";
import { classifyExternalQuotaForAvailabilities, isQuotaConfigurationUsable, externalQuotaPeriodLabel } from "@/lib/externalQuota";
import { todayLocalStr } from "@/lib/utils";
import { staffSearchText } from "@/lib/staffDirectoryReview";

interface ExternalProf {
  id: string;
  auth_user_id: string | null;
  nome: string;
  email: string;
  unidade_id: string;
  ativo: boolean;
  criado_em: string;
  telefone?: string;
  documento?: string;
  orgao_origem?: string;
  responsavel?: string;
  observacoes?: string;
  data_validade?: string;
  permissoes?: {
    pode_agendar: boolean;
    pode_visualizar: boolean;
    pode_cancelar: boolean;
    pode_editar_paciente: boolean;
    pode_cadastrar_paciente: boolean;
    pode_selecionar_paciente: boolean;
    pode_anexar_documento: boolean;
  };
}

interface QuotaRow {
  id: string;
  profissional_externo_id: string;
  profissional_interno_id: string;
  unidade_id: string;
  vagas_total: number;
  vagas_usadas: number;
  periodo_inicio: string;
  periodo_fim: string;
  turno?: string;
  horario_inicio?: string;
  horario_fim?: string;
  especialidade?: string;
  dia_semana?: number;
  ativo: boolean;
  criado_em: string;
}

interface ExternalAppointment {
  id: string;
  data_agendamento: string;
  horario: string;
  paciente_nome: string;
  status: string;
  profissional_interno_nome: string;
}

const ProfissionaisExternos: React.FC = () => {
  const { user } = useAuth();
  const { unidades, funcionarios, disponibilidades } = useOperacional();
  const { unidadesVisiveis, profissionaisVisiveis, isGlobalAdmin, userUnidadeId } = useUnidadeFilter();
  const { can } = usePermissions();
  const canManage = can("usuarios", "can_edit");

  const [externos, setExternos] = useState<ExternalProf[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError,setLoadError]=useState("");
  const [agendaError,setAgendaError]=useState("");
  const readSequence=useRef(0);
  const agendaSequence=useRef(0);
  const [saving, setSaving] = useState(false);
  const employeeWriteBusy=useRef(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [showSenha, setShowSenha] = useState(false);
  const [form, setForm] = useState({ 
    nome: "", 
    email: "", 
    senha: "", 
    unidade_id: "",
    telefone: "",
    documento: "",
    orgao_origem: "",
    responsavel: "",
    observacoes: "",
    data_validade: "",
    permissoes: {
      pode_agendar: true,
      pode_visualizar: true,
      pode_cancelar: true,
      pode_editar_paciente: true,
      pode_cadastrar_paciente: true,
      pode_selecionar_paciente: true,
      pode_anexar_documento: true
    }
  });

  // Quotas
  const [quotas, setQuotas] = useState<QuotaRow[]>([]);
  const [quotaDialogOpen, setQuotaDialogOpen] = useState(false);
  const [quotaListDialogOpen, setQuotaListDialogOpen] = useState(false);
  const [quotaEditDialogOpen, setQuotaEditDialogOpen] = useState(false);
  const [quotaEditMode, setQuotaEditMode] = useState<'edit' | 'renew'>('edit');
  const [renewWindowMode, setRenewWindowMode] = useState<'date' | 'period'>('date');
  const quotaWriteBusy = useRef(false);
  const [agendaDialogOpen, setAgendaDialogOpen] = useState(false);
  const [selectedExternoId, setSelectedExternoId] = useState<string>("");
  const [selectedQuota, setSelectedQuota] = useState<QuotaRow | null>(null);
  const [newQuotaUnitId, setNewQuotaUnitId] = useState("");
  const [newQuotaPeriod, setNewQuotaPeriod] = useState({ start: '', end: '' });
  const newQuotaSpecificDate = newQuotaPeriod.start && newQuotaPeriod.start === newQuotaPeriod.end ? newQuotaPeriod.start : '';
  const [quotaAppointments, setQuotaAppointments] = useState<ExternalAppointment[]>([]);
  const [loadingAgenda, setLoadingAgenda] = useState(false);
  const [selectedProfIds, setSelectedProfIds] = useState<string[]>([]);
  const [vagasPorProf, setVagasPorProf] = useState<Record<string, { 
    vagas: number; 
    turno: string; 
    horario_inicio: string; 
    horario_fim: string; 
  }>>({});
  const [savingQuota, setSavingQuota] = useState(false);
  const [quotaChangeReason, setQuotaChangeReason] = useState("");
  const [quotaForm, setQuotaForm] = useState({
    unidade_id: "",
    vagas_total: 0,
    turno: "",
    horario_inicio: "",
    horario_fim: "",
    periodo_inicio: "",
    periodo_fim: "",
    ativo: true
  });

  // Reservas de data específica precisam reproduzir exatamente uma faixa de
  // disponibilidade ativa do profissional naquela data e unidade.
  const quotaSpecificDate = quotaForm.periodo_inicio && quotaForm.periodo_inicio === quotaForm.periodo_fim
    ? quotaForm.periodo_inicio
    : "";
  const quotaDateAvailabilities = useMemo(() => {
    if (!selectedQuota || !quotaSpecificDate) return [];
    const dayOfWeek = new Date(`${quotaSpecificDate}T12:00:00`).getDay();
    return disponibilidades.filter(d => d.profissionalId === selectedQuota.profissional_interno_id
      && d.unidadeId === quotaForm.unidade_id
      && quotaSpecificDate >= d.dataInicio && quotaSpecificDate <= d.dataFim
      && d.diasSemana.includes(dayOfWeek));
  }, [disponibilidades, quotaForm.unidade_id, quotaSpecificDate, selectedQuota]);
  const selectedQuotaAvailability = quotaDateAvailabilities.find(d =>
    d.horaInicio.slice(0, 5) === quotaForm.horario_inicio.slice(0, 5)
    && d.horaFim.slice(0, 5) === quotaForm.horario_fim.slice(0, 5));

  const turnoForHours = (start: string, end: string) => {
    const startHour = Number(start.slice(0, 2));
    const endHour = Number(end.slice(0, 2));
    if (startHour >= 18 || endHour <= 6) return "noite";
    if (startHour >= 12) return "tarde";
    return "manha";
  };

  const loadExternos = useCallback(async () => {
    const seq=++readSequence.current;
    setLoading(true);setLoadError("");
    try {
      const { data,error } = await supabase.functions.invoke("manage-external", { body: { action: "list" } });
      if(error||data?.error||!Array.isArray(data?.profissionais))throw new Error("Não foi possível consultar profissionais externos.");
      let quotasQuery = supabase.from("quotas_externas").select("*").order('criado_em', { ascending: false });
      if (!isGlobalAdmin && userUnidadeId) quotasQuery = quotasQuery.eq("unidade_id", userUnidadeId);
      const { data: quotasData,error:quotaError } = await quotasQuery;
      if(quotaError||!Array.isArray(quotasData))throw new Error("Não foi possível consultar as cotas.");
      if(seq!==readSequence.current)return;
      setExternos(data.profissionais);setQuotas(quotasData);
    } catch (err) {
      if(seq!==readSequence.current)return;
      setLoadError(err instanceof Error?err.message:"Falha ao carregar profissionais externos.");
    } finally {if(seq===readSequence.current)setLoading(false);}
  }, [isGlobalAdmin, userUnidadeId,user?.id]);

  useEffect(() => {setExternos([]);setQuotas([]);void loadExternos();return()=>{readSequence.current++;agendaSequence.current++;};}, [loadExternos]);

  const openNew = () => {
    if (!canManage) { toast.error("Sem permissão para alterar profissionais externos."); return; }
    setEditId(null);
    setForm({ 
      nome: "", 
      email: "", 
      senha: "", 
      unidade_id: "",
      telefone: "",
      documento: "",
      orgao_origem: "",
      responsavel: "",
      observacoes: "",
      data_validade: "",
      permissoes: {
        pode_agendar: true,
        pode_visualizar: true,
        pode_cancelar: true,
        pode_editar_paciente: true,
        pode_cadastrar_paciente: true,
        pode_selecionar_paciente: true,
        pode_anexar_documento: true
      }
    });
    setDialogOpen(true);
  };

  const openEdit = (e: ExternalProf) => {
    if (!canManage) { toast.error("Sem permissão para alterar profissionais externos."); return; }
    setEditId(e.id);
    setForm({ 
      nome: e.nome, 
      email: e.email, 
      senha: "", 
      unidade_id: e.unidade_id,
      telefone: e.telefone || "",
      documento: e.documento || "",
      orgao_origem: e.orgao_origem || "",
      responsavel: e.responsavel || "",
      observacoes: e.observacoes || "",
      data_validade: e.data_validade || "",
      permissoes: e.permissoes || {
        pode_agendar: true,
        pode_visualizar: true,
        pode_cancelar: true,
        pode_editar_paciente: true,
        pode_cadastrar_paciente: true,
        pode_selecionar_paciente: true,
        pode_anexar_documento: true
      }
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if(employeeWriteBusy.current||loading||loadError)return;
    if (!canManage) { toast.error("Sem permissão para alterar profissionais externos."); return; }
    if (!form.nome || !form.email) { toast.error("Nome e e-mail são obrigatórios."); return; }
    employeeWriteBusy.current=true;setSaving(true);
    try {
      if (editId) {
        const body: any = { 
          action: "update", 
          id: editId, 
          nome: form.nome, 
          email: form.email, 
          unidade_id: form.unidade_id,
          telefone: form.telefone,
          documento: form.documento,
          orgao_origem: form.orgao_origem,
          responsavel: form.responsavel,
          observacoes: form.observacoes,
          data_validade: form.data_validade,
          permissoes: form.permissoes
        };
        if (form.senha) body.senha = form.senha;
        const { data, error } = await supabase.functions.invoke("manage-external", { body });
        if (error || data?.error || data?.success!==true) { toast.error(data?.error || "Não foi possível confirmar o salvamento."); return; }
        toast.success("Profissional externo atualizado!");
      } else {
        if (!form.senha) { toast.error("Senha obrigatória para novo cadastro."); return; }
        const { data, error } = await supabase.functions.invoke("manage-external", {
          body: { 
            action: "create", 
            nome: form.nome, 
            email: form.email, 
            senha: form.senha, 
            unidade_id: form.unidade_id, 
            criado_por: user?.id || "",
            telefone: form.telefone,
            documento: form.documento,
            orgao_origem: form.orgao_origem,
            responsavel: form.responsavel,
            observacoes: form.observacoes,
            data_validade: form.data_validade,
            permissoes: form.permissoes
          },
        });
        if (error || data?.error || data?.success!==true) { toast.error(data?.error || "Não foi possível confirmar o salvamento."); return; }
        toast.success("Profissional externo cadastrado!");
      }
      setDialogOpen(false);
      await loadExternos();
    } catch { toast.error("Erro ao salvar."); }
    finally {employeeWriteBusy.current=false;setSaving(false);}
  };

  const handleToggleActive = async (ext: ExternalProf) => {
    if(employeeWriteBusy.current||loading||loadError)return;
    if (!canManage) { toast.error("Sem permissão para alterar profissionais externos."); return; }
    if(ext.ativo&&!window.confirm("Desativar este profissional externo? Confira os agendamentos futuros. Cotas e históricos serão mantidos."))return;
    employeeWriteBusy.current=true;setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke("manage-external", {
        body: { action: "update", id: ext.id, ativo: !ext.ativo },
      });
      if(error||data?.error||data?.success!==true){toast.error(data?.error||"Não foi possível confirmar a alteração do status.");return;}
      toast.success(ext.ativo ? "Desativado" : "Ativado");
      await loadExternos();
    } catch {toast.error("Não foi possível confirmar a alteração do status.");}
    finally {employeeWriteBusy.current=false;setSaving(false);}
  };

  // Quota management – multi-select
  const openQuotaDialog = (externoId: string) => {
    if (!canManage) { toast.error("Sem permissão para alterar cotas."); return; }
    setSelectedExternoId(externoId);
    setNewQuotaUnitId(externos.find(e => e.id === externoId)?.unidade_id || "");
    setNewQuotaPeriod({ start: todayLocalStr(), end: `${todayLocalStr().slice(0, 4)}-12-31` });
    // History never prevents creating another independent quota.
    setSelectedProfIds([]);
    setVagasPorProf({});
    setQuotaDialogOpen(true);
  };

  const toggleProfSelection = (profId: string) => {
    setSelectedProfIds(prev => {
      if (prev.includes(profId)) {
        const next = prev.filter(id => id !== profId);
        setVagasPorProf(v => { const copy = { ...v }; delete copy[profId]; return copy; });
        return next;
      }
      setVagasPorProf(v => ({ ...v, [profId]: { vagas: 5, turno: "manha", horario_inicio: "07:30", horario_fim: "11:30" } }));
      return [...prev, profId];
    });
  };

  const handleSaveQuotas = async () => {
    if (!canManage) { toast.error("Sem permissão para alterar cotas."); return; }
    if (quotaWriteBusy.current) return;
    if (!newQuotaUnitId) { toast.error("Selecione a unidade da cota."); return; }
    if (!newQuotaPeriod.start || !newQuotaPeriod.end || newQuotaPeriod.start > newQuotaPeriod.end) {
      toast.error("Informe uma data ou período válido para as novas cotas."); return;
    }
    if (selectedProfIds.length === 0) {
      toast.error("Selecione ao menos um profissional.");
      return;
    }
    if (selectedProfIds.some(id => !disponibilidades.some((d: any) => d.profissionalId === id && d.unidadeId === newQuotaUnitId))) {
      toast.error("O profissional precisa ter disponibilidade nessa unidade.");
      return;
    }
    if (newQuotaSpecificDate && selectedProfIds.some(id => !disponibilidades.some(d =>
      d.profissionalId === id && d.unidadeId === newQuotaUnitId
      && newQuotaSpecificDate >= d.dataInicio && newQuotaSpecificDate <= d.dataFim
      && d.diasSemana.includes(new Date(`${newQuotaSpecificDate}T12:00:00`).getDay())
      && d.horaInicio.slice(0, 5) === vagasPorProf[id]?.horario_inicio.slice(0, 5)
      && d.horaFim.slice(0, 5) === vagasPorProf[id]?.horario_fim.slice(0, 5)
      && vagasPorProf[id]?.turno !== 'integral'
    ))) { toast.error("Selecione uma disponibilidade válida para cada profissional na data da nova cota."); return; }
    if (selectedProfIds.some(id => {
      const q = vagasPorProf[id];
      return q?.turno !== "integral" && (!q?.horario_inicio || !q?.horario_fim || q.horario_inicio >= q.horario_fim);
    })) { toast.error("O horário inicial deve ser anterior ao final, exceto no turno integral."); return; }
    quotaWriteBusy.current = true;
    setSavingQuota(true);
    try {
      const inserts = selectedProfIds.map(profId => ({
        profissional_externo_id: selectedExternoId,
        profissional_interno_id: profId,
        unidade_id: newQuotaUnitId,
        vagas_total: vagasPorProf[profId]?.vagas || 5,
        vagas_usadas: 0,
        periodo_inicio: newQuotaPeriod.start,
        periodo_fim: newQuotaPeriod.end,
        turno: vagasPorProf[profId]?.turno || "manha",
        horario_inicio: vagasPorProf[profId]?.horario_inicio || "07:30",
        horario_fim: vagasPorProf[profId]?.horario_fim || "11:30",
        especialidade: (profissionaisInternos.find(f => f.id === profId) as any)?.profissao || "Médico",
        ativo: true
      }));

      const { error } = await supabase.rpc("manage_external_quotas" as any, {
        p_payloads: inserts,
      } as any);
      if (error) throw error;
      toast.success(`${inserts.length} quota(s) adicionada(s)!`);
      setQuotaDialogOpen(false);
      await loadExternos();
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar quotas.");
    } finally {
      quotaWriteBusy.current = false;
      setSavingQuota(false);
    }
  };

  const handleEditQuota = (quota: QuotaRow) => {
    if (!canManage) { toast.error("Sem permissão para alterar cotas."); return; }
    setQuotaEditMode('edit');
    setSelectedQuota(quota);
    setQuotaForm({
      unidade_id: quota.unidade_id,
      vagas_total: quota.vagas_total,
      turno: quota.turno || "manha",
      horario_inicio: quota.horario_inicio || "07:30",
      horario_fim: quota.horario_fim || "11:30",
      periodo_inicio: quota.periodo_inicio,
      periodo_fim: quota.periodo_fim,
      ativo: quota.ativo
    });
    setQuotaEditDialogOpen(true);
    setQuotaChangeReason("");
  };

  const handleRenewQuota = (quota: QuotaRow) => {
    if (!canManage) { toast.error("Sem permissão para alterar cotas."); return; }
    handleEditQuota(quota);
    setQuotaEditMode('renew');
    setRenewWindowMode('date');
    setQuotaForm({
      unidade_id: quota.unidade_id, vagas_total: quota.vagas_total,
      turno: quota.turno || 'manha', horario_inicio: '', horario_fim: '',
      periodo_inicio: '', periodo_fim: '', ativo: true,
    });
  };

  const handleUpdateQuota = async () => {
    if (!canManage) { toast.error("Sem permissão para alterar cotas."); return; }
    if (!selectedQuota || quotaWriteBusy.current) return;
    const renewing = quotaEditMode === 'renew';
    if (quotaChangeReason.trim().length < 3) { toast.error("Informe o motivo da alteração."); return; }
    if (!quotaForm.unidade_id) { toast.error("Selecione a unidade da cota."); return; }
    if (!unidadesVisiveis.some(u => u.id === quotaForm.unidade_id)) { toast.error("Unidade fora do seu acesso."); return; }
    if (!quotaForm.periodo_inicio || !quotaForm.periodo_fim || quotaForm.periodo_inicio > quotaForm.periodo_fim) {
      toast.error("Informe uma data ou período válido para a cota."); return;
    }
    if (!Number.isInteger(quotaForm.vagas_total) || quotaForm.vagas_total < 1) { toast.error("Informe uma quantidade inteira de vagas maior que zero."); return; }
    if (renewing && (quotaForm.unidade_id !== selectedQuota.unidade_id || quotaForm.periodo_inicio < todayLocalStr())) {
      toast.error("A nova cota deve manter a unidade e começar hoje ou em uma data futura."); return;
    }
    if (quotaSpecificDate && !selectedQuotaAvailability) {
      toast.error(quotaDateAvailabilities.length
        ? "Selecione uma faixa de horário cadastrada na disponibilidade do profissional para esta data."
        : "Não há disponibilidade do profissional para esta unidade e data.");
      return;
    }
    if (!renewing && selectedQuota.vagas_usadas > 0 && quotaForm.unidade_id !== selectedQuota.unidade_id) {
      toast.error("A unidade de uma cota com agendamentos vinculados não pode ser alterada."); return;
    }
    if (quotaForm.turno !== "integral" && (!quotaForm.horario_inicio || !quotaForm.horario_fim || quotaForm.horario_inicio >= quotaForm.horario_fim)) {
      toast.error("O horário inicial deve ser anterior ao final, exceto no turno integral."); return;
    }
    
    if (!renewing && quotaForm.vagas_total < selectedQuota.vagas_usadas) {
      toast.error(`Não é possível reduzir para ${quotaForm.vagas_total} vagas, pois já existem ${selectedQuota.vagas_usadas} agendamentos vinculados a esta cota.`);
      return;
    }

    quotaWriteBusy.current = true;
    setSavingQuota(true);
    try {
      const { error } = await supabase.rpc("manage_external_quota" as any, {
        p_action: renewing ? "create" : "update",
        p_quota_id: renewing ? null : selectedQuota.id,
        p_payload: {
          ...(renewing ? {
            profissional_externo_id: selectedQuota.profissional_externo_id,
            profissional_interno_id: selectedQuota.profissional_interno_id,
            especialidade: selectedQuota.especialidade || '', vagas_usadas: 0,
          } : {}),
          unidade_id: quotaForm.unidade_id,
          vagas_total: quotaForm.vagas_total,
          turno: quotaForm.turno,
          horario_inicio: quotaForm.horario_inicio,
          horario_fim: quotaForm.horario_fim,
          periodo_inicio: quotaForm.periodo_inicio,
          periodo_fim: quotaForm.periodo_fim,
          ativo: quotaForm.ativo,
        },
        p_motivo_alteracao: quotaChangeReason.trim(),
      } as any);

      if (error) throw error;
      toast.success(renewing ? "Nova cota criada com zero vagas usadas. A cota anterior e seus agendamentos foram preservados." : "Cota atualizada com sucesso!");
      setQuotaEditDialogOpen(false);
      await loadExternos();
    } catch (err: any) {
      console.error(renewing ? "[Funcionários Externos] Erro ao criar nova cota" : "[Funcionários Externos] Erro ao atualizar cota", err);
      toast.error(err?.message || (renewing ? "Erro ao criar nova cota." : "Erro ao atualizar cota."));
    } finally {
      quotaWriteBusy.current = false;
      setSavingQuota(false);
    }
  };

  const handleDeleteQuota = async (quota: QuotaRow) => {
    if (!canManage) { toast.error("Sem permissão para alterar cotas."); return; }
    const reason = window.prompt("Informe o motivo da exclusão ou desativação da cota:")?.trim() || "";
    if (reason.length < 3) { toast.error("Informe o motivo da alteração."); return; }
    try {
      const { error } = await supabase.rpc("manage_external_quota" as any, {
        p_action: "delete", p_quota_id: quota.id, p_payload: {}, p_motivo_alteracao: reason,
      } as any);
      if (error) throw error;
      if (quota.vagas_usadas > 0) {
        toast.info("Esta cota possui agendamentos. Ela foi desativada para preservar o histórico.");
      } else {
        toast.success("Cota removida definitivamente.");
      }
      await loadExternos();
    } catch (err: any) {
      console.error("[Funcionários Externos] Erro ao excluir cota", err);
      toast.error("Erro ao remover cota.");
    }
  };

  const handleToggleQuotaStatus = async (quota: QuotaRow) => {
    if (!canManage) { toast.error("Sem permissão para alterar cotas."); return; }
    const reason = window.prompt(`Informe o motivo para ${quota.ativo ? "desativar" : "ativar"} esta cota:`)?.trim() || "";
    if (reason.length < 3) { toast.error("Informe o motivo da alteração."); return; }
    try {
      const { error } = await supabase.rpc("manage_external_quota" as any, {
        p_action: "toggle", p_quota_id: quota.id, p_payload: { ativo: !quota.ativo }, p_motivo_alteracao: reason,
      } as any);
      
      if (error) throw error;
      toast.success(quota.ativo ? "Cota desativada" : "Cota ativada");
      await loadExternos();
    } catch (err: any) {
      toast.error("Erro ao alterar status da cota.");
    }
  };

  const handleVerAgenda = async (quota: QuotaRow) => {
    const seq=++agendaSequence.current;
    setSelectedQuota(quota);
    setAgendaError('');setQuotaAppointments([]);
    setLoadingAgenda(true);
    setAgendaDialogOpen(true);
    try {
      // Fonte oficial: vínculos da cota em agendamentos_externos (por cota_id).
      const client: any = supabase;
      const { data: links, error } = await client
        .from("agendamentos_externos")
        .select("id, paciente_id, data, horario, status")
        .eq("cota_id", quota.id)
        .order("data", { ascending: true })
        .order("horario", { ascending: true });
      if (error) throw error;

      const pacienteIds = Array.from(new Set((links || []).map((l: any) => l.paciente_id).filter(Boolean)));
      const nomes: Record<string, string> = {};
      if (pacienteIds.length) {
        const { data: pacs,error:patientError } = await client.from("pacientes").select("id, nome").in("id", pacienteIds);
        if(patientError)throw patientError;
        (pacs || []).forEach((p: any) => { nomes[p.id] = p.nome; });
      }
      const profNome = funcionarios.find(f => f.id === quota.profissional_interno_id)?.nome || "Profissional não identificado";

      if(seq!==agendaSequence.current)return;
      setQuotaAppointments((links || []).map((a: any) => ({
        id: a.id,
        data_agendamento: a.data,
        horario: String(a.horario || "").slice(0, 5),
        paciente_nome: nomes[a.paciente_id] || "Paciente não identificado",
        status: a.status,
        profissional_interno_nome: profNome,
      })));
    } catch (err) {
      if(seq!==agendaSequence.current)return;
      console.error("Erro ao carregar agenda da cota", err);
      setAgendaError("Não foi possível confirmar os agendamentos desta cota.");setQuotaAppointments([]);
    } finally {
      if(seq===agendaSequence.current)setLoadingAgenda(false);
    }
  };

  // Sincronizado com Disponibilidade: só aparecem profissionais que possuem disponibilidade
  // cadastrada nas unidades visíveis ao usuário atual.
  const unidadesVisiveisIds = new Set(unidadesVisiveis.map(u => u.id));
  const profIdsComDisponibilidade = new Set(
    disponibilidades
      .filter((d: any) => unidadesVisiveisIds.size === 0 || unidadesVisiveisIds.has(d.unidadeId))
      .map((d: any) => d.profissionalId)
  );
  const profissionaisInternos = funcionarios.filter((f: any) =>
    f.role === "profissional" && f.ativo && profIdsComDisponibilidade.has(f.id)
  );

  const filteredExternos = externos.filter(e => {
    if (!searchTerm.trim()) return true;
    const term = staffSearchText(searchTerm);
    return [e.nome,e.email,e.orgao_origem].some(value=>staffSearchText(value).includes(term));
  });

  const quotaConfiguredProfIds = new Set(
    quotas
      .filter(q => q.profissional_externo_id === selectedExternoId)
      .map(q => q.profissional_interno_id)
  );
  const availableForQuota = profissionaisInternos.filter(f => disponibilidades.some(d =>
    d.profissionalId === f.id && d.unidadeId === newQuotaUnitId));

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="clinical-premium p-3 flex flex-wrap items-center gap-3">
        <span className="clinical-dock-icon clinical-tone-teal"><User className="w-4 h-4"/></span><div className="flex-1 min-w-0">
          <h2 className="text-base font-bold font-display text-foreground">Profissionais Externos</h2>
          <p className="text-muted-foreground text-xs">{loading||loadError?"Consulta em atualização":filteredExternos.length+" de "+externos.length+" cadastrados"}</p>
        </div>
        {canManage && !loading && !loadError && (
          <Button onClick={openNew} disabled={saving} className="clinical-record-action clinical-action-main">
            <UserPlus className="w-4 h-4 mr-2" /> Novo Externo
          </Button>
        )}
      </div>

      <div className="clinical-premium p-3"><div className="relative w-full">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input placeholder="Buscar nome, e-mail ou órgão de origem..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="pl-9" />
      </div></div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
      ) : loadError ? <div role="alert" className="clinical-premium p-3 flex flex-wrap gap-2 items-center"><p className="flex-1 text-sm text-destructive">{loadError}</p><Button variant="outline" size="sm" onClick={()=>void loadExternos()}>Tentar novamente</Button></div> : filteredExternos.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">{externos.length === 0 ? "Nenhum profissional externo cadastrado." : "Nenhum resultado encontrado."}</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredExternos.map(ext => {
            const unidade = unidades.find((u: any) => u.id === ext.unidade_id);
            const extQuotas = quotas.filter(q => q.profissional_externo_id === ext.id);
            const today = todayLocalStr();
            const vigentes = extQuotas.filter(q =>
              isQuotaConfigurationUsable(q) && today >= q.periodo_inicio && today <= q.periodo_fim,
            );
            const saldoVigente = vigentes.reduce((acc, curr) => acc + Math.max(0, curr.vagas_total - curr.vagas_usadas), 0);
            
            return (
              <Card key={ext.id} className="clinical-premium overflow-hidden">
                <CardContent className="p-0">
                  <div className="p-4 space-y-3">
                    <div className="flex items-start justify-between">
                      <div className="flex gap-3">
                        <div className="clinical-patient-avatar treatment-avatar flex items-center justify-center shrink-0">
                          <User className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-foreground break-words">{ext.nome}</p>
                            <Badge variant={ext.ativo ? "default" : "secondary"} className="text-[10px] h-4">
                              {ext.ativo ? "ATIVO" : "INATIVO"}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground break-words">{ext.email}</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 py-2 border-y border-dashed">
                      <div className="text-center p-2 rounded bg-accent/30">
                        <p className="text-[10px] font-semibold text-muted-foreground uppercase">Cotas vigentes</p>
                        <p className="text-lg font-bold text-primary">{vigentes.length}</p>
                      </div>
                      <div className="text-center p-2 rounded bg-accent/30">
                        <p className="text-[10px] font-semibold text-muted-foreground uppercase">Saldo no período</p>
                        <p className="text-lg font-bold text-success">{saldoVigente}</p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      {unidade && (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Building2 className="w-3 h-3 shrink-0" />
                          <span className="truncate">{unidade.nome}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Calendar className="w-3 h-3 shrink-0" />
                        <span>Desde {new Date(ext.criado_em).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="clinical-inset p-2 flex flex-wrap gap-2 items-center justify-between border-t">
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="outline" className="clinical-record-action h-8 gap-1" onClick={() => { setSelectedExternoId(ext.id); setQuotaListDialogOpen(true); }} title="Consultar cotas e agendamentos por cota">
                        <Ticket className="w-4 h-4" /> Cotas e agenda
                      </Button>
                      {canManage && <>
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openQuotaDialog(ext.id)} title="Adicionar Cotas">
                          <Plus className="w-4 h-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openEdit(ext)} title="Editar Profissional">
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8" disabled={saving||loading} onClick={() => handleToggleActive(ext)} title={ext.ativo ? "Desativar" : "Ativar"} aria-label={ext.ativo ? "Desativar profissional externo" : "Reativar profissional externo"}>
                          {ext.ativo ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </Button>
                      </>}
                    </div>
                    <div className="flex gap-1">

                    </div>
                  </div>

                  {extQuotas.length > 0 && (
                    <div className="px-4 pb-4 mt-2">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Resumo de Turnos</p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {Array.from(new Set(extQuotas.map(q => q.turno || "Manhã"))).map(turno => (
                          <Badge key={turno} variant="outline" className="text-[9px] uppercase font-bold py-0 h-5 bg-background">
                            {turno}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create/Edit External Dialog */}
      <Dialog open={dialogOpen} onOpenChange={open=>{if(!employeeWriteBusy.current)setDialogOpen(open);}}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{editId ? "Editar" : "Cadastrar"} Profissional Externo</DialogTitle></DialogHeader>
          <div className="space-y-4 max-h-[70vh] overflow-y-auto px-1">
            <div className="space-y-3">
              <h3 className="font-semibold text-sm border-b pb-1">DADOS DO EXTERNO</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2"><Label>Nome Completo *</Label><Input value={form.nome} onChange={e => setForm(p => ({ ...p, nome: e.target.value }))} /></div>
                <div><Label>E-mail *</Label><Input type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} /></div>
                <div><Label>Telefone</Label><Input value={form.telefone} onChange={e => setForm(p => ({ ...p, telefone: e.target.value }))} /></div>
                <div><Label>Documento/Registro</Label><Input value={form.documento} onChange={e => setForm(p => ({ ...p, documento: e.target.value }))} /></div>
                <div><Label>Órgão/Unidade Origem</Label><Input value={form.orgao_origem} onChange={e => setForm(p => ({ ...p, orgao_origem: e.target.value }))} /></div>
                <div><Label>Responsável</Label><Input value={form.responsavel} onChange={e => setForm(p => ({ ...p, responsavel: e.target.value }))} /></div>
                <div><Label>Data Validade Acesso</Label><Input type="date" value={form.data_validade} onChange={e => setForm(p => ({ ...p, data_validade: e.target.value }))} /></div>
                <div className="sm:col-span-2">
                  <Label>Unidade Destino Principal</Label>
                  <Select value={form.unidade_id} onValueChange={v => setForm(p => ({ ...p, unidade_id: v }))}>
                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>{unidadesVisiveis.map((u: any) => <SelectItem key={u.id} value={u.id}>{u.nome}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2"><Label>Observações</Label><Input value={form.observacoes} onChange={e => setForm(p => ({ ...p, observacoes: e.target.value }))} /></div>
              </div>

              <h3 className="font-semibold text-sm border-b pb-1 mt-4">PERMISSÕES</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Object.entries(form.permissoes).map(([key, value]) => (
                  <div key={key} className="flex items-center gap-2">
                    <Checkbox 
                      id={key} 
                      checked={value} 
                      onCheckedChange={(checked) => setForm(p => ({ ...p, permissoes: { ...p.permissoes, [key]: !!checked } }))} 
                    />
                    <Label htmlFor={key} className="text-xs cursor-pointer">{key.replace(/_/g, " ").toUpperCase()}</Label>
                  </div>
                ))}
              </div>

              <h3 className="font-semibold text-sm border-b pb-1 mt-4">CONFIGURAÇÃO DE ACESSO</h3>
              <div>
                <Label>{editId ? "Nova Senha (opcional)" : "Senha *"}</Label>
                <div className="relative">
                  <Input type={showSenha ? "text" : "password"} value={form.senha} onChange={e => setForm(p => ({ ...p, senha: e.target.value }))} placeholder="Min. 6 caracteres" className="pr-10" />
                  <button type="button" onClick={() => setShowSenha(!showSenha)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {showSenha ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            </div>
            <Button onClick={handleSave} disabled={saving} className="w-full gradient-primary text-primary-foreground">
              {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />} Salvar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Quota Dialog – Multi-select */}
      <Dialog open={quotaDialogOpen} onOpenChange={setQuotaDialogOpen}>
        <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Adicionar Quotas</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Selecione os profissionais internos e defina a quantidade de vagas para cada um.
            </p>
            <div className="space-y-2">
              <Label>Unidade da cota</Label>
              <Select value={newQuotaUnitId} onValueChange={value => { setNewQuotaUnitId(value); setSelectedProfIds([]); setVagasPorProf({}); }}>
                <SelectTrigger><SelectValue placeholder="Selecione a unidade" /></SelectTrigger>
                <SelectContent>{unidadesVisiveis.map((u: any) => <SelectItem key={u.id} value={u.id}>{u.nome}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label htmlFor="new-quota-period-start">Início da nova cota</Label><Input id="new-quota-period-start" type="date" value={newQuotaPeriod.start} onChange={e => setNewQuotaPeriod(p => ({ ...p, start: e.target.value }))} /></div>
              <div className="space-y-1"><Label htmlFor="new-quota-period-end">Fim da nova cota</Label><Input id="new-quota-period-end" type="date" min={newQuotaPeriod.start || undefined} value={newQuotaPeriod.end} onChange={e => setNewQuotaPeriod(p => ({ ...p, end: e.target.value }))} /></div>
            </div>
            <p className="text-xs text-muted-foreground">Para uma data específica, informe o mesmo dia no início e no fim. Cada inclusão cria uma cota independente, sem alterar cotas anteriores.</p>

            {availableForQuota.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                Nenhum profissional com disponibilidade cadastrada foi encontrado.
              </p>
            ) : (
              <div className="space-y-2">
                {availableForQuota.map((f: any) => {
                  const isSelected = selectedProfIds.includes(f.id);
                  const alreadyConfigured = quotaConfiguredProfIds.has(f.id);
                  const dateAvailabilities = newQuotaSpecificDate ? disponibilidades.filter(d =>
                    d.profissionalId === f.id && d.unidadeId === newQuotaUnitId
                    && newQuotaSpecificDate >= d.dataInicio && newQuotaSpecificDate <= d.dataFim
                    && d.diasSemana.includes(new Date(`${newQuotaSpecificDate}T12:00:00`).getDay())) : [];
                  const dateAvailability = dateAvailabilities.find(d => d.horaInicio.slice(0, 5) === vagasPorProf[f.id]?.horario_inicio && d.horaFim.slice(0, 5) === vagasPorProf[f.id]?.horario_fim && vagasPorProf[f.id]?.turno !== 'integral');
                  return (
                    <div key={f.id} className={`rounded-lg border p-3 transition-colors ${isSelected ? "border-primary bg-primary/5" : "border-border"}`}>
                      <div className="flex items-center gap-3 min-w-0">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleProfSelection(f.id)}
                          aria-label={`Selecionar ${f.nome}`}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm text-foreground break-words">{f.nome}</p>
                          <p className="text-xs text-muted-foreground break-words">{f.profissao || f.cargo || ""}</p>
                        </div>
                        {alreadyConfigured && (
                          <Badge variant="secondary" className="text-[10px] shrink-0">Possui histórico</Badge>
                        )}
                      </div>
                      {isSelected && (
                        <div className="mt-3 border-t pt-3 space-y-3">
                          {newQuotaSpecificDate && <div className="space-y-1">
                            <Label>Disponibilidade na data</Label>
                            <Select value={dateAvailability?.id || ''} onValueChange={id => {
                              const availability = dateAvailabilities.find(d => d.id === id);
                              if (availability) setVagasPorProf(prev => ({ ...prev, [f.id]: { ...prev[f.id], horario_inicio: availability.horaInicio.slice(0, 5), horario_fim: availability.horaFim.slice(0, 5), turno: turnoForHours(availability.horaInicio, availability.horaFim) } }));
                            }}>
                              <SelectTrigger aria-label={`Disponibilidade de ${f.nome}`}><SelectValue placeholder="Selecione a faixa de horário" /></SelectTrigger>
                              <SelectContent>{dateAvailabilities.map(d => <SelectItem key={d.id} value={d.id}>{d.horaInicio.slice(0, 5)}–{d.horaFim.slice(0, 5)}</SelectItem>)}</SelectContent>
                            </Select>
                            {!dateAvailabilities.length && <p className="text-xs text-destructive">Sem disponibilidade nesta unidade e data.</p>}
                          </div>}
                          <div className="grid grid-cols-2 gap-2">
                            <div className="min-w-0">
                              <Label className="text-xs">Vagas:</Label>
                              <Input
                                type="number"
                                min={1}
                                value={vagasPorProf[f.id]?.vagas || 5}
                                onChange={e => setVagasPorProf(v => ({ ...v, [f.id]: { ...v[f.id], vagas: Math.max(1, Number(e.target.value)) } }))}
                                className="h-8 text-center text-sm"
                              />
                            </div>
                            <div className="min-w-0">
                              <Label className="text-xs">Turno:</Label>
                              <Select
                                disabled={!!newQuotaSpecificDate}
                                value={vagasPorProf[f.id]?.turno || "manha"}
                                onValueChange={v => setVagasPorProf(prev => ({ ...prev, [f.id]: { ...prev[f.id], turno: v } }))}
                              >
                                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="manha">Manhã</SelectItem>
                                  <SelectItem value="tarde">Tarde</SelectItem>
                                  <SelectItem value="noite">Noite</SelectItem>
                                  <SelectItem value="integral">Integral</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="min-w-0">
                              <Label className="text-xs">Início:</Label>
                              <Input
                                type="time"
                                disabled={!!newQuotaSpecificDate}
                                value={vagasPorProf[f.id]?.horario_inicio || "07:30"}
                                onChange={e => setVagasPorProf(v => ({ ...v, [f.id]: { ...v[f.id], horario_inicio: e.target.value } }))}
                                className="h-8 text-sm"
                              />
                            </div>
                            <div className="min-w-0">
                              <Label className="text-xs">Fim:</Label>
                              <Input
                                type="time"
                                disabled={!!newQuotaSpecificDate}
                                value={vagasPorProf[f.id]?.horario_fim || "11:30"}
                                onChange={e => setVagasPorProf(v => ({ ...v, [f.id]: { ...v[f.id], horario_fim: e.target.value } }))}
                                className="h-8 text-sm"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {selectedProfIds.length > 0 && (
              <div className="bg-accent/30 rounded-lg p-3">
                <p className="text-xs font-semibold text-muted-foreground mb-1">RESUMO</p>
                {selectedProfIds.map(id => {
                  const prof = profissionaisInternos.find((f: any) => f.id === id);
                  return (
                    <p key={id} className="text-sm">
                      {prof?.nome || "—"}: <strong>{vagasPorProf[id]?.vagas || 5} vagas ({vagasPorProf[id]?.turno})</strong>
                    </p>
                  );
                })}
              </div>
            )}

            <Button
              onClick={handleSaveQuotas}
              disabled={savingQuota || selectedProfIds.length === 0}
              className="w-full gradient-primary text-primary-foreground"
            >
              {savingQuota && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              Adicionar {selectedProfIds.length > 0 ? `${selectedProfIds.length} Quota(s)` : "Quotas"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* List/Manage Quotas Dialog */}
      <Dialog open={quotaListDialogOpen} onOpenChange={setQuotaListDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Ticket className="w-5 h-5 text-primary" />
              Cotas de {externos.find(e => e.id === selectedExternoId)?.nome}
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto pr-2">
            <div className="rounded-md border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Prof. Destino</th>
                    <th className="px-3 py-2 text-left font-medium">Especialidade</th>
                    <th className="px-3 py-2 text-left font-medium">Turno/Horário</th>
                    <th className="px-3 py-2 text-left font-medium">Tipo</th>
                    <th className="px-3 py-2 text-center font-medium">Vagas</th>
                    <th className="px-3 py-2 text-center font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {quotas.filter(q => q.profissional_externo_id === selectedExternoId).length === 0 ? (
                    <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Nenhuma cota encontrada.</td></tr>
                  ) : (
                    quotas.filter(q => q.profissional_externo_id === selectedExternoId).map(q => {
                      const prof = funcionarios.find((f: any) => f.id === q.profissional_interno_id);
                      const today = todayLocalStr();
                      const referenceDate = today < q.periodo_inicio ? q.periodo_inicio : today > q.periodo_fim ? q.periodo_fim : today;
                      const dayOfWeek = new Date(`${referenceDate}T12:00:00`).getDay();
                      const matchingAvailabilities = disponibilidades
                        .filter(d => d.profissionalId === q.profissional_interno_id && d.unidadeId === q.unidade_id
                          && referenceDate >= d.dataInicio && referenceDate <= d.dataFim && d.diasSemana.includes(dayOfWeek))
                        .map(d => ({ profissionalId: d.profissionalId, unidadeId: d.unidadeId, date: referenceDate,
                          horaInicio: d.horaInicio, horaFim: d.horaFim }));
                      const quotaType = classifyExternalQuotaForAvailabilities(q, referenceDate, matchingAvailabilities);
                      return (
                        <tr key={q.id} className="hover:bg-accent/5 transition-colors">
                          <td className="px-3 py-2 font-medium">
                            {prof?.nome || "—"}
                            <span className="block text-[10px] text-muted-foreground">{unidades.find(u => u.id === q.unidade_id)?.nome || "Unidade não informada"}</span>
                            <span className="block text-xs text-muted-foreground">{externalQuotaPeriodLabel(q)}</span>
                            {(!q.unidade_id || (q.turno !== "integral" && (!q.horario_inicio || !q.horario_fim || q.horario_inicio >= q.horario_fim))) &&
                              <span className="block text-[10px] text-destructive">Cota bloqueada para novos agendamentos; corrija na edição.</span>}
                          </td>
                          <td className="px-3 py-2">{q.especialidade || "—"}</td>
                          <td className="px-3 py-2">
                            <div className="flex flex-col">
                              <span className="capitalize">{q.turno}</span>
                              <span className="text-[10px] text-muted-foreground">{q.horario_inicio?.substring(0, 5)} - {q.horario_fim?.substring(0, 5)}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-xs">
                            {quotaType === "reserva_data_especifica" ? "Reserva em data específica" :
                              quotaType === "limite_periodo" ? "Limite durante o período" : "Configuração inválida"}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <div className="flex flex-col items-center">
                              <span className="font-bold">{q.vagas_total}</span>
                              <span className="text-[10px] text-muted-foreground">U: {q.vagas_usadas} | L: {q.vagas_total - q.vagas_usadas}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <Badge variant={q.ativo ? "default" : "secondary"} className="text-[10px] py-0 h-5">
                              {!q.ativo ? "INATIVA" : q.periodo_fim < today ? "ENCERRADA" : q.vagas_usadas >= q.vagas_total ? "ESGOTADA" : q.periodo_inicio > today ? "PROGRAMADA" : "ATIVA"}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1">
                              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleVerAgenda(q)} title="Ver Agenda">
                                <List className="w-3.5 h-3.5" />
                              </Button>
                              {canManage && <>
                                <Button size="sm" variant="outline" className="h-auto min-h-7 gap-1 whitespace-normal text-xs" onClick={() => handleRenewQuota(q)} title="Renovar / Nova Cota">
                                  <PlusCircle className="w-3.5 h-3.5 shrink-0" /> Renovar / Nova Cota
                                </Button>
                                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleEditQuota(q)} title="Editar">
                                  <Pencil className="w-3.5 h-3.5" />
                                </Button>
                                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleToggleQuotaStatus(q)} title={q.ativo ? "Desativar" : "Ativar"}>
                                  {q.ativo ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle className="w-3.5 h-3.5" />}
                                </Button>
                                <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Excluir"><Trash2 className="w-3.5 h-3.5" /></Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Excluir cota?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Profissional: {prof?.nome}<br />
                                      Vagas: {q.vagas_total}<br />
                                      {q.vagas_usadas > 0 ? "Esta cota possui agendamentos e será desativada em vez de excluída." : "Esta ação não pode ser desfeita."}
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                    <AlertDialogAction onClick={() => handleDeleteQuota(q)} className="bg-destructive text-destructive-foreground">Excluir</AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                                </AlertDialog>
                              </>}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Quota Dialog */}
      <Dialog open={quotaEditDialogOpen} onOpenChange={open => { if (!savingQuota) setQuotaEditDialogOpen(open); }}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{quotaEditMode === 'renew' ? 'Renovar / Nova Cota' : 'Editar Cota'}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="bg-accent/30 p-3 rounded-md mb-4">
              <p className="text-sm font-semibold">Profissional: {funcionarios.find((f: any) => f.id === selectedQuota?.profissional_interno_id)?.nome}</p>
              <p className="text-xs text-muted-foreground">{quotaEditMode === 'renew'
                ? 'A nova cota começa com 0 vagas usadas. A cota anterior e sua agenda serão preservadas.'
                : `Vagas usadas atualmente: ${selectedQuota?.vagas_usadas}`}</p>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2 space-y-2">
                <Label>Unidade da cota</Label>
                <Select value={quotaForm.unidade_id} disabled={quotaEditMode === 'renew'} onValueChange={v => setQuotaForm(p => ({ ...p, unidade_id: v }))}>
                  <SelectTrigger><SelectValue placeholder="Selecione a unidade" /></SelectTrigger>
                  <SelectContent>{unidadesVisiveis.map((u: any) => <SelectItem key={u.id} value={u.id}>{u.nome}</SelectItem>)}</SelectContent>
                </Select>
                {!selectedQuota?.unidade_id && <p className="text-xs text-destructive">Cota sem unidade: novos agendamentos ficam bloqueados até a correção.</p>}
              </div>
              {quotaEditMode === 'renew' && <div className="col-span-2 space-y-2">
                <Label>Validade da nova cota</Label>
                <Select value={renewWindowMode} onValueChange={(value: 'date' | 'period') => {
                  setRenewWindowMode(value);
                  setQuotaForm(p => ({ ...p, periodo_fim: value === 'date' ? p.periodo_inicio : '', horario_inicio: '', horario_fim: '' }));
                }}>
                  <SelectTrigger aria-label="Validade da nova cota"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="date">Data específica</SelectItem><SelectItem value="period">Período</SelectItem></SelectContent>
                </Select>
                {renewWindowMode === 'date' && <>
                  <Label htmlFor="renew-quota-date">Nova data *</Label>
                  <Input id="renew-quota-date" type="date" min={todayLocalStr()} value={quotaForm.periodo_inicio} onChange={e => setQuotaForm(p => ({ ...p, periodo_inicio: e.target.value, periodo_fim: e.target.value, horario_inicio: '', horario_fim: '' }))} />
                </>}
              </div>}
              <div className="space-y-2">
                <Label htmlFor="quota-total">Vagas Totais</Label>
                <Input 
                  id="quota-total"
                  type="number" 
                  min={quotaEditMode === 'renew' ? 1 : selectedQuota?.vagas_usadas || 1}
                  value={quotaForm.vagas_total} 
                  onChange={e => setQuotaForm(p => ({ ...p, vagas_total: Number(e.target.value) }))} 
                />
              </div>
              {quotaSpecificDate ? (
                <div className="col-span-2 space-y-2">
                  <Label>Disponibilidade nesta data</Label>
                  <Select
                    value={selectedQuotaAvailability?.id || ""}
                    onValueChange={id => {
                      const availability = quotaDateAvailabilities.find(d => d.id === id);
                      if (!availability) return;
                      setQuotaForm(p => ({
                        ...p,
                        horario_inicio: availability.horaInicio.slice(0, 5),
                        horario_fim: availability.horaFim.slice(0, 5),
                        turno: turnoForHours(availability.horaInicio, availability.horaFim),
                      }));
                    }}
                  >
                    <SelectTrigger aria-label="Disponibilidade nesta data"><SelectValue placeholder="Selecione uma disponibilidade válida" /></SelectTrigger>
                    <SelectContent>
                      {quotaDateAvailabilities.map(d => (
                        <SelectItem key={d.id} value={d.id}>
                          {turnoForHours(d.horaInicio, d.horaFim) === "manha" ? "Manhã" : turnoForHours(d.horaInicio, d.horaFim) === "tarde" ? "Tarde" : "Noite"}
                          {` • ${d.horaInicio.slice(0, 5)}–${d.horaFim.slice(0, 5)} • ${d.vagasPorDia} vagas/dia`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {quotaDateAvailabilities.length === 0 ? (
                    <p className="text-xs text-destructive">Este profissional não tem disponibilidade cadastrada para esta unidade e data. Ajuste a data ou corrija a disponibilidade antes de salvar a cota.</p>
                  ) : !selectedQuotaAvailability ? (
                    <p className="text-xs text-amber-700">O horário atual não coincide com a disponibilidade. Selecione uma faixa válida para esta data.</p>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-2">
                  <Label>Turno</Label>
                  <Select value={quotaForm.turno} onValueChange={v => setQuotaForm(p => ({ ...p, turno: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="manha">Manhã</SelectItem>
                      <SelectItem value="tarde">Tarde</SelectItem>
                      <SelectItem value="noite">Noite</SelectItem>
                      <SelectItem value="integral">Integral</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="quota-hour-start">Horário Início</Label>
                <Input id="quota-hour-start" type="time" value={quotaForm.horario_inicio} disabled={!!quotaSpecificDate} onChange={e => setQuotaForm(p => ({ ...p, horario_inicio: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="quota-hour-end">Horário Fim</Label>
                <Input id="quota-hour-end" type="time" value={quotaForm.horario_fim} disabled={!!quotaSpecificDate} onChange={e => setQuotaForm(p => ({ ...p, horario_fim: e.target.value }))} />
              </div>
              {(quotaEditMode !== 'renew' || renewWindowMode === 'period') && <><div className="space-y-2">
                <Label htmlFor="quota-period-start">Início Período</Label>
                <Input id="quota-period-start" type="date" min={quotaEditMode === 'renew' ? todayLocalStr() : undefined} value={quotaForm.periodo_inicio} onChange={e => setQuotaForm(p => ({ ...p, periodo_inicio: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="quota-period-end">Fim Período</Label>
                <Input id="quota-period-end" type="date" min={quotaForm.periodo_inicio || undefined} value={quotaForm.periodo_fim} onChange={e => setQuotaForm(p => ({ ...p, periodo_fim: e.target.value }))} />
              </div></>}
            </div>
            {quotaForm.periodo_inicio && quotaForm.periodo_fim && (
              <p className="text-xs rounded-md border bg-muted/40 p-2 text-muted-foreground">
                {quotaForm.periodo_inicio === quotaForm.periodo_fim
                  ? "Data específica: as vagas ficam reservadas na agenda deste dia para o profissional externo."
                  : "Período: as vagas são um limite total para todo o período (não é reserva diária) e usam a capacidade normal da agenda."}
              </p>
            )}

            {quotaEditMode !== 'renew' && <div className="flex items-center gap-2 py-2">
              <Checkbox id="quota-ativo" checked={quotaForm.ativo} onCheckedChange={c => setQuotaForm(p => ({ ...p, ativo: !!c }))} />
              <Label htmlFor="quota-ativo">Cota Ativa</Label>
            </div>}

            <div className="space-y-2">
              <Label htmlFor="quota-change-reason">{quotaEditMode === 'renew' ? 'Justificativa da renovação *' : 'Motivo da alteração *'}</Label>
              <Input id="quota-change-reason" value={quotaChangeReason} onChange={e => setQuotaChangeReason(e.target.value)} placeholder="Informe o motivo para auditoria" />
              <p className="text-xs text-muted-foreground">Obrigatório para auditoria (mínimo de 3 caracteres).</p>
            </div>

            <Button onClick={handleUpdateQuota} disabled={savingQuota} className="w-full gradient-primary text-primary-foreground">
              {savingQuota && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {quotaEditMode === 'renew' ? 'Criar Nova Cota' : 'Salvar Alterações'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Agenda/Appointments Dialog */}
      <Dialog open={agendaDialogOpen} onOpenChange={setAgendaDialogOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Agendamentos da Cota</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 max-h-[60vh] overflow-y-auto">
            {loadingAgenda ? (
              <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
            ) : agendaError ? <div role="alert" className="rounded-lg border p-3 text-sm text-destructive">{agendaError}{selectedQuota&&<Button size="sm" variant="outline" className="ml-2" onClick={()=>void handleVerAgenda(selectedQuota)}>Tentar novamente</Button>}</div> : quotaAppointments.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">Nenhum agendamento vinculado a esta cota.</div>
            ) : (
              <div className="rounded-md border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 border-b">
                    <tr>
                      <th className="px-3 py-2 text-left">Data/Hora</th>
                      <th className="px-3 py-2 text-left">Paciente</th>
                      <th className="px-3 py-2 text-left">Profissional</th>
                      <th className="px-3 py-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {quotaAppointments.map(app => (
                      <tr key={app.id}>
                        <td className="px-3 py-2">{app.data_agendamento ? new Date(`${app.data_agendamento}T12:00:00`).toLocaleDateString("pt-BR") : "—"} {app.horario}</td>
                        <td className="px-3 py-2 font-medium">{app.paciente_nome}</td>
                        <td className="px-3 py-2">{app.profissional_interno_nome}</td>
                        <td className="px-3 py-2 text-center">
                          <Badge variant="outline" className="text-[10px]">{app.status}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ProfissionaisExternos;
