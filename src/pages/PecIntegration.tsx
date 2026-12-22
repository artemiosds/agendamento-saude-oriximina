import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions, getDefaultModulePermission, normalizeRole } from "@/contexts/PermissionsContext";
import { resolveModulePermission, type PermissionSourceRow } from "@/lib/permissionResolution";
import { supabase } from "@/integrations/supabase/client";
import { solicitarChamada } from "@/lib/painelChamadas";

const CHANNEL = "oriximina-pec-chamadas-v1";
const TOKEN_RE = /^[a-f0-9]{64}$/;
const REQUEST_RE = /^[a-f0-9-]{36}$/i;
const MAX_AGE = 8 * 60 * 60_000;
type Room = { id: string; nome: string };
type Pair = { token: string; expires: number; room: Room | null };
type Request = { channel?: string; direction?: string; id?: string; token?: string; type?: string; name?: unknown; roomId?: unknown };

export function pecNomeValido(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 2 && value.trim().length <= 150 &&
    /^[\p{L}\p{M}][\p{L}\p{M} .’'\-]*$/u.test(value.trim()) && /\p{L}/u.test(value.trim().slice(1));
}
async function freshPermission(actor: NonNullable<ReturnType<typeof useAuth>["user"]>) {
  const rawRole=actor.role.toLowerCase().trim();
  const role=normalizeRole(rawRole);
  if(role==="master")return true;
  const modules=["agenda","fila","atendimento"] as const;
  const [profiles,overrides]=await Promise.all([
    supabase.from("permissoes").select("perfil,modulo,can_view,can_create,can_edit,can_delete,can_execute,unidade_id").in("perfil",[...new Set([role,rawRole])]).in("unidade_id",[actor.unidadeId,""]).in("modulo",[...modules]),
    supabase.from("permissoes_usuario").select("modulo,can_view,can_create,can_edit,can_delete,can_execute,unidade_id").eq("user_id",actor.id).in("unidade_id",[actor.unidadeId,""]).in("modulo",[...modules]),
  ]);
  if(profiles.error||overrides.error)return false;
  return modules.some(modulo=>resolveModulePermission({
    modulo,unidadeId:actor.unidadeId,perfil:role,rawRole,
    perfilRows:(profiles.data??[]) as PermissionSourceRow[],
    userRows:(overrides.data??[]) as PermissionSourceRow[],
    defaults:getDefaultModulePermission(role,modulo),
  }).can_execute);
}
export function PecIntegration() {
  const { user, isLoading, isAuthenticated } = useAuth();
  const { can, loading } = usePermissions();
  const allowed = !!(user?.ativo && user.unidadeId && !isLoading && !loading &&
    (can("agenda", "can_execute") || can("fila", "can_execute") || can("atendimento", "can_execute")));
  if (isLoading || loading) return <main className="p-8">Verificando autorização…</main>;
  if (!isAuthenticated) return <main className="p-8 space-y-4"><h1 className="text-xl font-semibold">Integração PEC</h1><Link className="underline" to="/login?next=%2Fintegracao-pec">Entrar no sistema</Link></main>;
  if (!allowed || !user) return <main className="p-8 space-y-4"><h1 className="text-xl font-semibold">Acesso não autorizado</h1><p>É necessário um perfil ativo com unidade e permissão de execução de atendimentos, agenda ou fila.</p></main>;
  return <PecBridge key={JSON.stringify([user.id, user.unidadeId, user.role, user.salaId])} actor={user} />;
}
function PecBridge({ actor }: { actor: NonNullable<ReturnType<typeof useAuth>["user"]> }) {
  const [rooms,setRooms]=useState<Room[]>([]);
  const [roomId,setRoomId]=useState("");
  const [status,setStatus]=useState("Carregando salas da unidade…");
  const [pair,setPair]=useState<Pair|null>(null);
  const linked=useRef<Pair|null>(null);
  const busy=useRef(false);
  const seen=useRef(new Set<string>());
  const lastCall=useRef(0);
  const mounted=useRef(true);
  useEffect(()=>{
    mounted.current=true;
    let active=true;
    void (async()=>{
      const { data,error }=await supabase.from("salas").select("id,nome").eq("unidade_id",actor.unidadeId).eq("ativo",true).order("nome");
      if(!active)return;
      if(error || !data?.length){setStatus("Nenhuma sala ativa disponível. Procure a gestão da unidade.");return;}
      setRooms(data);setRoomId(data.some(r=>r.id===actor.salaId)?actor.salaId||"":"");
      setStatus("Gere o código de vínculo. A sala também pode ser selecionada na extensão.");
    })().catch(()=>{if(active)setStatus("Falha ao consultar as salas.");});
    return ()=>{active=false;mounted.current=false;linked.current=null;};
  },[actor.unidadeId,actor.salaId]);
  const unlink=()=>{
    linked.current=null;setPair(null);setStatus("Integração desativada.");
  };
  const link=()=>{
    if(busy.current)return;
    if(!rooms.length)return;
    const room=rooms.find(r=>r.id===roomId)??null;
    const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
    const next={token,expires:Date.now()+MAX_AGE,room};
    linked.current=next;setPair(next);seen.current.clear();setStatus("Integração autorizada nesta aba. Vincule a extensão.");
  };
  useEffect(()=>{
    if(!pair)return;
    const timer=window.setTimeout(()=>{linked.current=null;setPair(null);setStatus("Vínculo expirado. Gere um novo código.");},Math.max(0,pair.expires-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[pair]);
  useEffect(()=>{
    const receive=async(event:MessageEvent)=>{
      if(event.source!==window || event.origin!==window.location.origin)return;
      const msg=event.data as Request|null;
      const current=linked.current;
      if(!msg || msg.channel!==CHANNEL || msg.direction!=="request" || typeof msg.id!=="string" ||
        !REQUEST_RE.test(msg.id) || typeof msg.token!=="string" || !TOKEN_RE.test(msg.token) ||
        !current || current.token!==msg.token || current.expires<=Date.now())return;
      const reply=(result:string, extra?: {rooms?:Room[];roomId?:string;unitName?:string})=>window.postMessage({channel:CHANNEL,direction:"response",id:msg.id,status:result,...extra},window.location.origin);
      if(msg.type==="ping"){reply("ready");return;}
      const isCall=msg.type==="call";
      const isList=msg.type==="rooms";
      const isSelect=msg.type==="select-room";
      const name=isCall && pecNomeValido(msg.name)?msg.name.trim():null;
      if((!isCall&&!isList&&!isSelect) || (isCall&&!name) ||
        (isSelect&&(typeof msg.roomId!=="string" || !msg.roomId || msg.roomId.length>100))){reply("bloqueado");return;}
      if(busy.current || seen.current.has(msg.id) || (isCall && Date.now()-lastCall.current<2000)){reply("ocupado");return;}
      if(isCall&&!current.room){reply("sem_destino");return;}
      busy.current=true;
      if(isCall)lastCall.current=Date.now();
      seen.current.add(msg.id);if(seen.current.size>500){const first=seen.current.values().next().value;if(first)seen.current.delete(first);}
      try{
        const {data:auth,error:authError}=await supabase.auth.getUser();
        if(authError || !auth.user){reply("bloqueado");return;}
        // Always revalidate the actor and unit. Room IDs supplied by the extension are never trusted.
        const [staff,unit,permitted]=await Promise.all([
          supabase.from("funcionarios").select("id,nome,role,unidade_id,ativo").eq("auth_user_id",auth.user.id).eq("id",actor.id).eq("ativo",true).single(),
          supabase.from("unidades").select("id,nome").eq("id",actor.unidadeId).eq("ativo",true).single(),
          freshPermission(actor)
        ]);
        const stillLinked=()=>mounted.current && linked.current===current && current.expires>Date.now();
        if(!permitted || unit.error || !unit.data || staff.error || !staff.data || staff.data.unidade_id!==actor.unidadeId ||
          staff.data.role!==actor.role || !stillLinked()){
          reply("bloqueado");return;
        }
        const {data:activeRooms,error:roomsError}=await supabase.from("salas").select("id,nome").eq("unidade_id",actor.unidadeId).eq("ativo",true).order("nome");
        if(roomsError||!activeRooms||!stillLinked()){reply("bloqueado");return;}
        const selection=activeRooms.find(r=>r.id===current.room?.id)??null;
        if(isList || isSelect){
          const nextRoom=isSelect?activeRooms.find(r=>r.id===msg.roomId)??null:selection;
          if(isSelect&&!nextRoom){reply("bloqueado");return;}
          setRooms(activeRooms);
          if(nextRoom?.id!==current.room?.id || nextRoom?.nome!==current.room?.nome){
            const next={...current,room:nextRoom};
            linked.current=next;setPair(next);setRoomId(nextRoom?.id??"");
          }
          reply("ready",{rooms:activeRooms,roomId:nextRoom?.id??"",unitName:unit.data.nome});
          if(isSelect)setStatus(nextRoom?"Destino atualizado pela extensão: "+nextRoom.nome:"Selecione uma sala.");
          return;
        }
        // Reject a stale/inactivated room instead of silently switching destinations.
        if(!selection || !name){reply("sem_destino");return;}
        const result=await solicitarChamada(actor.unidadeId,{pacienteNome:name,local:selection.nome,profissionalNome:staff.data.nome});
        reply(result);
        if(mounted.current && linked.current===current)setStatus(result==="recebida"?"TV confirmou o recebimento.":result==="recebida_sem_audio"?"TV recebeu a chamada, mas está sem áudio.":result==="ocupado"?"Fila ocupada.":result==="nao_confirmada"?"TV não confirmou a chamada.":"Não foi possível enviar a chamada.");
      }catch{reply("erro");}
      finally{busy.current=false;}
    };
    window.addEventListener("message",receive);
    return ()=>window.removeEventListener("message",receive);
  },[actor.id,actor.unidadeId,actor.role]);
  return <main className="mx-auto max-w-xl p-6 sm:p-10 space-y-5">
    <header className="space-y-2"><h1 className="text-2xl font-semibold">Integração PEC</h1><p className="text-sm text-muted-foreground">Vincule a extensão ao painel de chamadas da sua unidade. Mantenha esta aba aberta e encerre o vínculo ao terminar.</p></header>
    <p className="text-sm font-medium">Profissional: {actor.nome}</p>
    <section className="rounded-lg border bg-card p-4 space-y-3">
      <label htmlFor="pec-room" className="block text-sm font-medium">Sala ou consultório</label>
      <select id="pec-room" className="w-full border rounded-md bg-background p-2" value={roomId} onChange={e=>setRoomId(e.target.value)} disabled={!!pair}>
        <option value="">Selecione uma sala (ou escolha na extensão)</option>{rooms.map(room=><option key={room.id} value={room.id}>{room.nome}</option>)}
      </select>
      {pair?<><label htmlFor="pec-token" className="block text-sm font-medium">Código temporário de vínculo (não compartilhe)</label><input id="pec-token" className="w-full border rounded-md bg-background p-2" value={pair.token} readOnly onFocus={e=>e.target.select()} /><button type="button" className="border rounded-md px-3 py-2" onClick={()=>{void navigator.clipboard.writeText(pair.token).then(()=>setStatus("Código copiado.")).catch(()=>setStatus("Selecione e copie o código manualmente."));}}>Copiar código</button><button type="button" className="block w-full border rounded-md px-3 py-2" onClick={unlink}>Desativar integração</button></>:<button type="button" disabled={!rooms.length} className="w-full bg-primary text-primary-foreground rounded-md px-3 py-2 disabled:opacity-50" onClick={link}>Autorizar e gerar código</button>}
      <p role="status" aria-live="polite" className="text-sm">{status}</p>
    </section>
    <p className="text-sm text-muted-foreground">Utilize somente em computadores autorizados. O código vale por até 8 horas e perde a validade ao sair desta tela ou da conta. Nenhum prontuário é importado. A compatibilidade com a versão local do PEC deve ser homologada antes do uso assistencial.</p>
    <Link className="text-sm underline" to="/painel">Voltar ao painel</Link>
  </main>;
}
export default PecIntegration;

