import React,{memo,useEffect,useMemo,useState} from 'react';
import {useAgendamentos} from '@/contexts/AgendamentosContext';
import {AGENDA_APTO_STATUSES} from '@/lib/agendaQueuePosition';
import {todayLocalStr} from '@/lib/utils';
const ready=new Set<string>(AGENDA_APTO_STATUSES);
type Row={id:string;data:string;unidadeId:string;profissionalId:string;status:string};
export function sidebarReadyCount(rows:readonly Row[],dates:ReadonlySet<string>,snapshotScope:string|undefined,scope:string,day:string,userId:string,unit:string):number|null{
 if(!userId||!unit||snapshotScope!==scope||!dates.has(day))return null;
 return new Set(rows.filter(r=>r.id&&r.data===day&&r.unidadeId===unit&&r.profissionalId===userId&&ready.has(r.status)).map(r=>r.id)).size;
}
/** No loading, polling, RPC or subscription added. Only consume the loaded Agenda slice. */
export default memo(function SidebarAgendaCount({userId,unit,scope}:{userId:string;unit:string;scope:string}){
 const {agendamentos,completeAgendaDates,completeAgendaDatesScope}=useAgendamentos();
 const [day,setDay]=useState(todayLocalStr);
 useEffect(()=>{const sync=()=>setDay(todayLocalStr());const timer=setInterval(sync,60000);window.addEventListener('focus',sync);return()=>{clearInterval(timer);window.removeEventListener('focus',sync);};},[]);
 const count=useMemo(()=>sidebarReadyCount(agendamentos,completeAgendaDates,completeAgendaDatesScope,scope,day,userId,unit),[agendamentos,completeAgendaDates,completeAgendaDatesScope,scope,day,userId,unit]);
 return <span className="block text-xs leading-snug text-white/95">{count===null?'Consultar pacientes aptos':count+' apto(s) hoje · agenda carregada'}</span>;
});
