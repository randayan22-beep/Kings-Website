// POST /api/scan — a photo of a client list, a notebook page, a business card or a phone screen → contacts
// (name, phone, note) for the agent to review one by one in "ייבוא הלקוחות שלי". Nothing is saved here.
// Runs on Cloudflare Workers AI (binding "AI"); only signed-in CRM agents may call it.
const SB = 'https://fqnvnaprmoujmxlizhva.supabase.co';
const KEY = 'sb_publishable_j7O4b-RIekwYLY_FWaIx9g_BN3jLSCY';
const MODELS = ['@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/mistralai/mistral-small-3.1-24b-instruct'];
const MAX_BYTES = 4 * 1024 * 1024;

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
function b64(buf) {
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const PROMPT = `אתה עוזר במשרד תיווך בירושלים. בתמונה יש רשימת לקוחות, דף מחברת, כרטיס ביקור, צילום מסך של טלפון או מספר טלפון בודד.
חלץ את כל אנשי הקשר שמופיעים בה. החזר JSON בלבד, בלי טקסט נוסף, במבנה:
{"contacts":[{"name": string|null, "phone": string, "note": string}]}
- phone: מספר טלפון ישראלי כפי שהוא כתוב (ספרות בלבד או עם מקפים). רק מספרים שבאמת מופיעים בתמונה – לא להמציא.
- name: השם שכתוב ליד המספר, או null.
- note: כל מה שכתוב ליד האיש (מה הוא מחפש, שכונה, תקציב, חדרים, קונה/מוכר/שוכר) – בקצרה, בעברית. אם אין – "".
אם אין בתמונה אף מספר טלפון – {"contacts":[]}.`;

function parse(text) {
  if (text && typeof text === 'object') return Array.isArray(text.contacts) ? text.contacts : null; /* some models return the JSON already parsed */
  const m = String(text || '').match(/\{[\s\S]*\}/); if (!m) return null;
  try { const o = JSON.parse(m[0]); return Array.isArray(o.contacts) ? o.contacts : null; } catch { return null; }
}
const telOk = p => { const d = String(p || '').replace(/\D/g, '').replace(/^972/, '0'); return /^0\d{8,9}$/.test(d) ? d : null; };

export async function onRequestPost({ request, env }) {
  const agent = await agentOf(request);
  if (!agent) return json({ error: 'auth', message: 'צריך להיות מחובר ל-CRM' }, 401);
  if (!env.AI) return json({ error: 'no_ai_binding', message: 'Workers AI לא מחובר לפרויקט' }, 503);
  const buf = await request.arrayBuffer();
  if (!buf.byteLength) return json({ error: 'empty', message: 'לא התקבלה תמונה' }, 400);
  if (buf.byteLength > MAX_BYTES) return json({ error: 'big', message: 'התמונה גדולה מדי' }, 413);
  return scan(env, buf, request.headers.get('Content-Type') || 'image/jpeg');
}
// TEMPORARY self-test on a fixed sample image (no user input) – removed after checking the models
export async function onRequestGet({ request, env }) {
  if (new URL(request.url).searchParams.get('selftest') !== '1') return json({ error: 'method' }, 405);
  const r = await env.ASSETS.fetch(new URL('/crm/img/scan-selftest.jpg', request.url));
  return scan(env, await r.arrayBuffer(), 'image/jpeg');
}
async function scan(env, buf, type) {
  const url = `data:${type};base64,${b64(buf)}`;
  let last = '';
  for (const model of MODELS) {
    try {
      const r = await env.AI.run(model, {
        messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: [{ type: 'text', text: 'חלץ את אנשי הקשר מהתמונה.' }, { type: 'image_url', image_url: { url } }] }],
        max_tokens: 2000, temperature: 0.1,
      });
      const list = parse(r?.response ?? r?.choices?.[0]?.message?.content);
      if (!list) { last = 'no_json'; continue; }
      const seen = new Set(); const contacts = [];
      for (const c of list) {
        const tel = telOk(c.phone); if (!tel || seen.has(tel)) continue; seen.add(tel);
        contacts.push({ name: String(c.name || '').trim().slice(0, 60) || null, phone: tel, note: String(c.note || '').trim().slice(0, 300) });
      }
      return json({ ok: true, contacts, model });
    } catch (e) { last = String(e).slice(0, 200); }
  }
  return json({ error: 'ai_failed', message: 'לא הצלחתי לקרוא את התמונה. נסו צילום חד יותר, ישר ומואר.', detail: last }, 502);
}
