// Supabase Edge Function "crm-admin" (verify_jwt: false – it checks the caller itself).
// Proposed version: adds 3-day WhatsApp login links (action "link") and their exchange (action "redeem").
// Not deployed yet – waiting for Ran's approval.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const j = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const emailOf = (k: string) => `${k}@agents.kings-jerusalem.com`;
const LINK_DAYS = 3;   // a WhatsApp login link works for 3 days
const REUSE_MIN = 30;  // after the first tap it keeps working for 30 minutes (WhatsApp browser -> Safari), then never again

function newToken() {
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function ensureUser(admin: any, prof: any, key: string) {
  if (prof.auth_user_id) return { uid: prof.auth_user_id as string };
  const { data, error } = await admin.auth.admin.createUser({ email: emailOf(key), email_confirm: true, user_metadata: { key } });
  if (error) return { error: error.message };
  await admin.from("crm_profiles").update({ auth_user_id: data.user!.id }).eq("key", key);
  return { uid: data.user!.id };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return j({ error: "method" }, 405);
  const admin = createClient(URL, SR, { auth: { persistSession: false, autoRefreshToken: false } });
  let body: any;
  try { body = await req.json(); } catch { return j({ error: "bad json" }, 400); }
  const action = String(body.action || "");
  const key = String(body.key || "");

  if (action === "bootstrap") return j({ error: "ההפעלה הראשונה כבר בוצעה. מנהל קיים שולח קישור הזמנה מלשונית צוות." }, 410);

  // Public: exchange a WhatsApp login link (#join=TOKEN) for a one-time Supabase sign-in token.
  // The token is random (192 bits), expires after LINK_DAYS, and stops working REUSE_MIN minutes after its first use.
  // A newer link for the same agent does not cancel older ones.
  if (action === "redeem") {
    const token = String(body.token || "");
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return j({ error: "invalid" }, 400);
    const { data: l } = await admin.from("crm_login_links").select("*").eq("token", token).maybeSingle();
    if (!l) return j({ error: "invalid" }, 404);
    const now = Date.now();
    if (new Date(l.expires_at).getTime() < now) return j({ error: "expired" }, 410);
    if (l.first_used_at && now - new Date(l.first_used_at).getTime() > REUSE_MIN * 60000) return j({ error: "used" }, 410);
    const { data: prof } = await admin.from("crm_profiles").select("*").eq("key", l.agent_key).maybeSingle();
    if (!prof || !prof.active) return j({ error: "inactive" }, 403);
    const u = await ensureUser(admin, prof, l.agent_key);
    if (u.error) return j({ error: u.error }, 400);
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: emailOf(l.agent_key) });
    if (error) return j({ error: error.message }, 400);
    await admin.from("crm_login_links").update({ first_used_at: l.first_used_at || new Date().toISOString(), uses: (l.uses || 0) + 1 }).eq("token", token);
    return j({ ok: true, token_hash: data.properties.hashed_token, key: l.agent_key, name: prof.full_name, email: emailOf(l.agent_key) });
  }

  // Everything else: caller must be a signed-in admin
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await admin.auth.getUser(jwt);
  if (!u?.user) return j({ error: "לא מחובר" }, 401);
  const { data: me } = await admin.from("crm_profiles").select("key,role,active").eq("auth_user_id", u.user.id).maybeSingle();
  if (!me || me.role !== "admin" || !me.active) return j({ error: "רק מנהל" }, 403);

  const { data: prof } = await admin.from("crm_profiles").select("*").eq("key", key).maybeSingle();
  if (!prof || !prof.active) return j({ error: "סוכן לא קיים" }, 404);

  if (action === "link") {
    const r = await ensureUser(admin, prof, key);
    if (r.error) return j({ error: r.error }, 400);
    const token = newToken();
    const expires_at = new Date(Date.now() + LINK_DAYS * 86400000).toISOString();
    const { error } = await admin.from("crm_login_links").insert({ token, agent_key: key, created_by: me.key, expires_at });
    if (error) return j({ error: error.message }, 400);
    return j({ ok: true, token, expires_at, days: LINK_DAYS });
  }

  // Old flow (one-hour link; a newer one cancels it) – kept for pages still open on an older version
  if (action === "invite") {
    const r = await ensureUser(admin, prof, key);
    if (r.error) return j({ error: r.error }, 400);
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: emailOf(key) });
    if (error) return j({ error: error.message }, 400);
    return j({ ok: true, token_hash: data.properties.hashed_token });
  }

  if (action === "deactivate") {
    if (prof.auth_user_id) await admin.auth.admin.signOut(prof.auth_user_id).catch(() => {});
    await admin.from("crm_profiles").update({ active: false }).eq("key", key);
    await admin.from("crm_login_links").delete().eq("agent_key", key);
    return j({ ok: true });
  }

  return j({ error: "unknown action" }, 400);
});
