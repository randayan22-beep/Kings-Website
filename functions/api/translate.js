// POST /api/translate — Hebrew listing description → natural English for Janglo (English-speaking buyers in Jerusalem).
// Runs on Cloudflare Workers AI (same "AI" binding as /api/voice). Only signed-in CRM agents may call it.
const SB = 'https://fqnvnaprmoujmxlizhva.supabase.co';
const KEY = 'sb_publishable_j7O4b-RIekwYLY_FWaIx9g_BN3jLSCY';
const LLMS = ['@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/mistralai/mistral-small-3.1-24b-instruct'];
const PROMPT = `You translate Hebrew real-estate listings from a Jerusalem brokerage into natural, polished English for English-speaking buyers (Janglo).
Rules:
- Translate faithfully. Do not add facts, superlatives or claims that are not in the Hebrew.
- Keep numbers, sizes and prices exactly.
- Jerusalem neighbourhoods by their common English names (רחביה → Rehavia, טלביה → Talbiyeh, קטמון הישנה → Old Katamon, המושבה הגרמנית → the German Colony, בקעה → Baka, ארנונה → Arnona, נחלאות → Nachlaot, מרכז העיר → the City Center).
- Israeli terms: ממ"ד → safe room (mamad); מרפסת סוכה → sukkah balcony; תמ"א 38 → TAMA 38 (urban renewal); פינוי-בינוי → Pinui-Binui (urban renewal project); מחסן → storage room; חניה → parking.
- Output only the English text, no preface, no quotes.`;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function agentOf(req) {
  const tok = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!tok) return null;
  const u = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: KEY, Authorization: 'Bearer ' + tok } });
  if (!u.ok) return null;
  const { id } = await u.json();
  const r = await fetch(`${SB}/rest/v1/crm_profiles?auth_user_id=eq.${id}&active=eq.true&select=key`, { headers: { apikey: KEY, Authorization: 'Bearer ' + tok } });
  if (!r.ok) return null;
  return (await r.json())[0]?.key || null;
}
function pickText(r) {
  if (!r) return '';
  if (typeof r === 'string') return r;
  if (typeof r.response === 'string') return r.response;
  const c = r.choices?.[0]?.message?.content; if (typeof c === 'string') return c;
  const o = r.output?.flatMap?.(x => x.content || [])?.find?.(x => x.text)?.text; if (o) return o;
  return '';
}

export async function onRequestPost({ request, env }) {
  if (!env.AI) return json({ error: 'no_ai_binding', message: 'Workers AI לא מחובר לפרויקט' }, 503);
  if (!(await agentOf(request).catch(() => null))) return json({ error: 'unauthorized' }, 401);
  const { text } = await request.json().catch(() => ({}));
  const he = String(text || '').trim().slice(0, 4000);
  if (!he) return json({ error: 'empty', message: 'אין תיאור לתרגם' }, 400);
  for (const model of LLMS) {
    try {
      const r = await env.AI.run(model, { messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: he }], max_tokens: 1200, temperature: 0.2 });
      const en = pickText(r).trim().replace(/^["“]|["”]$/g, '');
      if (en && !/[א-ת]{4,}/.test(en)) return json({ en });
    } catch (_) { }
  }
  return json({ error: 'failed', message: 'שירות התרגום לא החזיר תשובה' }, 502);
}
