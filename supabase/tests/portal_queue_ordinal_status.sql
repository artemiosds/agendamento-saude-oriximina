-- Read-only regression checks. Fixtures are CTEs, never production rows/tables.
DO $test$
DECLARE
  definition text;
  core text;
  fixture_prefix text;
  queue jsonb;
  patients jsonb;
  scenario_queue jsonb;
  scenario_patients jsonb;
  triage jsonb;
  response jsonb;
  scenario integer;
  expected integer;
BEGIN
  IF has_function_privilege('anon','public.get_portal_queue_status()','EXECUTE') OR
      NOT has_function_privilege('authenticated','public.get_portal_queue_status()','EXECUTE') THEN
    RAISE EXCEPTION 'Queue RPC grants regression';
  END IF;
  SELECT pg_get_functiondef('public.get_portal_queue_status()'::regprocedure) INTO definition;
  IF NOT (definition ILIKE '%SECURITY DEFINER%' AND definition LIKE '%search_path TO %') THEN
    RAISE EXCEPTION 'Queue RPC security metadata regression';
  END IF;
  core := substring(definition FROM strpos(definition,'WITH own_entries AS MATERIALIZED'));
  core := split_part(core,'RETURN v_result;',1);
  core := replace(core,'INTO v_result','');
  core := replace(core,'v_patient_id',quote_literal('p4'));
  core := replace(replace(replace(core,'public.fila_espera','fixture_queue'),'public.pacientes','fixture_patients'),'public.triage_records','fixture_triage');
  fixture_prefix := 'WITH fixture_queue AS (SELECT * FROM jsonb_to_recordset($1) AS f(id text,paciente_id text,unidade_id text,status text,hora_chegada text,criado_em timestamptz,prioridade text,profissional_id text,setor text,posicao integer)), fixture_patients AS (SELECT * FROM jsonb_to_recordset($2) AS p(id text,data_nascimento text,is_gestante boolean,is_pne boolean,is_autista boolean,custom_data jsonb)), fixture_triage AS (SELECT * FROM jsonb_to_recordset($3) AS t(agendamento_id text,classificacao_risco text,custom_data jsonb)), own_entries AS MATERIALIZED';
  core := replace(core,'WITH own_entries AS MATERIALIZED',fixture_prefix);

  SELECT jsonb_agg(jsonb_build_object('id','f'||n,'paciente_id','p'||n,'unidade_id','u1','status','aguardando','hora_chegada','08:'||lpad(n::text,2,'0'),'criado_em','2026-11-30T08:00:00Z','prioridade','normal','profissional_id','','setor','Recepção','posicao',13000+n))
    INTO queue FROM generate_series(1,29) n;
  queue := queue || '[{"id":"duplicate","paciente_id":"p1","unidade_id":"u1","status":"aguardando","hora_chegada":"07:00","prioridade":"normal"},{"id":"history","paciente_id":"p77","unidade_id":"u1","status":"atendido","hora_chegada":"00:00"},{"id":"other-unit","paciente_id":"p88","unidade_id":"u2","status":"aguardando","hora_chegada":"00:00","prioridade":"normal"}]'::jsonb;
  SELECT jsonb_agg(jsonb_build_object('id','p'||n,'data_nascimento',CASE WHEN n=2 THEN '31/02/1941' WHEN n=3 THEN '1941-99-99' WHEN n=5 THEN '9999-01-01' ELSE '1990-01-01' END,'is_gestante',false,'is_pne',false,'is_autista',false,'custom_data','{}'::jsonb)) INTO patients FROM generate_series(1,29) n;

  FOR scenario IN 0..7 LOOP
    scenario_queue := queue;
    scenario_patients := patients;
    triage := '[]'::jsonb;
    expected := 4;
    IF scenario=1 THEN
      SELECT jsonb_agg(CASE WHEN item->>'id'='f29' THEN item||'{"status":"chamado"}'::jsonb ELSE item END) INTO scenario_queue FROM jsonb_array_elements(queue) item;
      expected := 5;
    ELSIF scenario=2 THEN
      triage := '[{"agendamento_id":"f27","classificacao_risco":"","custom_data":{"comorbidades":["TEA"]}}]'::jsonb;
      -- TEA breaks a tie within the same clinical risk group.
      expected := 5;
    ELSIF scenario=3 THEN
      SELECT jsonb_agg(CASE WHEN item->>'id'='p4' THEN item||'{"data_nascimento":"1930-01-01"}'::jsonb ELSE item END) INTO scenario_patients FROM jsonb_array_elements(patients) item;
      triage := '[{"agendamento_id":"f4","classificacao_risco":"verde","custom_data":{}},{"agendamento_id":"f28","classificacao_risco":"vermelho","custom_data":{}}]'::jsonb;
      expected := 2;
    ELSIF scenario=4 THEN
      SELECT jsonb_agg(CASE WHEN item->>'id'='p27' THEN item||'{"data_nascimento":"1930-01-01"}'::jsonb ELSE item END) INTO scenario_patients FROM jsonb_array_elements(patients) item;
      expected := 5;
    ELSIF scenario=5 THEN
      SELECT jsonb_agg(CASE WHEN item->>'id'='f4' THEN item||'{"status":"em_atendimento"}'::jsonb ELSE item END) INTO scenario_queue FROM jsonb_array_elements(queue) item;
    ELSIF scenario=6 THEN
      SELECT jsonb_agg(CASE WHEN item->>'id'='p4' THEN item||'{"data_nascimento":"1961-01-01"}'::jsonb WHEN item->>'id'='p27' THEN item||'{"data_nascimento":"1960-01-01"}'::jsonb ELSE item END) INTO scenario_patients FROM jsonb_array_elements(patients) item;
      expected := 2;
    ELSIF scenario=7 THEN
      SELECT jsonb_agg(CASE WHEN item->>'id'='p4' THEN item||'{"is_autista":true}'::jsonb ELSE item END) INTO scenario_patients FROM jsonb_array_elements(patients) item;
      triage := '[{"agendamento_id":"f27","classificacao_risco":"verde","custom_data":{}}]'::jsonb;
      expected := 2;
    END IF;
    EXECUTE core INTO response USING scenario_queue,scenario_patients,triage;
    IF jsonb_array_length(response)<>1 OR response->0->>'paciente_id'<>'p4' THEN RAISE EXCEPTION 'Foreign/missing patient at scenario %',scenario; END IF;
    IF scenario=5 THEN
      IF response->0->'posicao_real'<>'null'::jsonb OR (response->0->>'total_aguardando')::integer<>28 THEN RAISE EXCEPTION 'In-service rank regression'; END IF;
    ELSIF (response->0->>'posicao_real')::integer<>expected OR (response->0->>'total_aguardando')::integer<>29 THEN
      RAISE EXCEPTION 'Wrong ordinal/total at scenario %, expected %, response %',scenario,expected,response;
    END IF;
    IF response->0 ? 'posicao' OR response->0 ? 'cpf' OR response->0 ? 'nome' THEN RAISE EXCEPTION 'Overexposed fields'; END IF;
  END LOOP;
END;
$test$;

-- Verify the real ownership/configuration guard with read-only calls. No names,
-- clinical values or identifiers of real patients are returned by this test.
DO $security$
DECLARE
  previous_sub text := current_setting('request.jwt.claim.sub',true);
  previous_claims text := current_setting('request.jwt.claims',true);
  linked_user uuid;
  access jsonb;
  response jsonb;
  entry jsonb;
  expected_total integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  IF public.get_portal_queue_status()<>'[]'::jsonb THEN RAISE EXCEPTION 'Unauthenticated queue exposure'; END IF;
  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  IF public.get_portal_queue_status()<>'[]'::jsonb THEN RAISE EXCEPTION 'Unlinked account queue exposure'; END IF;
  SELECT p.auth_user_id INTO linked_user FROM public.pacientes p
    WHERE p.auth_user_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.fila_espera f
      WHERE f.paciente_id=p.id AND f.status IN ('aguardando','chamado','em_atendimento')) LIMIT 1;
  IF linked_user IS NOT NULL THEN
    PERFORM set_config('request.jwt.claim.sub',linked_user::text,true);
    access:=public.get_portal_patient_status();
    response:=public.get_portal_queue_status();
    IF NOT coalesce((access->>'allowed')::boolean AND (access->'permissoes'->>'verFila')::boolean,false) THEN
      IF response<>'[]'::jsonb THEN RAISE EXCEPTION 'Portal configuration/ownership guard bypass'; END IF;
    ELSE
      IF jsonb_array_length(response)<>(SELECT count(*) FROM public.fila_espera f WHERE f.paciente_id=access->>'paciente_id' AND f.status IN ('aguardando','chamado','em_atendimento')) THEN RAISE EXCEPTION 'Own entries missing'; END IF;
      FOR entry IN SELECT * FROM jsonb_array_elements(response) LOOP
        IF entry->>'paciente_id' IS DISTINCT FROM access->>'paciente_id' THEN RAISE EXCEPTION 'Foreign patient exposure'; END IF;
        SELECT count(DISTINCT f.paciente_id) INTO expected_total FROM public.fila_espera f WHERE f.unidade_id=entry->>'unidade_id' AND f.status IN ('aguardando','chamado');
        IF (entry->>'total_aguardando')::integer IS DISTINCT FROM expected_total THEN RAISE EXCEPTION 'Real unit aggregate mismatch'; END IF;
        IF entry->>'status'='em_atendimento' THEN
          IF entry->'posicao_real'<>'null'::jsonb THEN RAISE EXCEPTION 'In-service ordinal'; END IF;
        ELSIF (entry->>'posicao_real')::integer NOT BETWEEN 1 AND expected_total THEN RAISE EXCEPTION 'Real ordinal out of bounds'; END IF;
      END LOOP;
    END IF;
  END IF;
  PERFORM set_config('request.jwt.claim.sub',coalesce(previous_sub,''),true);
  PERFORM set_config('request.jwt.claims',coalesce(previous_claims,''),true);
END;
$security$;
