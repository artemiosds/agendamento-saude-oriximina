import {useEffect,useState} from 'react';
import {supabase} from '@/integrations/supabase/client';
import {toast} from 'sonner';
import {mergePortalQueue,parsePortalQueueStatus,type PortalQueueEntry as FilaData} from '@/lib/portalPatientSecurity';

/** One patient-scoped channel; other patients' changes are reconciled only through
 * aggregate RPC polling. No unfiltered subscription or historical-position fallback. */
export function usePortalQueueStatus(patientId:string|null|undefined,enabled:boolean) {
  const scope=enabled&&patientId?patientId:'';
  const [snapshot,setSnapshot]=useState<{scope:string;rows:FilaData[];loading:boolean;error:boolean}>({scope:'',rows:[],loading:false,error:false});
  // A inscrição só existe durante uma sessão autorizada, para a ficha atual.
  useEffect(() => {
    if (!scope) { setSnapshot({scope,rows:[],loading:false,error:false}); return; }
    const patientId = scope;
    let active = true;
    let revision = 0;
    let queue: FilaData[] = [];
    let initialized = false;
    let refreshing = false;
    let refreshAgain = false;
    setSnapshot({scope,rows:[],loading:true,error:false});

    const notify = (item: FilaData) => {
      try { navigator.vibrate?.([200, 100, 200, 100, 400]); } catch { /* dispositivo sem vibração */ }
      toast.warning(`Atenção! Você foi chamado para atendimento no setor: ${item.setor || 'atendimento'}.`, { duration: 12000 });
    };
    const apply = (item: FilaData) => {
      const result = mergePortalQueue(queue, item, patientId);
      queue = result.queue;
      setSnapshot(current=>({...current,scope,rows:queue}));
      if (result.called) notify(item);
    };
    const refresh = async () => {
      if (!active) return;
      if (refreshing) {refreshAgain=true;return;}
      refreshing=true;
      const requestRevision = ++revision;
      try {
        const {data,error}=await (supabase as any).rpc('get_portal_queue_status');
        if (!active || requestRevision !== revision) return;
        if (error) throw error;
        const next=parsePortalQueueStatus(data,patientId);
        if (initialized) next.filter(item=>item.status==='chamado' && !queue.some(old=>old.id===item.id && old.status==='chamado')).forEach(notify);
        queue=next;
        initialized=true;
        setSnapshot(current=>({...current,scope,rows:queue}));
        setSnapshot(current=>({...current,scope,error:false}));
      } catch {
        if (active && requestRevision === revision) {
          // Never fall back to historical posicao or leave an old ordinal as current.
          queue=queue.map(item=>({...item,posicao_real:null,total_aguardando:null}));
          setSnapshot(current=>({...current,scope,rows:queue}));
          setSnapshot(current=>({...current,scope,error:true}));
        }
      } finally {
        refreshing=false;
        if (active) setSnapshot(current=>({...current,scope,loading:false}));
        if (active && refreshAgain) {refreshAgain=false;void refresh();}
      }
    };
    const receive = (payload: { new: Record<string, unknown> }) => {
      if (!active) return;
      const raw=payload.new;
      if (!raw || raw.paciente_id !== patientId || typeof raw.id !== 'string' || typeof raw.status !== 'string') return;
      revision++;
      // Realtime updates status immediately; only the RPC supplies fresh ordinals.
      apply({id:raw.id,paciente_id:patientId,status:raw.status,hora_chegada:typeof raw.hora_chegada==='string'?raw.hora_chegada:'',
        setor:typeof raw.setor==='string'?raw.setor:'',profissional_id:typeof raw.profissional_id==='string'?raw.profissional_id:'',posicao_real:null,total_aguardando:null});
      void refresh();
    };
    const channel = supabase.channel('portal-fila-' + patientId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'fila_espera', filter: 'paciente_id=eq.' + patientId }, receive)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'fila_espera', filter: 'paciente_id=eq.' + patientId }, receive)
      .subscribe(status => { if (status === 'SUBSCRIBED' && active) void refresh(); });
    void refresh();
    const onFocus = () => { if (active && document.visibilityState !== 'hidden') void refresh(); };
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onFocus);
    document.addEventListener('visibilitychange',onFocus);
    // Reconcilia também remoções e quedas de conexão sem confiar em DELETE sem filtro.
    const timer = window.setInterval(onFocus, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onFocus);
      document.removeEventListener('visibilitychange',onFocus);
      void supabase.removeChannel(channel);
    };
  }, [scope]);

  if(snapshot.scope!==scope)return {rows:[],loading:!!scope,error:false};
  return {rows:snapshot.rows,loading:snapshot.loading,error:snapshot.error};
}
