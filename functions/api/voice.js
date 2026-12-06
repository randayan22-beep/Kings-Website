// POST /api/voice — an agent's voice note → transcript + structured CRM fields.
// Runs on Cloudflare Workers AI (binding "AI", set in the Pages project: Settings → Bindings → Workers AI).
// Free daily allocation: 10,000 neurons. Whisper turbo ≈ 47 neurons per audio minute; the field
// extraction ≈ 25–30 neurons per note, so well over 100 one-minute notes a day cost nothing.
// Only signed-in CRM agents may call it (Supabase session token, checked against crm_profiles).
const SB = 'https://fqnvnaprmoujmxlizhva.supabase.co';
const KEY = 'sb_publishable_j7O4b-RIekwYLY_FWaIx9g_BN3jLSCY';
const STT = '@cf/openai/whisper-large-v3-turbo';
// Chosen after testing on real Hebrew agent notes (Dec 2026): Llama 4 Scout got every field right, ~2–4 s, ~25 neurons.
const LLMS = ['@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/mistralai/mistral-small-3.1-24b-instruct'];
const MAX_BYTES = 6 * 1024 * 1024; // ~5 minutes of compressed speech
const HOODS = ['רחביה', 'טלביה', 'המושבה הגרמנית', 'המושבה היוונית', 'קטמון הישנה', 'בקעה', 'ארנונה', 'אבו תור', 'מרכז העיר', 'נחלאות', 'מוסררה', 'בית הכרם', 'ממילא', 'ימין משה', 'הרובע היהודי', 'קרית שמואל', 'רסקו', 'שערי חסד', 'גבעת שאול', 'הר נוף', 'רמות', 'תלפיות', 'קרית יובל', 'בית וגן', 'הגבעה הצרפתית', 'ארמון הנציב', 'עין כרם'];
const TYPES = ['דירה', 'פנטהאוז', 'דופלקס', 'דירת גן', 'בית פרטי', 'פרויקט חדש'];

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

const PROMPTS = {
  client: `אתה עוזר במשרד תיווך בירושלים. סוכן הקליט הערה קולית על לקוח שמחפש נכס. חלץ ממנה שדות.
החזר JSON בלבד, בלי טקסט נוסף, במבנה:
{"name": string|null, "phone": string|null, "deal": "מכירה"|"השכרה"|null, "budget": number|null, "rooms": number|null, "type": string|null, "hoods": string[], "notes": string}
- deal: "מכירה" אם הלקוח רוצה לקנות, "השכרה" אם רוצה לשכור.
- budget: תקציב מקסימלי בשקלים כמספר מלא (למשל "חמש וחצי מיליון" → 5500000). שכירות: לחודש.
- rooms: מספר חדרים מינימלי (3.5 מותר).
- type: אחד מ: ${TYPES.join(', ')} – או null.
- hoods: רק מתוך הרשימה: ${HOODS.join(', ')}. אם נאמרה שכונה בשם קצת אחר, התאם לשם מהרשימה.
- phone: ספרות בלבד, אם נאמר.
- notes: כל שאר המידע החשוב (דרישות, לוחות זמנים, משפחה, מקור הפנייה), בעברית, בקצרה. בלי לחזור על השדות שכבר חולצו.
אל תמציא מידע שלא נאמר – השאר null.`,
  property: `אתה עוזר במשרד תיווך בירושלים. סוכן הקליט הערה קולית על נכס. חלץ ממנה שדות.
החזר JSON בלבד, בלי טקסט נוסף, במבנה:
{"title": string|null, "deal": "מכירה"|"השכרה"|null, "type": string|null, "hood": string|null, "address": string|null, "price": number|null, "rooms": number|null, "sqm": number|null, "floor": number|null, "exclusive": boolean|null, "desc": string, "private": string}
- title: כותרת שיווקית קצרה (עד 8 מילים), למשל "דירת 4 חדרים עם מרפסת סוכה ברחביה".
- type: אחד מ: ${TYPES.join(', ')} – או null. hood: מתוך: ${HOODS.join(', ')} – או null.
- price: בשקלים כמספר מלא. floor: 0 לקרקע.
- desc: תיאור שיווקי של הנכס בעברית, 2–4 משפטים, רק לפי מה שנאמר.
- private: מידע פנימי שאסור לפרסם (שם/טלפון הבעלים, גמישות במחיר, סיבת מכירה, עמלה) – או "".
אל תמציא מידע שלא נאמר – השאר null.`,
};

function pickText(r) {
  if (!r) return '';
  if (typeof r === 'string') return r;
  if (typeof r.response === 'string') return r.response;
  const c = r.choices?.[0]?.message?.content; if (typeof c === 'string' && c.includes('{')) return c;
  if (r.response && typeof r.response === 'object') return JSON.stringify(r.response);
  const o = r.output?.flatMap?.(x => x.content || [])?.find?.(x => x.text)?.text; if (o) return o;
  return '';
}
function parseJSON(t) {
  const m = String(t).replace(/```(?:json)?/g, '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (_) { return null; }
}
function clean(kind, f) {
  if (!f || typeof f !== 'object') return {};
  const num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };
  const o = {};
  if (kind === 'client') {
    if (f.name) o.name = String(f.name).slice(0, 80);
    if (f.phone) { const d = String(f.phone).replace(/\D/g, ''); if (d.length >= 9) o.phone = d; }
    if (f.deal === 'מכירה' || f.deal === 'השכרה') o.deal = f.deal;
    if (num(f.budget)) o.budget = Math.round(num(f.budget));
    if (num(f.rooms)) o.rooms = num(f.rooms);
    if (TYPES.includes(f.type)) o.type = f.type;
    o.hoods = (Array.isArray(f.hoods) ? f.hoods : []).filter(h => HOODS.includes(h));
    if (f.notes) o.notes = String(f.notes).slice(0, 2000);
  } else {
    if (f.title) o.title = String(f.title).slice(0, 120);
    if (f.deal === 'מכירה' || f.deal === 'השכרה') o.deal = f.deal;
    if (TYPES.includes(f.type)) o.type = f.type;
    if (HOODS.includes(f.hood)) o.hood = f.hood;
    if (f.address) o.address = String(f.address).slice(0, 120);
    for (const k of ['price', 'rooms', 'sqm']) if (num(f[k])) o[k] = k === 'rooms' ? num(f[k]) : Math.round(num(f[k]));
    if (f.floor === 0 || num(f.floor) !== null) o.floor = f.floor === 0 ? 0 : Math.round(num(f.floor));
    if (typeof f.exclusive === 'boolean') o.exclusive = f.exclusive;
    if (f.desc) o.desc = String(f.desc).slice(0, 3000);
    if (f.private) o.private = String(f.private).slice(0, 2000);
  }
  return o;
}

export async function onRequestPost({ request, env }) {
  if (!env.AI) return json({ error: 'no_ai_binding', message: 'Workers AI לא מחובר לפרויקט (Settings → Bindings).' }, 503);
  const agent = await agentOf(request).catch(() => null);
  if (!agent) return json({ error: 'unauthorized' }, 401);
  const qk = new URL(request.url).searchParams.get('kind');
  const kind = qk === 'property' ? 'property' : qk === 'feedback' ? 'feedback' : 'client';
  const buf = await request.arrayBuffer();
  if (!buf.byteLength) return json({ error: 'empty' }, 400);
  if (buf.byteLength > MAX_BYTES) return json({ error: 'too_large' }, 413);

  let text = '';
  try {
    const prompt = kind === 'feedback' ? 'משוב של סוכן נדל"ן על אפליקציית ה-CRM: מסך, כפתור, לשונית, נכסים, לקוחות, שוק, סינון, תקלה, לא עובד, הייתי רוצה ש.'
      : 'הערה של סוכן נדל"ן בירושלים: לקוח, נכס, חדרים, מטר, מיליון שקל, שכונה, רחביה, טלביה, קטמון, בקעה, ארנונה.';
    const r = await env.AI.run(STT, { audio: b64(buf), language: 'he', vad_filter: true, initial_prompt: prompt });
    text = (r?.text || (r?.segments || []).map(s => s.text).join(' ') || '').trim();
  } catch (e) { return json({ error: 'stt_failed', message: String(e?.message || e) }, 502); }
  // Whisper fills silence/mumbling with stock phrases ("תודה רבה", subtitle credits); treat those as no speech
  if (!text || /^(תודה( רבה)?|כתוביות[^.]*|תורגם[^.]*|thank you)[.!]?$/i.test(text)) return json({ error: 'no_speech' }, 422);

  if (kind === 'feedback') return json({ kind, text }); // feedback: the transcript is all we need
  let fields = {};
  for (const model of LLMS) { // fallback model if the first fails or returns no JSON; the transcript alone is still useful
    try {
      const r = await env.AI.run(model, { messages: [{ role: 'system', content: PROMPTS[kind] }, { role: 'user', content: text }], max_tokens: 1200, temperature: 0.1 });
      const f = parseJSON(pickText(r)); if (f) { fields = clean(kind, f); break; }
    } catch (_) { }
  }
  return json({ kind, text, fields });
}
