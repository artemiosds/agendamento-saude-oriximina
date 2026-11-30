-- Remarcação não deve exigir escrita na grade de disponibilidade.
-- Reuse the same professional/unit mutex as save_availability_group, while keeping
-- the existing date/patient locks, row locks on the session/cycle/appointment,
-- capacity checks, manual overrides, actor checks and SECURITY INVOKER unchanged.
-- No grants, RLS, tables, clinical records or historical rows are modified.
DO $migration$
DECLARE
  v_target regprocedure := 'public.reschedule_treatment_session(uuid,uuid,date,text,date,text,boolean)'::regprocedure;
  v_definition text;
  v_old text := $old$  PERFORM 1 FROM public.disponibilidades d WHERE d.profissional_id = v_cycle.professional_id
    AND d.unidade_id = v_cycle.unit_id AND p_new_date BETWEEN d.data_inicio AND d.data_fim FOR SHARE OF d;$old$;
  v_new text := $new$  -- Shared with save_availability_group; no UPDATE privilege on the read-only grade is needed.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    pg_catalog.jsonb_build_array('disponibilidades', v_cycle.professional_id, v_cycle.unit_id)::text, 0));$new$;
BEGIN
  IF (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = v_target) THEN
    RAISE EXCEPTION 'Remarcação: versão de segurança inesperada; revisão necessária.';
  END IF;
  SELECT pg_get_functiondef(v_target) INTO v_definition;
  IF strpos(v_definition, v_old) = 0 AND strpos(v_definition, v_new) > 0 THEN
    RETURN; -- Idempotent: the exact replacement is already installed.
  END IF;
  IF array_length(string_to_array(v_definition, v_old), 1) <> 2 THEN
    RAISE EXCEPTION 'Remarcação: implementação divergente; nenhuma alteração aplicada.';
  END IF;
  EXECUTE replace(v_definition, v_old, v_new);
END;
$migration$;
