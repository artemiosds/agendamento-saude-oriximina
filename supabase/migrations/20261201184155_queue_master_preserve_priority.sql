-- Keep the existing authorization, vacancy checks and audit in one transaction.
-- Callers without an explicit queue priority retain the previous default.
DO $migration$
DECLARE
  original text := pg_get_functiondef('public.create_internal_appointment_with_policy_override(jsonb,text,boolean,boolean)'::regprocedure);
  old_value text := $$coalesce(p_payload->>'origem', 'recepcao'), v_staff.id::text, 'normal'$$;
  new_value text := $$coalesce(p_payload->>'origem', 'recepcao'), v_staff.id::text, coalesce(nullif(p_payload->>'prioridade_perfil',''), 'normal')$$;
BEGIN
  IF position(new_value IN original) > 0 THEN RETURN; END IF;
  IF position(old_value IN original) = 0 THEN
    RAISE EXCEPTION 'A função de exceção Master difere da versão revisada; prioridade não foi alterada.';
  END IF;
  EXECUTE replace(original, old_value, new_value);
END
$migration$;
