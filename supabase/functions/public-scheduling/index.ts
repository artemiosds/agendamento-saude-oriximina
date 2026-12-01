import { normalizePatientCpf, patientCpfError } from "../_shared/patient-cpf.ts";
import { portalCustomPatch } from "../_shared/portal-profile-fields.ts";
import { addSchedulingDays as addDays, buildPublicAvailability } from "../_shared/public-scheduling-availability.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Content-Type": "application/json",
};

const BRAZIL_TIMEZONE = "America/Sao_Paulo";
const todayBrazilStr = () => new Intl.DateTimeFormat("sv-SE", { timeZone: BRAZIL_TIMEZONE }).format(new Date());

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, serviceKey);

  try {
    const url = new URL(req.url);
    let action = url.searchParams.get("action");

    if (!action && req.method === "POST") {
      try {
        const cloned = req.clone();
        const bodyJson = await cloned.json();
        if (bodyJson?.action) action = bodyJson.action;
      } catch {}
    }

    if (!action && req.method === "GET") action = "data";

    // Authorize portal actions using the actual caller JWT, never the service role.
    const portalAccess = async (token: string) => {
      const caller = createClient(supabaseUrl, serviceKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await caller.rpc("get_portal_patient_status");
      if (error || data?.allowed !== true || typeof data?.paciente_id !== "string") return null;
      return data;
    };

    // Load online scheduling config
    const loadOnlineConfig = async () => {
      const { data, error } = await supabase
        .from("system_config")
        .select("configuracoes")
        .eq("id", "config_agendamento_online")
        .maybeSingle();
      if (error) throw error;
      return data?.configuracoes as {
        habilitado?: boolean;
        antecedencia_minima_dias?: number;
        antecedencia_maxima_dias?: number;
        limite_por_dia_profissional?: number;
        mensagem_confirmacao?: string;
        exigir_confirmacao_sms?: boolean;
        profissionais_bloqueados?: string[];
      } | null;
    };

    if (req.method === "GET" && action === "data") {
      const config = (await loadOnlineConfig()) || {};
      const settings = {
        habilitado: config.habilitado ?? true,
        antecedencia_minima_dias: config.antecedencia_minima_dias ?? 1,
        antecedencia_maxima_dias: config.antecedencia_maxima_dias ?? 30,
        limite_por_dia_profissional: config.limite_por_dia_profissional ?? 99,
        mensagem_confirmacao: config.mensagem_confirmacao ?? "",
        exigir_confirmacao_sms: config.exigir_confirmacao_sms ?? false,
      };
      const from = addDays(todayBrazilStr(), Math.max(1, settings.antecedencia_minima_dias));
      const to = addDays(todayBrazilStr(), settings.antecedencia_maxima_dias);
      if (!settings.habilitado || from > to) {
        return new Response(JSON.stringify({
          unidades: [], profissionais: [], disponibilidades: [], bloqueios: [], agendamentos: [],
          config_agendamento_online: settings,
        }), { headers: corsHeaders });
      }

      const loadAppointments = async () => {
        const appointments = [];
        const pageSize = 500;
        for (let offset = 0; ; offset += pageSize) {
          const { data, error } = await supabase.from("agendamentos")
            .select("profissional_id, unidade_id, data, hora, origem")
            .gte("data", from).lte("data", to)
            .not("status", "in", "(cancelado,falta)").order("id").range(offset, offset + pageSize - 1);
          if (error) throw error;
          appointments.push(...data);
          if (data.length < pageSize) return appointments;
        }
      };

      const [units, professionals, windows, blocks, appointments] = await Promise.all([
        supabase.from("unidades").select("id, nome, endereco, telefone, whatsapp, ativo").eq("ativo", true),
        supabase.from("funcionarios").select("id, nome, setor, unidade_id, role, ativo, profissao, cbo_codigo:custom_data->>cbo_codigo, cbo_descricao:custom_data->>cbo_descricao").eq("role", "profissional").eq("ativo", true),
        supabase.from("disponibilidades").select("profissional_id, unidade_id, data_inicio, data_fim, dias_semana, hora_inicio, hora_fim, vagas_por_hora, vagas_por_dia, duracao_consulta")
          .lte("data_inicio", to).gte("data_fim", from),
        supabase.from("bloqueios").select("data_inicio, data_fim, dia_inteiro, hora_inicio, hora_fim, profissional_id, unidade_id")
          .lte("data_inicio", to).gte("data_fim", from),
        loadAppointments(),
      ]);
      for (const result of [units, professionals, windows, blocks]) {
        if (result.error) throw result.error;
      }
      const activeUnitIds = new Set((units.data || []).map(unit => unit.id));
      const blockedIds = new Set(config.profissionais_bloqueados || []);
      const allowedProfessionals = (professionals.data || []).filter(prof => !blockedIds.has(prof.id));
      const allowedProfessionalIds = new Set(allowedProfessionals.map(prof => prof.id));
      const slots = buildPublicAvailability({
        from,
        to,
        onlineLimit: settings.limite_por_dia_profissional,
        windows: (windows.data || []).filter(window => activeUnitIds.has(window.unidade_id) && allowedProfessionalIds.has(window.profissional_id)),
        blocks: blocks.data || [],
        appointments,
      });
      const unitsWithSlots = new Set(slots.map(slot => slot.unidade_id));
      const professionalsWithSlots = new Set(slots.map(slot => slot.profissional_id));

      return new Response(JSON.stringify({
        unidades: (units.data || []).filter(unit => unitsWithSlots.has(unit.id)),
        profissionais: allowedProfessionals.filter(prof => professionalsWithSlots.has(prof.id)),
        disponibilidades: slots,
        bloqueios: [],
        agendamentos: [],
        config_agendamento_online: settings,
      }), { headers: corsHeaders });
    }

    if (req.method === "POST" && action === "check-patient") {
      const { cpf, email } = await req.json();
      if (patientCpfError(cpf) || typeof email !== "string" || !email.trim()) {
        return new Response(JSON.stringify({ found: false }), { headers: corsHeaders });
      }
      const digits = normalizePatientCpf(cpf);
      const masked = `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
      const { data, error } = await supabase.from("pacientes").select("id, email").in("cpf", [digits, masked]).limit(2);
      if (error) {
        return new Response(JSON.stringify({ error: "Não foi possível confirmar o cadastro. Tente novamente." }), { status: 503, headers: corsHeaders });
      }
      if (data.length > 1 || (data.length === 1 && data[0].email?.trim().toLowerCase() !== email.trim().toLowerCase())) {
        return new Response(JSON.stringify({ error: "Não foi possível confirmar a ficha. Entre pelo Portal do Paciente ou procure a unidade." }), { status: 409, headers: corsHeaders });
      }
      const match = data[0];
      return new Response(JSON.stringify(match ? { found: true, id: match.id } : { found: false }), { headers: corsHeaders });
    }

    if (req.method === "POST" && action === "create-patient") {
      const patient = await req.json();
      if (!patient.id || !patient.nome) {
        return new Response(JSON.stringify({ error: "id and nome are required" }), { status: 400, headers: corsHeaders });
      }
      const cpfError = patientCpfError(patient.cpf);
      if (cpfError) {
        return new Response(JSON.stringify({ error: cpfError }), { status: 400, headers: corsHeaders });
      }
      const payload: Record<string, unknown> = {
        id: patient.id,
        nome: patient.nome,
        cpf: normalizePatientCpf(patient.cpf),
        cns: patient.cns || "",
        telefone: patient.telefone || "",
        data_nascimento: patient.data_nascimento || null,
        email: patient.email || "",
        observacoes: patient.observacoes || "",
      };
      // Optional extended fields (blocos completos)
      const optional = [
        "endereco","sexo","raca_cor","naturalidade","naturalidade_uf","municipio",
        "nome_mae","menor_idade","nome_responsavel","cpf_responsavel",
        "is_gestante","is_pne","is_autista","ubs_origem","custom_data",
      ];
      for (const k of optional) {
        if (patient[k] !== undefined && patient[k] !== null) payload[k] = patient[k];
      }
      const { error } = await supabase.from("pacientes").insert(payload);
      if (error) {
        const duplicate = error.code === "23505";
        const status = duplicate ? 409 : error.code === "23514" ? 400 : 500;
        const message = duplicate ? "Já existe cadastro com este identificador. Entre pelo Portal do Paciente ou procure a unidade." : "Não foi possível cadastrar o paciente.";
        return new Response(JSON.stringify({ error: message }), { status, headers: corsHeaders });
      }
      return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
    }

    // Portal do Paciente atualiza os próprios dados
    if (req.method === "POST" && action === "update-patient") {
      const authHeader = req.headers.get("Authorization") || "";
      const token = authHeader.replace(/^Bearer\s+/i, "");
      if (!token) {
        return new Response(JSON.stringify({ error: "Não autenticado." }), { status: 401, headers: corsHeaders });
      }
      const { data: userData, error: userErr } = await supabase.auth.getUser(token);
      if (userErr || !userData?.user) {
        return new Response(JSON.stringify({ error: "Sessão inválida." }), { status: 401, headers: corsHeaders });
      }
      const authUserId = userData.user.id;
      const access = await portalAccess(token);
      if (!access || access.permissoes?.editarDados !== true) {
        return new Response(JSON.stringify({ error: "Edição de dados não autorizada pelo portal." }), { status: 403, headers: corsHeaders });
      }
      const body = await req.json();
      const { data: pac } = await supabase.from("pacientes").select("id, cpf, custom_data").eq("auth_user_id", authUserId).maybeSingle();
      if (!pac || pac.id !== access.paciente_id) {
        return new Response(JSON.stringify({ error: "Paciente não vinculado a esta conta." }), { status: 403, headers: corsHeaders });
      }
      const allowed = [
        "nome","cpf","cns","data_nascimento","telefone","endereco",
        "sexo","raca_cor","naturalidade","naturalidade_uf","municipio",
        "nome_mae","menor_idade","nome_responsavel","cpf_responsavel",
        "is_gestante","is_pne","is_autista","ubs_origem","observacoes","custom_data",
      ];
      const updates: Record<string, unknown> = {};
      for (const k of allowed) {
        if (body[k] !== undefined) updates[k] = body[k];
      }
      if (body.cpf !== undefined) {
        const cpfError = patientCpfError(body.cpf, { previousCpf: pac.cpf ?? "" });
        if (cpfError) {
          return new Response(JSON.stringify({ error: cpfError }), { status: 400, headers: corsHeaders });
        }
        if (normalizePatientCpf(body.cpf) === normalizePatientCpf(pac.cpf)) delete updates.cpf;
        else updates.cpf = normalizePatientCpf(body.cpf);
      }
      // Merge custom_data em vez de sobrescrever tudo
      if (body.custom_data !== undefined) {
        updates.custom_data = portalCustomPatch(pac.custom_data, body.custom_data);
      }
      // O e-mail de login, unidade, id e auth_user_id não podem ser alterados.
      // Reconfere a permissão antes da gravação privilegiada e limita a linha ao vínculo atual.
      const latestAccess = await portalAccess(token);
      if (!latestAccess || latestAccess.paciente_id !== pac.id || latestAccess.permissoes?.editarDados !== true) {
        return new Response(JSON.stringify({ error: "Edição de dados não autorizada pelo portal." }), { status: 403, headers: corsHeaders });
      }
      const { data: saved, error: updErr } = await supabase.from("pacientes").update(updates).eq("id", pac.id).eq("auth_user_id", authUserId).select("id").maybeSingle();
      if (updErr) {
        return new Response(JSON.stringify({ error: updErr.message }), { status: 500, headers: corsHeaders });
      }
      if (saved?.id !== pac.id) return new Response(JSON.stringify({error:"Não foi possível confirmar a atualização cadastral."}), {status:409,headers:corsHeaders});
      return new Response(JSON.stringify({ success: true, id: pac.id }), { headers: corsHeaders });
    }

    if (req.method === "POST" && (action === "create-appointment" || action === "create-portal-appointment")) {
      const ag = await req.json();
      if (!ag.id || !ag.paciente_id || !ag.profissional_id || !ag.data || !ag.hora) {
        return new Response(JSON.stringify({ error: "Missing required fields" }), { status: 400, headers: corsHeaders });
      }

      if (action === "create-portal-appointment") {
        const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) {
          return new Response(JSON.stringify({ error: "Entre pelo Portal do Paciente para agendar." }), { status: 401, headers: corsHeaders });
        }
        const { data: auth, error: authError } = await supabase.auth.getUser(token);
        if (authError || !auth.user) {
          return new Response(JSON.stringify({ error: "Sessão inválida. Entre novamente no Portal do Paciente." }), { status: 401, headers: corsHeaders });
        }
        const access = await portalAccess(token);
        if (!access || access.paciente_id !== ag.paciente_id) {
          return new Response(JSON.stringify({ error: "Acesso ao Portal do Paciente não autorizado." }), { status: 403, headers: corsHeaders });
        }
        const { data: patient, error: lookupError } = await supabase.from("pacientes").select("id, nome")
          .eq("auth_user_id", auth.user.id).maybeSingle();
        if (lookupError || !patient || patient.id !== ag.paciente_id) {
          return new Response(JSON.stringify({ error: "Agendamento não autorizado para esta ficha." }), { status: 403, headers: corsHeaders });
        }
        ag.paciente_nome = patient.nome;
      }

      const todayStr = todayBrazilStr();

      // Enforce online scheduling config
      const config = await loadOnlineConfig();
      if (config) {
        if (config.habilitado === false) {
          return new Response(JSON.stringify({ error: "Agendamento online está desabilitado no momento." }), { status: 403, headers: corsHeaders });
        }

        if (config.profissionais_bloqueados?.includes(ag.profissional_id)) {
          return new Response(JSON.stringify({ error: "Este profissional não aceita agendamentos online." }), { status: 403, headers: corsHeaders });
        }

        const minDias = config.antecedencia_minima_dias ?? 1;
        const maxDias = config.antecedencia_maxima_dias ?? 30;
        const minDate = addDays(todayStr, minDias);
        const maxDate = addDays(todayStr, maxDias);

        if (ag.data < minDate) {
          return new Response(JSON.stringify({ error: `Agendamento deve ter pelo menos ${minDias} dia(s) de antecedência.` }), { status: 400, headers: corsHeaders });
        }
        if (ag.data > maxDate) {
          return new Response(JSON.stringify({ error: `Agendamento máximo de ${maxDias} dias à frente.` }), { status: 400, headers: corsHeaders });
        }

        // Check daily online limit per professional
        const limiteDia = config.limite_por_dia_profissional ?? 99;
        const { count } = await supabase
          .from("agendamentos")
          .select("*", { count: "exact", head: true })
          .eq("profissional_id", ag.profissional_id)
          .eq("data", ag.data)
          .eq("origem", "online")
          .not("status", "in", "(cancelado,falta)");
        if ((count || 0) >= limiteDia) {
          return new Response(JSON.stringify({ error: `Limite de agendamentos online atingido para este profissional nesta data.` }), { status: 400, headers: corsHeaders });
        }
      }

      if (ag.data <= todayStr) {
        return new Response(JSON.stringify({ error: "Online scheduling only allows future dates" }), { status: 400, headers: corsHeaders });
      }

      // Friendly early feedback. The agendamentos trigger below remains the
      // authoritative guard, including for writes outside this Edge Function.
      const { data: carencia, error: carenciaCheckError } = await (supabase as any).rpc("check_patient_profession_careness", {
        p_patient_id: ag.paciente_id,
        p_professional_id: ag.profissional_id,
        p_unit_id: ag.unidade_id || "",
      });
      if (carenciaCheckError) console.warn("Early post-discharge check unavailable; DB trigger remains authoritative:", carenciaCheckError.message);
      if (carencia?.blocked) {
        return new Response(JSON.stringify({ error: carencia.message, code: "PROFESSION_CARENESS" }), { status: 409, headers: corsHeaders });
      }

      const { error } = await supabase.from("agendamentos").insert({
        id: ag.id,
        paciente_id: ag.paciente_id,
        paciente_nome: ag.paciente_nome || "",
        unidade_id: ag.unidade_id || "",
        sala_id: ag.sala_id || "",
        setor_id: ag.setor_id || "",
        profissional_id: ag.profissional_id,
        profissional_nome: ag.profissional_nome || "",
        data: ag.data,
        hora: ag.hora,
        status: "pendente",
        tipo: ag.tipo || "Consulta",
        observacoes: ag.observacoes || "",
        origem: "online",
        criado_por: "online",
      });
      if (error) {
        const blocked = error.message?.toLocaleLowerCase().includes("carência");
        return new Response(JSON.stringify({ error: error.message, code: blocked ? "PROFESSION_CARENESS" : error.code }), { status: blocked ? 409 : 500, headers: corsHeaders });
      }
      return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
    }

    if (req.method === "POST" && action === "update-patient-cns") {
      const { id, cns } = await req.json();
      if (!id || !cns) {
        return new Response(JSON.stringify({ error: "id and cns required" }), { status: 400, headers: corsHeaders });
      }
      await supabase.from("pacientes").update({ cns }).eq("id", id);
      return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
    }

    return new Response(JSON.stringify({ error: "Unknown action" }), { status: 400, headers: corsHeaders });
  } catch (err) {
    console.error("public-scheduling error:", err);
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Internal error" }),
      { status: 500, headers: corsHeaders }
    );
  }
});
