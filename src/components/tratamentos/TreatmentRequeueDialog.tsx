import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { PatientProfessionCarenessNotice } from '@/components/PatientProfessionCarenessNotice';
import { requeueConcludedCycle } from '@/services/treatmentAbandonmentQueue';
import type { TreatmentDischargeCycle } from './AltaTratamentoDialog';
import { toast } from 'sonner';

export function TreatmentRequeueDialog({ cycle, onClose }: { cycle: TreatmentDischargeCycle; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    if (busy || !reason.trim()) return;
    setBusy(true);
    try { await requeueConcludedCycle(cycle, reason.trim()); toast.success('Paciente encaminhado ao fim da fila da especialidade. A carência permanece válida.'); onClose(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível confirmar o encaminhamento.'); }
    finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={value => { if (!value && !busy) onClose(); }}><DialogContent className="sm:max-w-md">
    <DialogHeader><DialogTitle>Continuidade após alta</DialogTitle><DialogDescription>Encaminhar para a Fila de Espera para novo ciclo futuro, mantendo a especialidade do profissional deste ciclo.</DialogDescription></DialogHeader>
    <PatientProfessionCarenessNotice patientId={cycle.patient_id} unitId={cycle.unit_id} />
    <p className="text-sm text-muted-foreground">A alta e o histórico não serão alterados. A carência configurada e os bloqueios por faltas continuam sendo verificados ao agendar. Não será criado um novo ciclo automaticamente.</p>
    <Label htmlFor="requeue-treatment-reason">Justificativa da continuidade *</Label>
    <Textarea id="requeue-treatment-reason" maxLength={500} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} />
    <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button disabled={busy || !reason.trim()} onClick={() => void confirm()}>{busy ? 'Encaminhando…' : 'Encaminhar para a fila'}</Button></div>
  </DialogContent></Dialog>;
}
