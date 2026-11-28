import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { portalEmail, portalCanInvite, PORTAL_INVITE_RESPONSE, portalAccountExclusive, portalFirstAccessIdentity, portalCredentialRedirect, portalCpfLoginEmail, portalPasswordValid, portalCpfLocked } from "../_shared/portal-credentials.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Content-Type": "application/json",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: corsHeaders });

const fmtCpf = (d: string) => `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const body = await req.json().catch(() => ({}));
    const { action, cpf, dataNascimento } = body || {};
    if (action === "activate_cpf" || action === "login_cpf") {
      return await cpfAccess(admin, url, anonKey, action, body);
    }
    if (action !== "request_invite") return json({ error: "Atualize o portal para solicitar um link seguro de primeiro acesso." });
    const identity = portalFirstAccessIdentity(cpf, dataNascimento);
    if (!identity) return json({ error: "Confira o CPF e a data de nascimento." }, 400);
    const { cpf: cpfD, birth: nasc } = identity;

    const redirectTo = portalCredentialRedirect(Deno.env.get("PORTAL_AUTH_REDIRECT_URL"));
    if (!anonKey || !redirectTo) {
      console.error("Portal auth configuration unavailable");
      return json({ error: "Serviço temporariamente indisponível. Procure a unidade." }, 503);
    }
    const { data: cfg, error: configError } = await admin.from("system_config").select("configuracoes").eq("id", "default").maybeSingle();
    if (configError) return json({ error: "Serviço temporariamente indisponível. Tente novamente ou procure a unidade." }, 503);
    const { data: lista, error: lookupError } = await admin.from("pacientes")
      .select("id,email,auth_user_id,data_nascimento").in("cpf", [cpfD, fmtCpf(cpfD)]);
    if (lookupError) return json({ error: "Serviço temporariamente indisponível. Procure a unidade." }, 503);
    const matches = (lista || []).filter(p => String(p.data_nascimento || "").slice(0, 10) === nasc);
    if (matches.length !== 1) { console.info("portal invite not eligible: identity mismatch or ambiguity"); return json(PORTAL_INVITE_RESPONSE); }
    const pac = matches[0];
    const email = portalEmail(pac.email);
    if (!email || !portalCanInvite((cfg as any)?.configuracoes?.portalPaciente, pac.id)) { console.info("portal invite not eligible: contact or access rules"); return json(PORTAL_INVITE_RESPONSE); }
    const escapedEmail = email.replace(/[\\%_]/g, value => "\\" + value);
    const { data: duplicates, error: duplicateError } = await admin.from("pacientes").select("id").ilike("email", escapedEmail).neq("id", pac.id).limit(1);
    if (duplicateError || duplicates?.length) { console.info("portal invite not eligible: contact conflict"); return json(PORTAL_INVITE_RESPONSE); }

    let authUserId = pac.auth_user_id as string | null;
    if (!authUserId) {
      // createUser rejects an existing email. No adoption of pending or active auth users.
      // No caller-chosen password: only possession of the recorded mailbox can establish a session.
      const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("") + "aA1!";
      const { data: created, error } = await admin.auth.admin.createUser({
        email, password: secret, email_confirm: false, user_metadata: { tipo: "paciente" },
      });
      if (error || !created?.user?.id) return json(PORTAL_INVITE_RESPONSE);
      authUserId = created.user.id;
      const { data: linked, error: linkError } = await admin.from("pacientes").update({ auth_user_id: authUserId })
        .eq("id", pac.id).is("auth_user_id", null).eq("email", pac.email).eq("data_nascimento", pac.data_nascimento)
        .select("id").maybeSingle();
      if (linkError || linked?.id !== pac.id) {
        console.error("portal first access link unconfirmed", { patientId: pac.id, authUserId });
        return json(PORTAL_INVITE_RESPONSE);
      }
    } else {
      // Resume an interrupted activation or recover an existing account only via its own mailbox.
      // Never reset a password here and never adopt an unrelated authentication account.
      const [patients, staff, external, account] = await Promise.all([
        admin.from("pacientes").select("id").eq("auth_user_id", authUserId).limit(2),
        admin.from("funcionarios").select("id", { count: "exact", head: true }).eq("auth_user_id", authUserId),
        admin.from("profissionais_externos").select("id", { count: "exact", head: true }).eq("auth_user_id", authUserId),
        admin.auth.admin.getUserById(authUserId),
      ]);
      if (patients.error || staff.error || external.error || account.error || !patients.data || staff.count === null || external.count === null ||
          !account.data?.user || portalEmail(account.data.user.email) !== email ||
          !portalAccountExclusive(patients.data.map(p => p.id), pac.id, staff.count, external.count)) return json(PORTAL_INVITE_RESPONSE);
    }
    // Use the public Auth client so the normal provider email/rate limits apply.
    const publicAuth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { error: sendError } = await publicAuth.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } });
    if (sendError) {
      console.error("portal first access email unconfirmed", { code: sendError.code || "provider_error" });
      return json(PORTAL_INVITE_RESPONSE);
    }
    const { error: auditError } = await admin.from("action_logs").insert({
      user_id: pac.id, role: "paciente", acao: "portal_convite_primeiro_acesso",
      entidade: "paciente", entidade_id: pac.id, modulo: "portal_paciente", status: "sucesso",
      detalhes: { motivo_alteracao: "Solicitação de link ao e-mail previamente cadastrado; não confirma ativação." },
    });
    if (auditError) console.error("portal invite audit unconfirmed", { patientId: pac.id });
    return json(PORTAL_INVITE_RESPONSE);
  } catch (e) {
    console.error("portal first access unavailable");
    return json({ error: "Erro interno." }, 500);
  }
});

const sha = async (v: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("portal-cpf:" + v))), b => b.toString(16).padStart(2, "0")).join("");
const GENERIC_FAIL = "CPF, data de nascimento ou senha não conferem. Confira os dados ou procure a unidade.";

// deno-lint-ignore no-explicit-any
async function cpfAccess(admin: any, url: string, anonKey: string | undefined, action: string, body: any) {
  if (!anonKey) return json({ error: "Serviço temporariamente indisponível." }, 503);
  const cpfRaw = typeof body?.cpf === "string" ? body.cpf : "";
  const cpfD = cpfRaw.replace(/\D/g, "");
  if (!/^\d{11}$/.test(cpfD)) return json({ error: "Informe um CPF com 11 números." }, 400);
  const senha = body?.senha;
  if (!portalPasswordValid(senha)) return json({ error: "A senha deve ter pelo menos 8 caracteres, com letras e números." }, 400);
  const key = await sha(cpfD);
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count, error: rlError } = await admin.from("action_logs").select("id", { count: "exact", head: true })
    .eq("acao", "portal_cpf_falha").eq("entidade_id", key).gte("created_at", since);
  if (rlError || count === null) return json({ error: "Serviço temporariamente indisponível." }, 503);
  if (portalCpfLocked(count)) return json({ error: "Muitas tentativas. Aguarde 15 minutos ou procure a unidade." }, 429);
  const fail = async (status = 401, msg = GENERIC_FAIL) => {
    await admin.from("action_logs").insert({ user_id: key, role: "paciente", acao: "portal_cpf_falha", entidade: "paciente", entidade_id: key, modulo: "portal_paciente", status: "erro", detalhes: { motivo_alteracao: "Tentativa de acesso por CPF não confirmada." } });
    return json({ error: msg }, status);
  };
  const { data: lista, error: lookupError } = await admin.from("pacientes").select("id,auth_user_id,data_nascimento").in("cpf", [cpfD, fmtCpf(cpfD)]);
  if (lookupError) return json({ error: "Serviço temporariamente indisponível." }, 503);
  const { data: cfg } = await admin.from("system_config").select("configuracoes").eq("id", "default").maybeSingle();
  const signIn = async (email: string) => {
    const pub = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data, error } = await pub.auth.signInWithPassword({ email, password: senha });
    return error || !data?.session ? null : { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
  };

  if (action === "activate_cpf") {
    const identity = portalFirstAccessIdentity(cpfRaw, body?.dataNascimento);
    if (!identity) return json({ error: "Confira o CPF e a data de nascimento." }, 400);
    const matches = (lista || []).filter((p: any) => String(p.data_nascimento || "").slice(0, 10) === identity.birth);
    if (matches.length !== 1) return await fail();
    const pac = matches[0];
    if (pac.auth_user_id) return json({ error: "Este cadastro já possui acesso. Entre com CPF e senha ou use Esqueci minha senha." }, 409);
    if (!portalCanInvite((cfg as any)?.configuracoes?.portalPaciente, pac.id)) return json({ error: "Acesso ao portal indisponível para este cadastro. Procure a unidade." }, 403);
    const email = portalCpfLoginEmail(cpfD)!;
    const { data: created, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { tipo: "paciente", login: "cpf" } });
    if (error || !created?.user?.id) return json({ error: "Não foi possível criar o acesso. Procure a unidade." }, 409);
    const { data: linked, error: linkError } = await admin.from("pacientes").update({ auth_user_id: created.user.id })
      .eq("id", pac.id).is("auth_user_id", null).select("id").maybeSingle();
    if (linkError || linked?.id !== pac.id) {
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ error: "Não foi possível vincular o acesso. Tente novamente ou procure a unidade." }, 409);
    }
    await admin.from("action_logs").insert({ user_id: pac.id, role: "paciente", acao: "portal_primeiro_acesso_cpf", entidade: "paciente", entidade_id: pac.id, paciente_id: pac.id, modulo: "portal_paciente", status: "sucesso", detalhes: { motivo_alteracao: "Primeiro acesso ao portal validado por CPF e data de nascimento." } });
    const session = await signIn(email);
    return json({ success: true, session });
  }

  // login_cpf: only accounts linked to exactly one patient with this CPF.
  const linkedPatients = (lista || []).filter((p: any) => p.auth_user_id);
  if (linkedPatients.length !== 1) return await fail();
  const { data: account, error: accErr } = await admin.auth.admin.getUserById(linkedPatients[0].auth_user_id);
  if (accErr || !account?.user?.email) return await fail();
  const session = await signIn(account.user.email);
  if (!session) return await fail();
  return json({ success: true, session });
}
