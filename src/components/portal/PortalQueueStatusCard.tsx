import {Activity,Bell,Clock,List} from 'lucide-react';
import {Card,CardContent} from '@/components/ui/card';
import {cn} from '@/lib/utils';
import type {PortalQueueEntry} from '@/lib/portalPatientSecurity';

export default function PortalQueueStatusCard({entry,unitName}:{entry:PortalQueueEntry;unitName?:string}) {
 const called=entry.status==='chamado',inService=entry.status==='em_atendimento';
 const position=entry.posicao_real,total=entry.total_aguardando;
 const valid=Number.isSafeInteger(position)&&Number(position)>0&&Number.isSafeInteger(total)&&Number(total)>=Number(position);
 const Icon=inService?Activity:called?Bell:List;
 return <Card className={cn('border shadow-sm bg-card',inService?'border-success/40':called?'border-primary/40':'border-border')}>
  <CardContent className="p-4 flex items-start gap-3 min-w-0">
   <div className={cn('w-14 h-14 rounded-xl shrink-0 flex items-center justify-center font-bold text-lg tabular-nums',inService?'bg-success/10 text-success':'bg-primary/10 text-primary')}>
    {valid&&!inService?`${String(position).padStart(2,'0')}º`:<Icon className="h-6 w-6" aria-hidden="true"/>}
   </div>
   <div className="min-w-0 flex-1 space-y-1">
    <p className="font-semibold text-foreground">{inService?'Em atendimento':called?'Você foi chamado para a sala':valid?`#${String(position).padStart(2,'0')}º na fila`:'Posição em atualização'}</p>
    <p className="text-sm text-muted-foreground">{inService?'O seu atendimento já começou.':valid?`${Number(position)-1} ${Number(position)===2?'pessoa aguardando':'pessoas aguardando'} à sua frente · Total de ${total} na unidade`:'Aguardando confirmação da posição pela unidade.'}</p>
    {!inService&&!called&&valid&&position===1&&<p className="text-xs font-medium text-primary">Você é o próximo</p>}
    <p className="text-xs text-muted-foreground">{unitName||'Unidade de atendimento'}{entry.setor?` · ${entry.setor}`:''}</p>
    <p className="text-xs text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3" aria-hidden="true"/>Entrada: {entry.hora_chegada||'Não informada'}</p>
    <span className={cn('inline-flex gap-1 items-center rounded-full px-2 py-0.5 text-xs font-medium',inService?'bg-success/10 text-success':called?'bg-primary/10 text-primary':'bg-warning/10 text-warning')}><Icon className="w-3 h-3" aria-hidden="true"/>{inService?'Em Atendimento':called?'Chamado':'Aguardando'}</span>
    <p className="text-[10px] text-muted-foreground">Posição atualizada periodicamente; pode mudar conforme prioridade e novas chegadas.</p>
   </div>
  </CardContent>
 </Card>;
}
