import { patientCpfError } from '@/lib/patientCpf';
import { PORTAL_GUIDE_SECURITY, PORTAL_FIRST_ACCESS_HELP } from '@/lib/portalAssistance';
import { portalFirstAccessIdentity } from '../../supabase/functions/_shared/portal-credentials';
import { portalSafeTab, portalAllowedTabs, portalAppointmentSections, canPrintPortalReceipt, type PortalTab } from '@/lib/portalPermissionView';
import { isDiagnosticAppointment, getEffectiveDiagnosticStatus, getDiagnosticStatusLabel } from '@/lib/diagnosticExams';
import React, { useState, useEffect, useRef } from 'react';
import { parsePortalAccess, mergePortalQueue, type PortalQueueEntry } from '@/lib/portalPatientSecurity';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Calendar, Clock, User, FileText, LogOut, ArrowLeft, Loader2, MapPin, AlertCircle, List, Eye, EyeOff, KeyRound, UserCog, Mail, LifeBuoy, ShieldCheck, Smartphone } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { motion } from 'framer-motion';
import { openPrintDocument } from '@/lib/printLayout';
import { printComprovanteAgendamento } from '@/lib/printComprovanteAgendamento';
import { auditService } from '@/services/auditService';
import { PORTAL_PERMISSOES_PADRAO, type PortalPermissoes } from '@/types';
import DadosPacienteBlocos, { deserializeDadosPaciente, serializeDadosPaciente, emptyDadosPaciente, type DadosPacienteValue } from '@/components/DadosPacienteBlocos';

interface PacienteData {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  email: string;
}

interface AgendamentoData {
  id: string;
  data: string;
  hora: string;
  status: string;
  tipo: string;
  profissional_nome: string;
  unidade_id: string;
  custom_data?: Record<string, any>;
}

type FilaData = PortalQueueEntry;

const statusLabels: Record<string, { label: string; class: string }> = {
  pendente: { label: 'Pendente', class: 'bg-warning/10 text-warning' },
  confirmado: { label: 'Confirmado', class: 'bg-success/10 text-success' },
  confirmado_chegada: { label: 'Chegou', class: 'bg-emerald-500/10 text-emerald-600' },
  cancelado: { label: 'Cancelado', class: 'bg-destructive/10 text-destructive' },
  concluido: { label: 'Concluído', class: 'bg-info/10 text-info' },
  falta: { label: 'Falta', class: 'bg-destructive/10 text-destructive' },
  em_atendimento: { label: 'Em Atendimento', class: 'bg-primary/10 text-primary' },
  remarcado: { label: 'Remarcado', class: 'bg-muted text-muted-foreground' },
};

type RecoveryStep = 'none' | 'verify' | 'sent' | 'newpass' | 'done';
type FirstStep = 'none' | 'cpf' | 'choose' | 'id' | 'assisted' | 'sent';

const PortalPaciente: React.FC = () => {
  const navigate = useNavigate();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginForm, setLoginForm] = useState({ email: '', senha: '' });
  const [showLoginSenha, setShowLoginSenha] = useState(false);
  const [paciente, setPaciente] = useState<PacienteData | null>(null);
  const [agendamentos, setAgendamentos] = useState<AgendamentoData[]>([]);
  const [fila, setFila] = useState<FilaData[]>([]);
  const cancelPending = useRef(new Set<string>());
  const [unidades, setUnidades] = useState<any[]>([]);
  const [dados, setDados] = useState<DadosPacienteValue>(emptyDadosPaciente());
  const [savingDados, setSavingDados] = useState(false);
  const [perms, setPerms] = useState<PortalPermissoes>(PORTAL_PERMISSOES_PADRAO);
  const [activeTab,setActiveTab] = useState<PortalTab>('proximos');
  const [accessUnconfirmed,setAccessUnconfirmed] = useState(false);
  const retryAccess = useRef<(() => void) | null>(null);
  const sessionRevision = useRef(0);

  // Recovery state
  const [recoveryStep, setRecoveryStep] = useState<RecoveryStep>('none');
  const [credentialUserId, setCredentialUserId] = useState<string | null>(null);
  const [credentialEmail, setCredentialEmail] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recNovaSenha, setRecNovaSenha] = useState('');
  const [recConfirmar, setRecConfirmar] = useState('');
  const [showNova, setShowNova] = useState(false);
  const [showConfirmar, setShowConfirmar] = useState(false);
  const [recLoading, setRecLoading] = useState(false);
  const [recErro, setRecErro] = useState('');
  const [faStep, setFaStep] = useState<FirstStep>('none');
  const [faCpf, setFaCpf] = useState('');
  const [faNasc, setFaNasc] = useState('');
  const [faErro, setFaErro] = useState('');
  const [faLoading, setFaLoading] = useState(false);
  const firstRequest = useRef(false);

  useEffect(() => {
    // Supabase processes the signed recovery/confirmation link; never use the URL as authorization.
    void checkSession();
  }, []);

  const checkSession = async () => {
    const credentialLink = new URLSearchParams(window.location.search).get('credencial') === '1';
    try {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (credentialLink) {
        // A URL flag alone cannot authorize a password change.
        const verified = session && !error ? await supabase.auth.getUser() : null;
        if (verified && !verified.error && verified.data.user && verified.data.user.id === session?.user.id && verified.data.user.email_confirmed_at) {
          const accessCheck = await checkPortalAccess();
          if (accessCheck.allowed) {
            setCredentialUserId(verified.data.user.id);
            setCredentialEmail(verified.data.user.email || '');
            setRecoveryStep('newpass');
            return;
          }
        }
        setRecoveryStep('verify');
        setRecErro('Não foi possível validar o link e a conta do portal. Solicite outro link ou procure a unidade.');
        navigate('/portal', { replace: true });
        return;
      }
      if (session?.user && !error) {
        const accessCheck = await checkPortalAccess();
        if (!accessCheck.allowed) {
          await supabase.auth.signOut();
          toast.error(accessCheck.message);
          return;
        }
        await loadPacienteData(session.user.id);
      }
    } catch {
      toast.error('Não foi possível verificar sua sessão. Tente novamente.');
    } finally { setIsLoading(false); }
  };

  const checkPortalAccess = async (): Promise<{ allowed: boolean; message: string }> => {
    try {
      const { data, error } = await (supabase as any).rpc('get_portal_patient_status');
      if (error) throw error;
      const status = parsePortalAccess(data);
      if (status.allowed) { setPerms(status.permissoes); setAccessUnconfirmed(false); }
      return status;
    } catch {
      return { allowed: false, message: 'Não foi possível verificar seu acesso ao portal. Tente novamente ou procure a unidade de saúde.' };
    }
  };

  // A inscrição só existe durante uma sessão autorizada, para a ficha atual.
  useEffect(() => {
    if (!isLoggedIn || !paciente?.id || !perms.verFila || accessUnconfirmed) { setFila([]); return; }
    const patientId = paciente.id;
    let active = true;
    let revision = 0;
    let queue: FilaData[] = [];
    let initialized = false;
    const notify = (item: FilaData) => {
      try { navigator.vibrate?.([200, 100, 200, 100, 400]); } catch { /* dispositivo sem vibração */ }
      toast.warning(`Atenção! Você foi chamado para atendimento no setor: ${item.setor || 'atendimento'}.`, { duration: 12000 });
    };
    const apply = (item: FilaData) => {
      const result = mergePortalQueue(queue, item, patientId);
      queue = result.queue;
      setFila(queue);
      if (result.called) notify(item);
    };
    const refresh = async () => {
      const requestRevision = ++revision;
      const { data, error } = await (supabase as any).from('fila_espera')
        .select('id,paciente_id,posicao,status,hora_chegada,setor,profissional_id')
        .eq('paciente_id', patientId).in('status', ['aguardando', 'chamado']);
      if (!active || error || requestRevision !== revision) return;
      const next = (data || []) as FilaData[];
      if (initialized) next.filter(item => item.status === 'chamado' &&
        !queue.some(old => old.id === item.id && old.status === 'chamado')).forEach(notify);
      queue = next;
      initialized = true;
      setFila(queue);
    };
    const receive = (payload: { new: Record<string, unknown> }) => {
      if (!active) return;
      revision++;
      apply(payload.new as unknown as FilaData);
      // Se chegou um evento durante a carga inicial, recarrega os demais registros.
      if (!initialized) void refresh();
    };
    const channel = supabase.channel('portal-fila-' + patientId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'fila_espera', filter: 'paciente_id=eq.' + patientId }, receive)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'fila_espera', filter: 'paciente_id=eq.' + patientId }, receive)
      .subscribe(status => { if (status === 'SUBSCRIBED' && active) void refresh(); });
    void refresh();
    const onFocus = () => { if (active) void refresh(); };
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onFocus);
    // Reconcilia também remoções e quedas de conexão sem confiar em DELETE sem filtro.
    const timer = window.setInterval(onFocus, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onFocus);
      void supabase.removeChannel(channel);
    };
  }, [isLoggedIn, paciente?.id, perms.verFila, accessUnconfirmed]);

  const loadPacienteData = async (authUserId: string) => {
    const revision = ++sessionRevision.current;
    const { data: pac } = await (supabase as any).from('pacientes').select('*').eq('auth_user_id', authUserId).single();
    if(revision!==sessionRevision.current) return;
    if (!pac) { await supabase.auth.signOut(); setIsLoggedIn(false); toast.error('Não foi possível localizar sua ficha com segurança. Procure a unidade.'); return; }
    setPaciente(pac); setIsLoggedIn(true);
    setDados(deserializeDadosPaciente(pac));
    const { data: ags } = await (supabase as any).from('agendamentos').select('id,data,hora,status,tipo,profissional_nome,unidade_id,custom_data').eq('paciente_id', pac.id).order('data', { ascending: false });
    if(revision!==sessionRevision.current) return;
    if (ags) setAgendamentos(ags);
    const { data: unis } = await (supabase as any).from('unidades').select('*');
    if (revision===sessionRevision.current && unis) setUnidades(unis);
  };

  const handleLogin = async () => {
    if (!loginForm.email || !loginForm.senha) { toast.error('Preencha CPF ou e-mail e a senha.'); return; }
    setLoginLoading(true);
    const cpfDigits = loginForm.email.replace(/\D/g, '');
    if (!loginForm.email.includes('@') && cpfDigits.length === 11) {
      try {
        const { data, error } = await supabase.functions.invoke('patient-first-access', { body: { action: 'login_cpf', cpf: cpfDigits, senha: loginForm.senha } });
        if (error || !data?.success || !(await applyCpfSession(data.session))) {
          let msg = 'CPF ou senha incorretos.';
          try { const b = await (error as any)?.context?.json?.(); if (b?.error) msg = b.error; } catch { /* sem detalhe */ }
          toast.error(msg);
        }
      } catch { toast.error('Erro ao conectar.'); }
      setLoginLoading(false); return;
    }
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: loginForm.email.trim().toLowerCase(), password: loginForm.senha });
      if (error) { toast.error('E-mail ou senha incorretos.'); setLoginLoading(false); return; }
      if (data.session?.user) {
        // Check portal access before allowing login
        const accessCheck = await checkPortalAccess();
        if (!accessCheck.allowed) {
          await supabase.auth.signOut();
          toast.error(accessCheck.message);
          setLoginLoading(false);
          return;
        }
        await loadPacienteData(data.session.user.id);
      }
    } catch { toast.error('Erro ao conectar.'); }
    setLoginLoading(false);
  };

  const clearPortalSession = () => {
    sessionRevision.current++; setAccessUnconfirmed(false); setActiveTab('proximos');
    setIsLoggedIn(false); setPaciente(null); setAgendamentos([]); setFila([]);
    setDados(emptyDadosPaciente()); setUnidades([]);
  };
  const handleLogout = async () => { clearPortalSession(); await supabase.auth.signOut(); };

  useEffect(() => {
    if (!isLoggedIn || !paciente?.id) return;
    let active = true;
    let checking = false;
    const revalidate = async () => {
      if (!active || checking) return;
      if (!navigator.onLine) { setAccessUnconfirmed(true); return; }
      checking = true;
      try {
        const { data, error } = await (supabase as any).rpc('get_portal_patient_status');
        if (!active) return;
        if (error) { setAccessUnconfirmed(true); return; }
        const status = parsePortalAccess(data);
        if (!status.allowed || data.paciente_id !== paciente.id) {
          clearPortalSession();
          toast.error(status.message || 'Seu acesso ao portal foi alterado. Entre novamente.');
          await supabase.auth.signOut();
        } else {
          setPerms(status.permissoes); setAccessUnconfirmed(false);
        }
      } catch { if(active) setAccessUnconfirmed(true); } finally { checking = false; }
    };
    retryAccess.current = () => { void revalidate(); };
    const onOffline = () => { if(active) setAccessUnconfirmed(true); };
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', revalidate);
    window.addEventListener('online', revalidate);
    const timer = window.setInterval(revalidate, 30000);
    return () => {
      active = false; retryAccess.current = null;
      window.removeEventListener('offline', onOffline);
      window.clearInterval(timer);
      window.removeEventListener('focus', revalidate);
      window.removeEventListener('online', revalidate);
    };
  }, [isLoggedIn, paciente?.id]);

  const handleSalvarDados = async () => {
    if (accessUnconfirmed || !perms.editarDados) { toast.error('Edição de dados desativada pela unidade.'); return; }
    const revision = sessionRevision.current;
    if (!dados.nome || !dados.telefone) { toast.error('Nome e telefone são obrigatórios.'); return; }
    const cpfError = patientCpfError(dados.cpf, { previousCpf: paciente?.cpf ?? "" });
    if (cpfError) { toast.error(cpfError); return; }
    setSavingDados(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) { toast.error('Sessão expirada.'); setSavingDados(false); return; }
      const payload = serializeDadosPaciente(dados, paciente ? (paciente as any).custom_data : {});
      // Não permite alterar e-mail (é o login)
      delete (payload as any).email;
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/public-scheduling?action=update-patient`,
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, 'Authorization': `Bearer ${token}` }, body: JSON.stringify(payload) },
      );
      const json = await res.json();
      if(revision!==sessionRevision.current) return;
      if (!res.ok || json?.error || json?.success !== true || json?.id !== paciente?.id) { toast.error(json?.error || 'Erro ao salvar.'); setSavingDados(false); return; }
      toast.success('Dados atualizados com sucesso!');
      const { data: pac } = await (supabase as any).from('pacientes').select('*').eq('id', json.id).single();
      if (pac && revision===sessionRevision.current && pac.id===paciente?.id) { setPaciente(pac); setDados(deserializeDadosPaciente(pac)); }
    } catch (e) {
      console.error(e);
      toast.error('Erro ao salvar dados.');
    } finally { setSavingDados(false); }
  };

  const handleCancelar = async (agId: string) => {
    if (accessUnconfirmed || !perms.verProximas || !perms.cancelar) { toast.error('Cancelamento pelo portal desativado. Procure a unidade.'); return; }
    if (cancelPending.current.has(agId)) return;
    cancelPending.current.add(agId);
    const revision = sessionRevision.current;
    try {
      const appointment = agendamentos.find(a => a.id === agId);
      if (!appointment) { toast.error('Agendamento não encontrado. Atualize a página e tente novamente.'); return; }
      const { data, error } = await (supabase as any).rpc('cancel_portal_appointment', {
        p_agendamento_id: agId,
        p_motivo: 'Cancelamento solicitado pelo próprio paciente no Portal do Paciente',
      });
      if(revision!==sessionRevision.current) return;
      if (error) throw error;
      if (data?.id !== agId) throw new Error('Não foi possível confirmar o cancelamento. Atualize a página.');
      setAgendamentos(prev => prev.map(a => a.id === agId ? { ...a, status: 'cancelado' } : a));
      toast.success('Agendamento cancelado com sucesso.');
    } catch (error: any) {
      console.error('[PortalPaciente] Erro ao cancelar agendamento:', error);
      toast.error(error?.message || 'Não foi possível cancelar o agendamento. Tente novamente ou procure a unidade.');
    } finally {
      cancelPending.current.delete(agId);
    }
  };

  const getUnidadeNome = (id: string) => unidades.find(u => u.id === id)?.nome || '';

  const handlePrintComprovante = async (ag: AgendamentoData) => {
    if (accessUnconfirmed || !paciente || !canPrintPortalReceipt(perms,portalAppointmentSections(ag,new Date()))) return;
    const revision = sessionRevision.current;
    try {
      const {data,error} = await (supabase as any).rpc('get_portal_patient_status');
      if(revision!==sessionRevision.current) return;
      const status = parsePortalAccess(data);
      if(error || !status.allowed || data?.paciente_id!==paciente.id || !canPrintPortalReceipt(status.permissoes,portalAppointmentSections(ag,new Date()))) {
        if(!error && status.allowed && data?.paciente_id===paciente.id) setPerms(status.permissoes);
        else setAccessUnconfirmed(true);
        toast.error('Não foi possível confirmar a autorização para emitir o comprovante.'); return;
      }
    } catch { if(revision===sessionRevision.current) {setAccessUnconfirmed(true);toast.error('Não foi possível conferir a autorização.');} return; }
    const unidade: any = unidades.find(u => u.id === ag.unidade_id);
    printComprovanteAgendamento({
      id: ag.id, data: ag.data, hora: ag.hora, tipo: ag.tipo, status: ag.status,
      profissionalNome: ag.profissional_nome,
      pacienteNome: paciente?.nome, pacienteCpf: paciente?.cpf, pacienteCns: (paciente as any)?.cns,
      unidadeNome: unidade?.nome, unidadeEndereco: unidade?.endereco, unidadeTelefone: unidade?.telefone,
    });
  };

  const handleVerifyRecovery = async () => {
    setRecErro('');
    const email = recEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setRecErro('Informe um e-mail válido.'); return; }
    setRecLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: new URL('/portal?credencial=1', window.location.origin).href,
      });
      if (error) { setRecErro('Não foi possível solicitar o link agora. Aguarde e tente novamente ou procure a unidade.'); return; }
      setRecoveryStep('sent');
    } catch { setRecErro('Erro ao conectar ao servidor.'); }
    finally { setRecLoading(false); }
  };

  const cancelRecovery = async () => {
    if (recLoading) return;
    if (credentialUserId) await supabase.auth.signOut({ scope: 'local' });
    setCredentialUserId(null); setCredentialEmail(''); setRecoveryStep('none'); setRecErro('');
    setRecNovaSenha(''); setRecConfirmar(''); setRecEmail('');
    if (new URLSearchParams(window.location.search).has('credencial')) navigate('/portal', { replace: true });
  };

  const handleResetPassword = async () => {
    setRecErro('');
    if (!credentialUserId) { setRecErro('Abra o link recebido no e-mail cadastrado.'); return; }
    if (recNovaSenha.length < 8 || recNovaSenha.length > 100) { setRecErro('A senha deve ter entre 8 e 100 caracteres.'); return; }
    if (recNovaSenha !== recConfirmar) { setRecErro('As senhas não conferem.'); return; }
    setRecLoading(true);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user || user.id !== credentialUserId || !user.email_confirmed_at || !(await checkPortalAccess()).allowed) {
        setRecErro('A sessão de recuperação não é válida. Solicite outro link ou procure a unidade.');
        return;
      }
      const { error } = await supabase.auth.updateUser({ password: recNovaSenha });
      if (error) { setRecErro('Não foi possível redefinir a senha. Solicite outro link ou procure a unidade.'); return; }
      // Password was changed by the authenticated user, not by a privileged public endpoint.
      const { error: logoutError } = await supabase.auth.signOut({ scope: 'global' });
      setCredentialUserId(null); setCredentialEmail(''); setRecNovaSenha(''); setRecConfirmar(''); setRecEmail('');
      navigate('/portal', { replace: true });
      setRecoveryStep('done');
      if (logoutError) toast.warning('Senha alterada; não foi possível confirmar o encerramento das outras sessões.');
      else toast.success('Senha alterada com sucesso!');
    } catch { setRecErro('Erro ao conectar ao servidor.'); }
    finally { setRecLoading(false); }
  };

  const [faSenha, setFaSenha] = useState('');
  const [faSenha2, setFaSenha2] = useState('');
  const applyCpfSession = async (session: { access_token: string; refresh_token: string } | null | undefined) => {
    if (!session) return false;
    const { data, error } = await supabase.auth.setSession(session);
    if (error || !data.session?.user) return false;
    const accessCheck = await checkPortalAccess();
    if (!accessCheck.allowed) { await supabase.auth.signOut(); toast.error(accessCheck.message); return true; }
    await loadPacienteData(data.session.user.id);
    return true;
  };
  const handleActivateCpf = async () => {
    setFaErro('');
    if (firstRequest.current) return;
    const identity = portalFirstAccessIdentity(faCpf, faNasc);
    if (!identity) { setFaErro('Confira o CPF (11 números) e a data de nascimento.'); return; }
    if (faSenha.length < 8 || !/[A-Za-z]/.test(faSenha) || !/\d/.test(faSenha)) { setFaErro('A senha deve ter pelo menos 8 caracteres, com letras e números.'); return; }
    if (faSenha !== faSenha2) { setFaErro('As senhas não coincidem.'); return; }
    firstRequest.current = true; setFaLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('patient-first-access', { body: { action: 'activate_cpf', cpf: identity.cpf, dataNascimento: identity.birth, senha: faSenha } });
      if (error || !data?.success) {
        let msg = 'Não foi possível ativar o acesso. Confira os dados ou procure a unidade.';
        try { const b = await (error as any)?.context?.json?.(); if (b?.error) msg = b.error; } catch { /* sem detalhe */ }
        setFaErro(msg); return;
      }
      setFaCpf(''); setFaNasc(''); setFaSenha(''); setFaSenha2('');
      if (await applyCpfSession(data.session)) { setFaStep('none'); toast.success('Acesso ativado!'); }
      else { setFaStep('none'); toast.success('Acesso ativado. Entre com seu CPF e senha.'); }
    } catch { setFaErro('Erro ao conectar ao servidor.'); }
    finally { firstRequest.current = false; setFaLoading(false); }
  };

  const resetFirst = () => { setFaStep('none'); setFaCpf(''); setFaNasc(''); setFaSenha(''); setFaSenha2(''); setFaErro(''); };
  const handleFirstVerify = async () => {
    setFaErro('');
    if (firstRequest.current) return;
    const identity = portalFirstAccessIdentity(faCpf, faNasc);
    if (!identity) { setFaErro('Confira o CPF (11 números) e a data de nascimento.'); return; }
    firstRequest.current = true;
    setFaLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('patient-first-access', {
        body: { action: 'request_invite', cpf: identity.cpf, dataNascimento: identity.birth },
      });
      if (error || !data?.success) { setFaErro('Não foi possível solicitar o primeiro acesso. Tente novamente ou procure a unidade.'); return; }
      setFaCpf(''); setFaNasc(''); setFaStep('sent');
    } catch { setFaErro('Erro ao conectar ao servidor.'); }
    finally { firstRequest.current = false; setFaLoading(false); }
  };

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  // Login screen
  if (!isLoggedIn) {
    if (faStep !== 'none') {
      return (
        <div className="min-h-screen bg-background">
          <div className="gradient-hero text-primary-foreground py-8">
            <div className="container mx-auto px-4">
              <button onClick={resetFirst} disabled={faLoading} className="inline-flex items-center text-sm opacity-70 hover:opacity-100 mb-4">
                <ArrowLeft className="w-4 h-4 mr-1" />Voltar ao login
              </button>
              <h1 className="text-2xl md:text-3xl font-bold font-display">Primeiro Acesso</h1>
              <p className="opacity-80 mt-1">Ative seu acesso ao Portal do Paciente</p>
            </div>
          </div>
          <div className="container mx-auto px-4 py-6 sm:py-8 max-w-lg">
            <Card className="shadow-elevated border-0">
              <CardContent className="p-4 sm:p-6 space-y-4">
                {faStep === 'choose' ? (
                  <>
                    <div className="flex items-start gap-3 rounded-xl bg-primary/5 p-4">
                      <ShieldCheck className="w-6 h-6 text-primary shrink-0" />
                      <div><h2 className="font-semibold">Escolha como começar</h2><p className="text-sm text-muted-foreground">Seu cadastro de saúde já existente será utilizado. Não é necessário criar outra ficha.</p></div>
                    </div>
                    <button type="button" onClick={() => { setFaErro(''); setFaStep('cpf'); }} className="w-full flex items-start gap-3 rounded-xl border-2 border-primary/40 p-4 text-left hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                      <KeyRound className="w-6 h-6 text-primary shrink-0" />
                      <span><strong>Ativar com CPF e data de nascimento</strong><span className="block mt-1 text-sm text-muted-foreground">Confirme seus dados da ficha e crie sua senha. Depois entre com CPF e senha.</span></span>
                    </button>
                    <button type="button" onClick={() => { setFaErro(''); setFaStep('id'); }} className="w-full flex items-start gap-3 rounded-xl border p-4 text-left hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                      <Mail className="w-6 h-6 text-primary shrink-0" />
                      <span><strong>Tenho e-mail cadastrado</strong><span className="block mt-1 text-sm text-muted-foreground">Solicite um link seguro usando CPF e data de nascimento, sem aprovação manual.</span></span>
                    </button>
                    <button type="button" onClick={() => setFaStep('assisted')} className="w-full flex items-start gap-3 rounded-xl border p-4 text-left hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                      <LifeBuoy className="w-6 h-6 text-primary shrink-0" />
                      <span><strong>Não tenho e-mail cadastrado ou preciso de ajuda</strong><span className="block mt-1 text-sm text-muted-foreground">Veja como atualizar sua ficha na unidade e ativar sua conta.</span></span>
                    </button>
                    <div className="flex items-start gap-3 rounded-xl border border-dashed p-4 text-muted-foreground">
                      <Smartphone className="w-6 h-6 shrink-0" />
                      <div><p className="font-medium text-foreground">Celular por código de confirmação</p><p className="text-sm">Ainda não disponível. A ativação por telefone depende de um canal de verificação seguro.</p></div>
                    </div>
                    <Button type="button" variant="ghost" className="w-full" onClick={() => { resetFirst(); setRecoveryStep('verify'); setRecErro(''); }}>Já tenho conta ou esqueci a senha</Button>
                  </>
                ) : faStep === 'assisted' ? (
                  <>
                    <div className="flex items-start gap-3"><LifeBuoy className="w-7 h-7 text-primary shrink-0" /><div><h2 className="font-semibold">Atendimento assistido</h2><p className="text-sm text-muted-foreground">Sem e-mail, sem CPF ou sem acesso ao contato cadastrado?</p></div></div>
                    <ol className="space-y-3 text-sm">{PORTAL_FIRST_ACCESS_HELP.map((step, index) => <li key={step} className="flex gap-3"><span className="shrink-0 rounded-full w-6 h-6 flex items-center justify-center bg-primary/10 text-primary font-semibold">{index + 1}</span><span>{step}</span></li>)}</ol>
                    <p className="rounded-lg bg-muted p-3 text-sm">{PORTAL_GUIDE_SECURITY}</p>
                    <Button type="button" className="w-full" onClick={() => setFaStep('id')}>Já atualizei meu e-mail — solicitar link</Button>
                    <Button type="button" variant="outline" className="w-full" onClick={() => setFaStep('choose')}>Voltar às opções</Button>
                  </>
                ) : faStep === 'cpf' ? (
                  <>
                    <div className="flex gap-3 items-start"><KeyRound className="w-6 h-6 text-primary shrink-0" /><div><h2 className="font-semibold">Ativar com CPF</h2><p className="text-sm text-muted-foreground">Informe os dados da sua ficha na unidade e crie uma senha.</p></div></div>
                    <div><Label htmlFor="portal-cpf-cpf">CPF</Label><Input id="portal-cpf-cpf" value={faCpf} onChange={e => setFaCpf(e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="Somente números" inputMode="numeric" maxLength={11} disabled={faLoading} autoComplete="off" /></div>
                    <div><Label htmlFor="portal-cpf-birth">Data de nascimento</Label><Input id="portal-cpf-birth" type="date" value={faNasc} onChange={e => setFaNasc(e.target.value)} disabled={faLoading} autoComplete="bday" /></div>
                    <div><Label htmlFor="portal-cpf-pass">Crie uma senha</Label><Input id="portal-cpf-pass" type="password" value={faSenha} onChange={e => setFaSenha(e.target.value)} placeholder="Mínimo 8, com letras e números" disabled={faLoading} autoComplete="new-password" /></div>
                    <div><Label htmlFor="portal-cpf-pass2">Repita a senha</Label><Input id="portal-cpf-pass2" type="password" value={faSenha2} onChange={e => setFaSenha2(e.target.value)} disabled={faLoading} autoComplete="new-password" onKeyDown={e => e.key === 'Enter' && handleActivateCpf()} /></div>
                    {faErro && <p role="alert" className="text-sm text-destructive text-center">{faErro}</p>}
                    <Button onClick={handleActivateCpf} className="w-full gradient-primary text-primary-foreground" disabled={faLoading}>
                      {faLoading && <Loader2 className="w-4 h-4 animate-spin mr-2" />} Ativar e entrar
                    </Button>
                    <Button type="button" variant="ghost" className="w-full" disabled={faLoading} onClick={() => { setFaCpf(""); setFaNasc(""); setFaSenha(""); setFaSenha2(""); setFaErro(""); setFaStep("choose"); }}>Voltar às opções</Button>
                  </>
                ) : faStep === 'id' ? (
                  <>
                    <div className="flex gap-3 items-start"><Mail className="w-6 h-6 text-primary shrink-0" /><div><h2 className="font-semibold">Ativação por e-mail</h2><p className="text-sm text-muted-foreground">Informe os dados da sua ficha para solicitar um link ao e-mail já cadastrado na unidade.</p></div></div>
                    <div><Label htmlFor="portal-fa-cpf">CPF</Label><Input id="portal-fa-cpf" value={faCpf} onChange={e => setFaCpf(e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="000.000.000-00" inputMode="numeric" maxLength={14} disabled={faLoading} autoComplete="off" /></div>
                    <div><Label htmlFor="portal-fa-birth">Data de nascimento</Label><Input id="portal-fa-birth" type="date" value={faNasc} onChange={e => setFaNasc(e.target.value)} disabled={faLoading} autoComplete="bday" /></div>
                    {faErro && <p role="alert" className="text-sm text-destructive text-center">{faErro}</p>}
                    <Button onClick={handleFirstVerify} className="w-full gradient-primary text-primary-foreground" disabled={faLoading}>
                      {faLoading && <Loader2 className="w-4 h-4 animate-spin mr-2" />} Solicitar link seguro
                    </Button>
                    <Button type="button" variant="ghost" className="w-full" disabled={faLoading} onClick={() => { setFaCpf(""); setFaNasc(""); setFaErro(""); setFaStep("choose"); }}>Voltar às opções</Button>
                  </>
                ) : (
                  <>
                    <p role="status" className="text-sm font-medium">Solicitação recebida</p>
                    <p className="text-sm text-muted-foreground">Se o cadastro estiver apto, um link será enviado ao e-mail registrado. Confira também a caixa de spam. Se já possui acesso, use a recuperação de senha. Se não recebeu o link, procure a unidade.</p>
                    <Button type="button" variant="outline" className="w-full" onClick={() => setFaStep("assisted")}>Não recebi o link — preciso de ajuda</Button>
                    <Button type="button" variant="ghost" className="w-full" onClick={() => { resetFirst(); setRecoveryStep("verify"); setRecErro(""); }}>Recuperar senha de conta existente</Button>
                    <Button onClick={resetFirst} variant="outline" className="w-full">Voltar ao login</Button>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      );
    }

    // Recovery flow
    if (recoveryStep !== 'none') {
      return (
        <div className="min-h-screen bg-background">
          <div className="gradient-hero text-primary-foreground py-8">
            <div className="container mx-auto px-4">
              <button onClick={() => void cancelRecovery()} disabled={recLoading} className="inline-flex items-center text-sm opacity-70 hover:opacity-100 mb-4">
                <ArrowLeft className="w-4 h-4 mr-1" />Voltar ao login
              </button>
              <h1 className="text-2xl md:text-3xl font-bold font-display">Recuperar Senha</h1>
              <p className="opacity-80 mt-1">Portal do Paciente — SMS Oriximiná</p>
            </div>
          </div>
          <div className="container mx-auto px-4 py-8 max-w-md">
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              <Card className="shadow-elevated border-0">
                <CardContent className="p-6 space-y-4">
                  <div className="text-center mb-2">
                    <div className="w-14 h-14 rounded-full gradient-primary flex items-center justify-center mx-auto mb-3">
                      <KeyRound className="w-7 h-7 text-primary-foreground" />
                    </div>
                  </div>

                  {recoveryStep === 'done' ? (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center space-y-3">
                      <p className="text-success font-semibold">✅ Senha alterada com sucesso!</p>
                      <p className="text-sm text-muted-foreground">Você já pode fazer login com a nova senha.</p><Button variant="outline" className="w-full" onClick={() => void cancelRecovery()}>Voltar ao login</Button>
                    </motion.div>
                  ) : recoveryStep === 'sent' ? (
                    <div className="space-y-3 text-center">
                      <p className="font-medium">Confira seu e-mail</p>
                      <p className="text-sm text-muted-foreground">Se existir uma conta para esse e-mail, você receberá um link seguro. Confira o spam. Caso não tenha acesso ao e-mail cadastrado, procure a unidade.</p>
                      <Button variant="outline" className="w-full" onClick={() => void cancelRecovery()}>Voltar ao login</Button>
                    </div>
                  ) : recoveryStep === 'verify' ? (
                    <div className="space-y-4">
                      <div><Label>E-mail cadastrado</Label><Input type="email" value={recEmail} onChange={e => setRecEmail(e.target.value)} placeholder="CPF ou seu@email.com" /></div>
                      {recErro && <p className="text-sm text-destructive text-center">{recErro}</p>}
                      <Button onClick={handleVerifyRecovery} className="w-full gradient-primary text-primary-foreground" disabled={recLoading}>
                        {recLoading && <Loader2 className="w-4 h-4 animate-spin mr-2" />} Enviar link seguro
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-sm text-muted-foreground">Defina uma nova senha para a conta autenticada: <strong>{credentialEmail}</strong>.</p>
                      <div>
                        <Label>Nova senha</Label>
                        <div className="relative">
                          <Input type={showNova ? 'text' : 'password'} value={recNovaSenha} onChange={e => setRecNovaSenha(e.target.value)} placeholder="Mínimo 8 caracteres" autoComplete="new-password" />
                          <button type="button" onClick={() => setShowNova(!showNova)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                            {showNova ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <Label>Confirmar nova senha</Label>
                        <div className="relative">
                          <Input type={showConfirmar ? 'text' : 'password'} value={recConfirmar} onChange={e => setRecConfirmar(e.target.value)} placeholder="Repita a senha" autoComplete="new-password" />
                          <button type="button" onClick={() => setShowConfirmar(!showConfirmar)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                            {showConfirmar ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </div>
                      {recErro && <p className="text-sm text-destructive text-center">{recErro}</p>}
                      <Button onClick={handleResetPassword} className="w-full gradient-primary text-primary-foreground" disabled={recLoading}>
                        {recLoading && <Loader2 className="w-4 h-4 animate-spin mr-2" />} Salvar nova senha
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-background">
        <div className="gradient-hero text-primary-foreground py-8">
          <div className="container mx-auto px-4">
            <Link to="/" className="inline-flex items-center text-sm opacity-70 hover:opacity-100 mb-4">
              <ArrowLeft className="w-4 h-4 mr-1" />Voltar
            </Link>
            <h1 className="text-2xl md:text-3xl font-bold font-display">Portal do Paciente</h1>
            <p className="opacity-80 mt-1">SMS Oriximiná — Acesse seus agendamentos</p>
          </div>
        </div>
        <div className="container mx-auto px-4 py-8 max-w-md">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <Card className="shadow-elevated border-0">
              <CardContent className="p-6 space-y-4">
                <div className="text-center mb-2">
                  <div className="w-14 h-14 rounded-full gradient-primary flex items-center justify-center mx-auto mb-3">
                    <User className="w-7 h-7 text-primary-foreground" />
                  </div>
                  <h2 className="text-lg font-bold font-display text-foreground">Entrar no Portal</h2>
                  <p className="text-sm text-muted-foreground">Use seu CPF (ou e-mail) e sua senha</p>
                </div>
                <div><Label htmlFor="portal-login-id">CPF ou e-mail</Label><Input id="portal-login-id" type="text" autoComplete="username" value={loginForm.email} onChange={e => setLoginForm(p => ({ ...p, email: e.target.value }))} placeholder="seu@email.com" /></div>
                <div>
                  <Label>Senha</Label>
                  <div className="relative">
                    <Input type={showLoginSenha ? 'text' : 'password'} value={loginForm.senha} onChange={e => setLoginForm(p => ({ ...p, senha: e.target.value }))} placeholder="••••••••" className="pr-10"
                      onKeyDown={e => e.key === 'Enter' && handleLogin()} />
                    <button type="button" onClick={() => setShowLoginSenha(!showLoginSenha)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      {showLoginSenha ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                <Button onClick={handleLogin} className="w-full gradient-primary text-primary-foreground" disabled={loginLoading}>
                  {loginLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  {loginLoading ? 'Entrando...' : 'Entrar'}
                </Button>
                <button type="button" onClick={() => { setRecoveryStep('verify'); setRecErro(''); }} className="w-full text-sm text-primary hover:underline">
                  Esqueci minha senha
                </button>
                <Button type="button" variant="outline" className="w-full" onClick={() => { setFaStep('choose'); setFaErro(''); }}>
                  Primeiro acesso? Ative sua conta
                </Button>
                <details className="rounded-lg border border-border p-3 text-sm">
                  <summary className="cursor-pointer font-semibold text-foreground">Precisa de ajuda para acessar?</summary>
                  <div className="mt-3 space-y-3 leading-relaxed">
                    <p><strong>Primeiro acesso:</strong> toque em Primeiro acesso, informe CPF e data de nascimento e crie sua senha. Nas próximas vezes, entre com CPF e senha.</p>
                    <p><strong>Esqueceu a senha?</strong> solicite um link pelo botão Esqueci minha senha.</p>
                    <p><strong>Sem CPF, e-mail acessível ou internet?</strong> procure sua unidade de saúde com um documento de identificação. A equipe poderá orientar a atualização da ficha existente. O atendimento presencial continua disponível.</p>
                    <p className="text-muted-foreground">{PORTAL_GUIDE_SECURITY}</p>
                  </div>
                </details>
                <p className="text-xs text-center text-muted-foreground">Ainda não tem ficha? Procure sua unidade de saúde. Você também pode consultar o <Link to="/agendar" className="text-primary underline">agendamento público</Link>. Agendar uma consulta não comprova ativação do portal.</p>
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </div>
    );
  }

  // Portal dashboard
  const now = new Date();
  const futureAgendamentos = perms.verProximas ? agendamentos.filter(a=>portalAppointmentSections(a,now).future) : [];
  const examesPaciente = agendamentos.filter(isDiagnosticAppointment);
  const pastAgendamentos = perms.verHistorico ? agendamentos.filter(a=>portalAppointmentSections(a,now).past) : [];
  const selectedTab = portalSafeTab(activeTab,perms);

  return (
    <div className="min-h-screen bg-background">
      <div className="gradient-hero text-primary-foreground py-6">
        <div className="container mx-auto px-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl md:text-2xl font-bold font-display">{accessUnconfirmed ? 'Portal do Paciente' : 'Olá, ' + (paciente?.nome?.split(' ')[0] || '') + '!'}</h1>
            <p className="opacity-80 text-sm">Portal do Paciente — SMS Oriximiná</p>
          </div>
          <Button variant="ghost" size="sm" onClick={handleLogout} className="text-primary-foreground/80 hover:text-primary-foreground">
            <LogOut className="w-4 h-4 mr-1" /> Sair
          </Button>
        </div>
      </div>

      <div className="container mx-auto px-4 py-6 max-w-3xl">
        {accessUnconfirmed ? <Card><CardContent className="p-6 space-y-3 text-center"><AlertCircle className="h-6 w-6 mx-auto text-muted-foreground"/><p className="font-medium">Não foi possível confirmar seu acesso agora.</p><p className="text-sm text-muted-foreground">Seus dados estão temporariamente ocultos. Confira sua conexão e tente novamente.</p><Button variant="outline" onClick={()=>retryAccess.current?.()}>Verificar novamente</Button></CardContent></Card> :
        <Tabs value={selectedTab} onValueChange={value=>{if(portalAllowedTabs(perms).includes(value as PortalTab))setActiveTab(value as PortalTab);}} className="space-y-4">
          <TabsList className="flex w-full [&>*]:flex-1">
            {perms.verProximas && <TabsTrigger value="proximos" className="text-xs sm:text-sm">
              <Calendar className="w-4 h-4 mr-1 hidden sm:inline" /> Próximas ({futureAgendamentos.length})
            </TabsTrigger>}
            {perms.verHistorico && <TabsTrigger value="historico" className="text-xs sm:text-sm">
              <FileText className="w-4 h-4 mr-1 hidden sm:inline" /> Histórico
            </TabsTrigger>}
            {perms.verFila && <TabsTrigger value="fila" className="text-xs sm:text-sm">
              <List className="w-4 h-4 mr-1 hidden sm:inline" /> Fila ({fila.length})
            </TabsTrigger>}
            <TabsTrigger value="exames" className="text-xs sm:text-sm"><FileText className="w-4 h-4 mr-1 hidden sm:inline" /> Meus Exames ({examesPaciente.length})</TabsTrigger>
            <TabsTrigger value="dados" className="text-xs sm:text-sm">
              <UserCog className="w-4 h-4 mr-1 hidden sm:inline" /> Meus Dados
            </TabsTrigger>
          </TabsList>

          <TabsContent value="exames" className="space-y-3">
            {examesPaciente.length === 0 ? (
              <Card className="shadow-card border-0"><CardContent className="p-8 text-center text-muted-foreground">Você ainda não possui exames diagnósticos agendados.</CardContent></Card>
            ) : examesPaciente.map(exame => {
              const examStatus = getEffectiveDiagnosticStatus(exame);
              const laudo = exame.custom_data?.laudo;
              const statusText: Record<string, string> = { agendado: "Agendado", paciente_chegou: "Paciente chegou", exame_realizado_em_laudo: "Em análise técnica", laudo_liberado: "Laudo pronto para consulta", cancelado: "Cancelado" };
              return <Card key={exame.id} className="shadow-card border-0"><CardContent className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2"><strong>{exame.custom_data?.exame_nome || "Exame diagnóstico"}</strong><span className="text-xs rounded-full bg-primary/10 px-2 py-1 text-primary">{statusText[examStatus] || getDiagnosticStatusLabel(examStatus)}</span></div>
                <p className="text-sm text-muted-foreground">{new Date(exame.data + "T12:00:00").toLocaleDateString("pt-BR")} às {exame.hora} • {getUnidadeNome(exame.unidade_id)}</p>
                {examStatus === "laudo_liberado" && laudo ? (
                  <div className="space-y-2 rounded-md border bg-muted/30 p-3">
                    <p className="text-sm font-semibold">Laudo liberado</p>
                    {laudo.descricao && <p className="text-sm whitespace-pre-wrap"><strong>Descrição:</strong> {laudo.descricao}</p>}
                    {laudo.hipotese && <p className="text-sm whitespace-pre-wrap"><strong>Impressão:</strong> {laudo.hipotese}</p>}
                    <p className="text-sm whitespace-pre-wrap"><strong>Conclusão:</strong> {laudo.conclusao}</p>
                    <p className="text-xs text-muted-foreground">Laudista: {laudo.concluido_por_nome || "—"} • CRM: {laudo.crm_registro || "—"} • Liberado em {laudo.liberado_em ? new Date(laudo.liberado_em).toLocaleString("pt-BR") : "—"}</p>
                    {laudo.assinatura_eletronica?.hash && <p className="break-all text-[10px] text-muted-foreground">Código de autenticidade SHA-256: {laudo.assinatura_eletronica.hash}</p>}
                    <Button size="sm" variant="outline" onClick={() => {
                      void auditService.log({ acao: "visualizacao_laudo_exame_portal", modulo: "portal_paciente", entidade: "agendamentos", entidadeId: exame.id, agendamentoId: exame.id, pacienteId: paciente?.id, pacienteNome: paciente?.nome, unidadeId: exame.unidade_id, tipoEvento: "visualizacao", detalhes: { origem: "portal_paciente" } });
                      openPrintDocument("Laudo de Exame Diagnóstico", `<div><h2>${String(exame.custom_data?.exame_nome || "Exame").replace(/[&<>]/g, "")}</h2><p><strong>Paciente:</strong> ${String(paciente?.nome || "").replace(/[&<>]/g, "")}</p><p><strong>Data:</strong> ${new Date(exame.data + "T12:00:00").toLocaleDateString("pt-BR")} às ${exame.hora}</p><h3>Descrição</h3><p>${String(laudo.descricao || "—").replace(/[&<>]/g, "")}</p><h3>Impressão</h3><p>${String(laudo.hipotese || "—").replace(/[&<>]/g, "")}</p><h3>Conclusão</h3><p>${String(laudo.conclusao || "—").replace(/[&<>]/g, "")}</p><p>Laudista: ${String(laudo.concluido_por_nome || "").replace(/[&<>]/g, "")} — CRM: ${String(laudo.crm_registro || "").replace(/[&<>]/g, "")}</p><p>Código de autenticidade SHA-256: ${String(laudo.assinatura_eletronica?.hash || "").replace(/[&<>]/g, "")}</p><p>ID do documento: ${String(laudo.assinatura_eletronica?.documentId || "").replace(/[&<>]/g, "")}</p></div>`, { Unidade: getUnidadeNome(exame.unidade_id) });
                    }}><FileText className="mr-1 h-4 w-4" /> Visualizar / Imprimir laudo</Button>
                  </div>
                ) : <p className="text-xs text-muted-foreground">O laudo ficará disponível nesta área após a liberação pelo profissional responsável.</p>}
              </CardContent></Card>;
            })}
          </TabsContent>

          <TabsContent value="dados" className="space-y-3">
            <Card className="shadow-card border-0">
              <CardContent className="p-4 space-y-4">
                <p className="text-xs text-muted-foreground">
                  Atualize seus dados abaixo. As alterações refletem imediatamente no seu prontuário na unidade de saúde.
                </p>
                {!perms.editarDados && <p className="text-xs text-warning">Seus dados estão em modo somente leitura. Para alterar, procure a unidade.</p>}
                <fieldset disabled={!perms.editarDados} className="contents"><DadosPacienteBlocos value={dados} onChange={(patch) => setDados(prev => ({ ...prev, ...patch }))} emailDisabled /></fieldset>
                {perms.editarDados && <Button onClick={handleSalvarDados} disabled={savingDados} className="w-full gradient-primary text-primary-foreground">
                  {savingDados ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  {savingDados ? 'Salvando...' : 'Salvar alterações'}
                </Button>}
              </CardContent>
            </Card>
          </TabsContent>


          {perms.verProximas && <TabsContent value="proximos" className="space-y-3">
            {futureAgendamentos.length === 0 ? (
              <Card className="shadow-card border-0"><CardContent className="p-8 text-center text-muted-foreground">
                <Calendar className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p>Nenhuma consulta agendada.</p>
                <Link to="/agendar"><Button className="mt-4 gradient-primary text-primary-foreground">Agendar Consulta</Button></Link>
              </CardContent></Card>
            ) : futureAgendamentos.map(ag => {
              const st = statusLabels[ag.status] || { label: ag.status, class: 'bg-muted text-muted-foreground' };
              const canCancel = perms.cancelar && ['pendente', 'confirmado'].includes(ag.status);
              return (
                <Card key={ag.id} className="shadow-card border-0">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-lg font-mono font-bold text-primary">{ag.hora}</span>
                          <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", st.class)}>{st.label}</span>
                          <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", ag.tipo === 'Retorno' ? 'bg-accent/80 text-accent-foreground' : 'bg-primary/10 text-primary')}>
                            {ag.tipo === 'Retorno' ? 'Retorno' : '1ª Consulta'}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-foreground">{new Date(ag.data + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</p>
                        <p className="text-sm text-muted-foreground">{ag.profissional_nome}</p>
                        {ag.unidade_id && <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1"><MapPin className="w-3 h-3" />{getUnidadeNome(ag.unidade_id)}</p>}
                      </div>
                      <div className="flex flex-col gap-1">
                        {perms.imprimirComprovante && <Button size="sm" variant="outline" className="text-xs" onClick={() => void handlePrintComprovante(ag)}>
                          <FileText className="w-3.5 h-3.5 mr-1" />Comprovante
                        </Button>}
                        {canCancel && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild><Button size="sm" variant="ghost" className="text-xs text-destructive">Cancelar</Button></AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Cancelar consulta?</AlertDialogTitle>
                                <AlertDialogDescription>Deseja cancelar a consulta de {new Date(ag.data + 'T12:00:00').toLocaleDateString('pt-BR')} às {ag.hora}?</AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Não</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleCancelar(ag.id)} className="bg-destructive text-destructive-foreground">Sim, cancelar</AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            <div className="text-center pt-2"><Link to="/agendar"><Button variant="outline">Agendar Nova Consulta</Button></Link></div>
          </TabsContent>}

          {perms.verHistorico && <TabsContent value="historico" className="space-y-3">
            {pastAgendamentos.length === 0 ? (
              <Card className="shadow-card border-0"><CardContent className="p-8 text-center text-muted-foreground">Nenhum histórico.</CardContent></Card>
            ) : pastAgendamentos.map(ag => {
              const st = statusLabels[ag.status] || { label: ag.status, class: 'bg-muted text-muted-foreground' };
              return (
                <Card key={ag.id} className="shadow-card border-0 opacity-80">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="flex-1">
                      <p className="text-sm font-medium text-foreground">{new Date(ag.data + 'T12:00:00').toLocaleDateString('pt-BR')} — {ag.hora}</p>
                      <p className="text-sm text-muted-foreground">{ag.profissional_nome} • {ag.tipo}</p>
                    </div>
                    <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", st.class)}>{st.label}</span>
                    {perms.imprimirComprovante && <Button size="sm" variant="ghost" className="text-xs" aria-label="Imprimir comprovante" onClick={() => void handlePrintComprovante(ag)}><FileText className="w-3.5 h-3.5" /></Button>}
                  </CardContent>
                </Card>
              );
            })}
          </TabsContent>}

          {perms.verFila && <TabsContent value="fila" className="space-y-3">
            {fila.length === 0 ? (
              <Card className="shadow-card border-0"><CardContent className="p-8 text-center text-muted-foreground">
                <List className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p>Você não está em nenhuma fila de espera.</p>
              </CardContent></Card>
            ) : fila.map(f => (
              <Card key={f.id} className="shadow-card border-0">
                <CardContent className="p-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full gradient-primary flex items-center justify-center text-primary-foreground font-bold text-lg">{f.posicao}º</div>
                    <div className="flex-1">
                      <p className="font-medium text-foreground">Posição {f.posicao} na fila</p>
                      <p className="text-sm text-muted-foreground">Setor: {f.setor}</p>
                      <p className="text-xs text-muted-foreground">Chegada: {f.hora_chegada}</p>
                    </div>
                    <span className={cn("text-xs px-2.5 py-1 rounded-full font-medium", f.status === 'chamado' ? 'bg-success/10 text-success animate-pulse' : 'bg-warning/10 text-warning')}>
                      {f.status === 'chamado' ? '🔔 Chamado!' : 'Aguardando'}
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>}
        </Tabs>}
      </div>
    </div>
  );
};

export default PortalPaciente;
