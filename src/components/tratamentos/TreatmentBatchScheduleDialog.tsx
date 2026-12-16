import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function TreatmentBatchScheduleDialog({ open, onClose, onConfirm, sessions, salas, busy, pacienteNome }: {
  open: boolean; onClose: () => void; onConfirm: (hora: string, salaId: string, reason: string) => Promise<void>;
  sessions: Array<{ id: string; session_number: number; scheduled_date: string | null }>;
  salas: Array<{ id: string; nome: string }>; busy: boolean; pacienteNome: string;
}) {
  const [hora, setHora] = useState('');
  const [sala, setSala] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => { if (open) { setHora(''); setSala(''); setReason(''); } }, [open]);
  return <Dialog open={open} onOpenChange={value => { if (!value && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-lg" onPointerDownOutside={event => event.preventDefault()}>
      <DialogHeader><DialogTitle>Agendar sessões pendentes</DialogTitle>
        <DialogDescription>Escolha o horário para as sessões de {pacienteNome}. Nenhum agendamento será criado antes da confirmação.</DialogDescription></DialogHeader>
      <Label htmlFor="batch-session-time">Horário das sessões *</Label>
      <Input id="batch-session-time" type="time" step={60} value={hora} disabled={busy} onChange={event => setHora(event.target.value)} />
      <Label>Sala (opcional)</Label>
      <Select value={sala || 'none'} disabled={busy} onValueChange={value => setSala(value === 'none' ? '' : value)}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Nenhuma</SelectItem>
          {salas.map(item => <SelectItem key={item.id} value={item.id}>{item.nome}</SelectItem>)}
        </SelectContent>
      </Select>
      <div className="max-h-48 overflow-y-auto rounded-lg border p-3 text-sm space-y-1">
        {sessions.map(session => <p key={session.id}>Sessão {session.session_number} · {session.scheduled_date ? new Date(`${session.scheduled_date}T12:00:00`).toLocaleDateString('pt-BR') : 'Sem data: ajustar manualmente'}{hora ? ` · ${hora}` : ''}</p>)}
      </div>
      <p className="text-sm text-muted-foreground">As datas planejadas serão preservadas. Feriados, bloqueios e conflitos do paciente não serão ignorados. Sessões que falharem ficam pendentes; as demais permanecem agendadas.</p>
      <Label htmlFor="batch-session-reason">Motivo do encaixe (opcional)</Label>
      <Textarea id="batch-session-reason" value={reason} disabled={busy} onChange={event => setReason(event.target.value)} />
      <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button disabled={busy || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora) || sessions.length === 0} onClick={() => void onConfirm(hora, sala, reason.trim())}>{busy ? 'Agendando…' : `Confirmar ${sessions.length} sessões`}</Button></div>
    </DialogContent>
  </Dialog>;
}
