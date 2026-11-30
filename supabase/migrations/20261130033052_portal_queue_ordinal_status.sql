-- Ordinal-only API for the authenticated patient's current unit queues.
-- No table, column, trigger, RLS policy or patient record is changed.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_portal_queue_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_access jsonb;
  v_patient_id text;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RETURN '[]'::jsonb; END IF;
  v_access := public.get_portal_patient_status();
  IF NOT coalesce((v_access->>'allowed')::boolean AND
      (v_access->'permissoes'->>'verFila')::boolean, false) THEN
    RETURN '[]'::jsonb;
  END IF;
  v_patient_id := v_access->>'paciente_id';
  IF NOT EXISTS (SELECT 1 FROM public.pacientes p
      WHERE p.id = v_patient_id AND p.auth_user_id = auth.uid()) THEN
    RETURN '[]'::jsonb;
  END IF;

  WITH own_entries AS MATERIALIZED (
    SELECT f.* FROM public.fila_espera f
    WHERE f.paciente_id = v_patient_id
      AND f.status IN ('aguardando','chamado','em_atendimento')
  ), scoped AS (
    -- Rank only units in which this patient has an active entry.
    SELECT f.id,f.paciente_id,f.unidade_id,f.status,f.hora_chegada,f.criado_em,
      f.prioridade,p.data_nascimento,
      coalesce(p.is_gestante,p.custom_data->'is_gestante' = 'true'::jsonb,false) AS gestante,
      coalesce(p.is_pne,p.custom_data->'is_pne' = 'true'::jsonb,false) AS pne,
      coalesce(p.is_autista,p.custom_data->'is_autista' = 'true'::jsonb,false) AS autista,
      CASE lower(t.classificacao_risco)
        WHEN 'vermelho' THEN 1 WHEN 'laranja' THEN 2 WHEN 'amarelo' THEN 3
        WHEN 'verde' THEN 4 WHEN 'azul' THEN 5 ELSE 6 END AS risco,
      EXISTS (SELECT 1 FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(t.custom_data->'comorbidades') = 'array'
          THEN t.custom_data->'comorbidades' ELSE '[]'::jsonb END) value
        WHERE jsonb_typeof(value) = 'string' AND (value #>> '{}') ~* '\mTEA\M|autis') AS tea
    FROM public.fila_espera f
    LEFT JOIN public.pacientes p ON p.id = f.paciente_id
    LEFT JOIN public.triage_records t ON t.agendamento_id = f.id
    WHERE f.status IN ('aguardando','chamado')
      AND f.unidade_id IN (SELECT e.unidade_id FROM own_entries e)
  ), normalized AS (
    SELECT s.*, CASE
      WHEN s.data_nascimento ~ '^\d{4}-\d{2}-\d{2}' THEN substr(s.data_nascimento,1,10)
      WHEN s.data_nascimento ~ '^\d{2}/\d{2}/\d{4}' THEN
        substr(s.data_nascimento,7,4)||'-'||substr(s.data_nascimento,4,2)||'-'||substr(s.data_nascimento,1,2)
    END AS iso_birth FROM scoped s
  ), months AS (
    SELECT n.*, CASE WHEN n.iso_birth ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
      THEN CASE WHEN substr(n.iso_birth,1,4)::integer >= 100
        THEN make_date(substr(n.iso_birth,1,4)::integer,substr(n.iso_birth,6,2)::integer,1) END
    END AS birth_month FROM normalized n
  ), valid_dates AS (
    -- Validate day before constructing the date, including leap years. Dirty
    -- historical DOBs must never break the whole queue or acquire age priority.
    SELECT m.*, CASE WHEN m.birth_month IS NOT NULL AND
        substr(m.iso_birth,9,2)::integer <= extract(day FROM m.birth_month + interval '1 month - 1 day')
      THEN m.birth_month + (substr(m.iso_birth,9,2)::integer - 1) END AS candidate_birth
    FROM months m
  ), births AS (
    SELECT d.*, CASE WHEN d.candidate_birth <= timezone('America/Sao_Paulo',now())::date
      THEN d.candidate_birth END AS birth_date FROM valid_dates d
  ), ages AS (
    SELECT b.*, extract(year FROM age(timezone('America/Sao_Paulo',now())::date,b.birth_date)) AS age_years
    FROM births b
  ), priority AS (
    SELECT a.*, CASE WHEN a.age_years >= 80 THEN 0 WHEN a.age_years >= 60 THEN 1
      WHEN a.gestante OR a.pne OR a.autista OR a.tea OR
        a.prioridade IN ('gestante','idoso','pcd','crianca') THEN 2 ELSE 3 END AS legal_tier
    FROM ages a
  ), ordered AS MATERIALIZED (
    -- Already-called patients precede those awaiting a call in the portal.
    -- Risk-first and elderly DOB tie-break reproduce queuePriority.ts (not the
    -- separate administrative Agenda display comparator). Never read posicao.
    SELECT p.*, row_number() OVER (PARTITION BY p.unidade_id ORDER BY
      CASE WHEN p.status = 'chamado' THEN 0 ELSE 1 END,
      p.risco,p.legal_tier,CASE WHEN p.age_years >= 60 THEN p.birth_date END NULLS LAST,
      coalesce(nullif(p.hora_chegada,''),p.criado_em::text),p.criado_em,p.id) AS ordinal
    FROM priority p
  ), totals AS (
    SELECT o.unidade_id,count(DISTINCT o.paciente_id) AS total FROM ordered o GROUP BY o.unidade_id
  ), own_rank AS (
    SELECT e.*,coalesce(t.total,0) AS total,
      CASE WHEN e.status <> 'em_atendimento' THEN (
        SELECT count(DISTINCT preceding.paciente_id) + 1
        FROM ordered preceding
        WHERE preceding.unidade_id = e.unidade_id AND preceding.paciente_id <> v_patient_id
          AND preceding.ordinal < current_entry.ordinal
      ) END AS position
    FROM own_entries e
    LEFT JOIN ordered current_entry ON current_entry.id = e.id
    LEFT JOIN totals t ON t.unidade_id = e.unidade_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'paciente_id',r.paciente_id,'unidade_id',r.unidade_id,
    'profissional_id',coalesce(r.profissional_id,''),'setor',coalesce(r.setor,''),
    'status',r.status,'hora_chegada',coalesce(r.hora_chegada,''),'criado_em',r.criado_em,
    'posicao_real',r.position,'total_aguardando',r.total,
    'status_detalhado',CASE WHEN r.status = 'em_atendimento' THEN 'Em atendimento'
      WHEN r.status = 'chamado' THEN 'Você foi chamado para a sala'
      WHEN r.position = 1 THEN 'Você é o próximo'
      ELSE 'Aguardando chamado no painel' END
  ) ORDER BY r.unidade_id,r.position NULLS LAST,r.id),'[]'::jsonb) INTO v_result FROM own_rank r;
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_portal_queue_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_portal_queue_status() TO authenticated;
COMMENT ON FUNCTION public.get_portal_queue_status() IS
  'Own active queue status and distinct-patient unit aggregates; authenticated ownership and portal verFila permission required.';
NOTIFY pgrst, 'reload schema';
COMMIT;
