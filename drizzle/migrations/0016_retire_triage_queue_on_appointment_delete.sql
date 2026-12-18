CREATE OR REPLACE FUNCTION public.retire_triage_queue_on_appointment_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE f public.fila_espera%ROWTYPE;
BEGIN
  SELECT * INTO f FROM public.fila_espera WHERE id=OLD.id AND paciente_id=OLD.paciente_id AND unidade_id IS NOT DISTINCT FROM OLD.unidade_id AND status IN ('chegada_confirmada','aguardando_triagem') FOR UPDATE;
  IF FOUND THEN
    UPDATE public.fila_espera SET status='excluido_da_fila_triagem' WHERE id=f.id;
    INSERT INTO public.action_logs (user_id,unidade_id,acao,entidade,entidade_id,modulo,status,paciente_id,agendamento_id,"before","after",detalhes)
    VALUES (auth.uid()::text,OLD.unidade_id,'remover_chamada_agendamento_excluido','fila_espera',f.id,'triagem','sucesso',OLD.paciente_id,OLD.id,to_jsonb(f),to_jsonb(f)||jsonb_build_object('status','excluido_da_fila_triagem'),jsonb_build_object('motivo_alteracao','Agendamento excluído: retirada da chamada pendente de triagem; histórico clínico preservado','agendamento_id',OLD.id));
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.retire_triage_queue_on_appointment_delete() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER trg_retire_triage_queue_on_appointment_delete AFTER DELETE ON public.agendamentos FOR EACH ROW EXECUTE FUNCTION public.retire_triage_queue_on_appointment_delete();