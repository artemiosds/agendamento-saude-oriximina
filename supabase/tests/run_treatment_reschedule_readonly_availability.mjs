// Disposable PostgreSQL only; never connects to production or uses real patients.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const fn = (sql, name) => {
  const start = sql.indexOf('CREATE OR REPLACE FUNCTION public.' + name + '(');
  assert(start >= 0, 'Function missing: ' + name);
  const end = sql.indexOf('$function$;', sql.indexOf('AS $function$', start));
  assert(end > start, 'Function terminator missing: ' + name);
  return sql.slice(start, end + '$function$;'.length);
};
const migrations = readdirSync(path.join(root, 'supabase/migrations')).filter(f => f.endsWith('_treatment_reschedule_readonly_availability.sql'));
assert.equal(migrations.length, 1, 'Expected the committed availability-lock migration');
const candidate = read('supabase/migrations/' + migrations[0]);
const db = new PGlite();
try {
  let fixture = read('supabase/tests/fixtures/treatment_integrity_schema.sql');
  fixture = fixture.replace(/CREATE TABLE public\.agendamentos\([^;]*;/, read('supabase/tests/fixtures/agendamentos_live_20261029.sql'));
  fixture = fixture.replace(/ALTER TABLE public\.agendamentos[^;]*;/g, '');
  await db.exec(fixture);
  await db.exec(`
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE public.unidades(id text PRIMARY KEY, nome text, ativo boolean DEFAULT true);
    CREATE TABLE public.prontuarios(id uuid, agendamento_id text);
    CREATE TABLE public.atendimentos(id uuid, agendamento_id text);
    CREATE TABLE public.triage_records(id uuid, agendamento_id text);
    CREATE TABLE public.fila_espera(id text);
  `);
  const external = read('tests/sql/external_quota_schema.sql');
  for (const table of ['disponibilidades', 'quotas_externas']) {
    const match = external.match(new RegExp('CREATE TABLE public\\.' + table + ' \\([\\s\\S]*?\\n\\);'));
    assert(match, 'Fixture table missing: ' + table);
    await db.exec(match[0]);
  }
  await db.exec(`ALTER TABLE public.disponibilidades
    ALTER COLUMN dias_semana SET DEFAULT ARRAY[1,2,3,4,5],
    ALTER COLUMN vagas_por_hora SET DEFAULT 10, ALTER COLUMN vagas_por_dia SET DEFAULT 100;
    CREATE FUNCTION public.is_staff_member() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS
      $$ SELECT EXISTS(SELECT FROM public.funcionarios WHERE auth_user_id=auth.uid() AND ativo IS TRUE) $$;
    CREATE FUNCTION public.is_global_owner() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS
      $$ SELECT EXISTS(SELECT FROM public.funcionarios WHERE auth_user_id=auth.uid() AND ativo IS TRUE AND usuario='admin.sms') $$;
  `);
  await db.exec(read('supabase/migrations/20261022113512_treatment_cycle_integrity.sql'));
  await db.exec(fn(read('supabase/tests/fixtures/treatment_booking_rpc.sql'), 'schedule_treatment_session_batch'));
  await db.exec(read('supabase/migrations/20261118130000_treatment_unit_session_operations.sql'));
  await db.exec(read('supabase/migrations/20261118150000_treatment_session_actor_login_audit.sql'));
  await db.exec(read('supabase/migrations/20261118205858_fix_treatment_session_reschedule_permission.sql'));
  await db.exec(fn(read('supabase/migrations/20261113090000_external_quota_independent_regular_capacity.sql'), 'check_internal_slot_availability'));
  const staffPolicy = read('supabase/migrations/20261122163000_scope_availability_reads.sql');
  await db.exec('ALTER TABLE public.disponibilidades ENABLE ROW LEVEL SECURITY;\n' + staffPolicy.slice(staffPolicy.indexOf('create policy "Staff'), staffPolicy.indexOf('create policy "External')));
  await db.exec(`
    GRANT SELECT ON public.funcionarios,public.permissoes,public.permissoes_usuario,public.pacientes,public.unidades,public.disponibilidades,public.bloqueios,public.prontuarios,public.atendimentos,public.triage_records,public.fila_espera TO authenticated;
    GRANT SELECT,INSERT,UPDATE,DELETE ON public.agendamentos,public.treatment_sessions,public.treatment_cycles,public.action_logs TO authenticated;
    REVOKE ALL ON FUNCTION public.treatment_manual_capacity_override_matches(text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
  `);
  const privileges = async () => (await db.query(`SELECT has_table_privilege('authenticated','public.disponibilidades','SELECT') AS read,
    has_any_column_privilege('authenticated','public.disponibilidades','UPDATE') AS write,
    (SELECT relrowsecurity FROM pg_class WHERE oid='public.disponibilidades'::regclass) AS rls`)).rows[0];
  assert.deepEqual(await privileges(), { read: true, write: false, rls: true });
  const original = (await db.query(`SELECT pg_get_functiondef('public.reschedule_treatment_session(uuid,uuid,date,text,date,text,boolean)'::regprocedure) AS definition`)).rows[0].definition;
  let reproduced = false;
  try { await db.exec(read('supabase/tests/treatment_session_reschedule_permission.test.sql')); }
  catch (error) {
    await db.exec('ROLLBACK; RESET ROLE;');
    if (error.code !== '42501' || !error.message.includes('permission denied for table disponibilidades')) throw error;
    reproduced = true;
    console.log('PASS: reproduced 42501 with SELECT-only authenticated availability access');
  }
  assert(reproduced, 'Original function must reproduce the actual reported failure');
  await db.exec(candidate);
  const revised = (await db.query(`SELECT pg_get_functiondef('public.reschedule_treatment_session(uuid,uuid,date,text,date,text,boolean)'::regprocedure) AS definition,prosecdef FROM pg_proc WHERE oid='public.reschedule_treatment_session(uuid,uuid,date,text,date,text,boolean)'::regprocedure`)).rows[0];
  const old = original.match(/  PERFORM 1 FROM public\.disponibilidades[^;]*;/)?.[0];
  assert(old, 'Original row lock not found');
  const replacement = `  -- Shared with save_availability_group; no UPDATE privilege on the read-only grade is needed.\n  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(\n    pg_catalog.jsonb_build_array('disponibilidades', v_cycle.professional_id, v_cycle.unit_id)::text, 0));`;
  assert.equal(revised.definition, original.replace(old, replacement), 'Nothing except the availability-lock block may change');
  assert.equal(revised.prosecdef, false);
  assert.deepEqual(await privileges(), { read: true, write: false, rls: true });
  await db.exec(candidate); // Reapplying must be a no-op.
  const scenarios = read('supabase/tests/treatment_session_reschedule_permission.test.sql');
  const mutexCheck = scenarios.replace('  result := public.unschedule_treatment_session(', `
  IF NOT EXISTS (SELECT FROM pg_locks
    WHERE locktype='advisory' AND pid=pg_backend_pid()
      AND classid=((hashtextextended(jsonb_build_array('disponibilidades',professional,unit_id)::text,0) >> 32) & 4294967295)::oid
      AND objid=(hashtextextended(jsonb_build_array('disponibilidades',professional,unit_id)::text,0) & 4294967295)::oid
      AND objsubid=1 AND granted) THEN
    RAISE EXCEPTION 'Availability group mutex was not held';
  END IF;
  result := public.unschedule_treatment_session(`);
  await db.exec(mutexCheck);
  console.log('PASS: professional ordinary/manual reschedule, room, audit, stale rejection, capacity and cross-unit restrictions');
  await db.exec(scenarios.replace("'profissional',unit_id,true)", "'master',unit_id,true)"));
  console.log('PASS: unit Master with SELECT-only availability');
  const colleague = scenarios
    .replace('  actor_auth uuid := gen_random_uuid();', '  actor_auth uuid := gen_random_uuid();\n  owner_auth uuid := gen_random_uuid();')
    .replace("professional::uuid,actor_auth,'Profissional fictício'", "professional::uuid,owner_auth,'Profissional fictício'")
    .replace("outsider_auth::text || '@example.invalid','profissional',unit_id || '-outra',true);",
      "outsider_auth::text || '@example.invalid','profissional',unit_id || '-outra',true);\n  INSERT INTO public.funcionarios(id,auth_user_id,nome,usuario,email,role,unidade_id,ativo) VALUES (gen_random_uuid(),actor_auth,'Colega fictício',actor_auth::text,actor_auth::text || '@example.invalid','profissional',unit_id,true);");
  await db.exec(colleague);
  console.log('PASS: another authorized professional in the same unit');

  await db.exec(scenarios.replace("actor_auth::text,actor_auth::text || '@example.invalid','profissional',unit_id,true)", "'admin.sms',actor_auth::text || '@example.invalid','master',unit_id || '-central',true)"));
  console.log('PASS: admin.sms across units with SELECT-only availability');
  const protectedChecks = scenarios.replace('  result := public.unschedule_treatment_session(', `
  PERFORM set_config('role','none',true);
  INSERT INTO public.bloqueios(unidade_id,profissional_id,data_inicio,data_fim,titulo)
    VALUES(unit_id,professional,first_date+9,first_date+9,'Bloqueio oficial fictício');
  INSERT INTO public.agendamentos(id,paciente_id,paciente_nome,profissional_id,profissional_nome,unidade_id,data,hora,status,tipo,origem)
    VALUES('qa-conflict-' || appointment_id,patient_id,'Paciente fictício',professional,'Profissional fictício',unit_id,first_date+8,'08:00','confirmado','Consulta','recepcao');
  PERFORM set_config('role','authenticated',true);
  result := public.reschedule_treatment_session_checked(session_id,cycle_id,first_date+7,appointment_id,first_date+9,'08:00',true,true,'Teste de bloqueio');
  IF result->>'status' IS DISTINCT FROM 'data_bloqueada' THEN RAISE EXCEPTION 'Official block was bypassed'; END IF;
  result := public.reschedule_treatment_session_checked(session_id,cycle_id,first_date+7,appointment_id,first_date+8,'08:00',true,true,'Teste de conflito');
  IF result->>'status' IS DISTINCT FROM 'duplicado' THEN RAISE EXCEPTION 'Patient conflict was bypassed'; END IF;
  PERFORM set_config('role','none',true);
  IF NOT EXISTS(SELECT FROM public.agendamentos WHERE id=appointment_id AND data=first_date+7 AND hora='08:00')
    OR NOT EXISTS(SELECT FROM public.treatment_sessions WHERE id=session_id AND scheduled_date=first_date+7) THEN
    RAISE EXCEPTION 'Failed operation changed the linked appointment/session';
  END IF;
  PERFORM set_config('role','authenticated',true);
  result := public.unschedule_treatment_session(`);
  await db.exec(protectedChecks);
  console.log('PASS: manual overrides still reject official blocks and patient conflicts with linked state intact');
  console.log('PASS: SECURITY INVOKER, availability ACL/RLS and every other line of the RPC preserved');
} catch (error) {
  console.error('FAIL:', error.code, error.message, error.where || '');
  process.exitCode = 1;
} finally { await db.close(); }
