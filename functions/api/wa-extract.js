// POST /api/wa-extract – called by the WhatsApp bridge on the office Mac (header x-wa-token).
// Reads one WhatsApp chat between an agent and a contact, and returns what the contact needs as CRM fields
// (roles, budget, rooms, neighbourhoods, musts, the property they sell…). The chat text is not stored anywhere:
// only the extracted fields go to wa_contacts.ai, for the agent to approve in "ייבוא הלקוחות שלי".
// Workers AI free allocation is 10,000 neurons/day; wa_bridge.ai_cap keeps the rest for voice notes.
const SB = 'https://fqnvnaprmoujmxlizhva.supabase.co';
const KEY = 'sb_publishable_j7O4b-RIekwYLY_FWaIx9g_BN3jLSCY';
const MODELS = [['@cf/meta/llama-4-scout-17b-16e-instruct', 24545, 77273], ['@cf/mistralai/mistral-small-3.1-24b-instruct', 31876, 50488]];
const MUSTS = ['מעלית', 'חניה', 'ממ״ד', 'מרפסת', 'מרפסת סוכה', 'מחסן', 'דירת גן / קרקע', 'קומה גבוהה', 'נגישות', 'משופצת', 'שקט', 'נוף'];
const ROLES = ['לקנות', 'לשכור', 'למכור', 'להשכיר'];
const TYPES = ['דירה', 'דירת גן', 'פנטהאוז', 'דופלקס', 'בית פרטי', 'קוטג׳', 'מגרש', 'מסחרי'];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const rpc = async (fn, args) => {
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const t = await r.text(); if (!r.ok) throw new Error(`${fn} ${r.status} ${t.slice(0, 200)}`); return t ? JSON.parse(t) : null;
};

const SYS = `אתה עוזר למשרד תיווך נדל"ן בירושלים. תקבל שיחת וואטסאפ בין סוכן ("אני") לאיש קשר ("הוא"). החזר JSON בלבד, בלי טקסט נוסף ובלי \`\`\`, במבנה:
{"client":true/false,"who":"קונה|מוכר|שוכר|משכיר|משקיע|מתווך|אחר","roles":[],"budget":null,"rooms":null,"type":null,"hoods":[],"must":[],"avoid":"","when":"","finance":"","sell":null,"summary":""}
- client=true לכל מי שרוצה לקנות, למכור, לשכור או להשכיר נכס, גם אם עוד לא סגר. client=false למשפחה, חברים, ספקים, אנשי מקצוע ושיחות שלא קשורות לנדל"ן. מתווך ממשרד אחר: who="מתווך", client=false.
- roles: מתוך "לקנות","לשכור","למכור","להשכיר" – כל מה שמתאים (אפשר כמה).
- budget: תקציב קנייה/שכירות בשקלים כמספר ("4 מיליון" = 4000000, "8 אלף לחודש" = 8000). rooms: מספר החדרים המבוקש (המינימום).
- type: אחד מ: ${TYPES.join(', ')}. hoods: שכונות בירושלים שהוא מחפש.
- must: רק מתוך: ${MUSTS.join(', ')}. avoid: מה לא מתאים לו. when: מתי צריך. finance: מצב המימון.
- sell: אם יש לו נכס למכור/להשכיר: {"hood":"","addr":"","type":"","rooms":null,"sqm":null,"floor":null,"price":null,"desc":""}, אחרת null.
- summary: משפט אחד קצר בעברית – מה הוא צריך ואיפה זה עומד (למשל: ראה 2 דירות, מחכה לאישור משכנתא).
מלא רק מה שנאמר בשיחה, בלי לנחש. אם לא ידוע – null או ריק.`;

function pickText(r) {
  if (!r) return '';
  if (typeof r === 'string') return r;
  if (typeof r.response === 'string') return r.response;
  if (r.response && typeof r.response === 'object') return JSON.stringify(r.response);
  const c = r.choices?.[0]?.message?.content; if (typeof c === 'string') return c;
  return '';
}
function parseJSON(t) {
  const m = String(t).replace(/```(?:json)?/g, '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (_) { return null; }
}
const num = v => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : +String(v).replace(/[^\d.]/g, ''); return Number.isFinite(n) && n > 0 ? n : null; };
const str = (v, max = 200) => typeof v === 'string' ? v.trim().slice(0, max) : '';
function clean(f) {
  const who = str(f.who, 20).split('|')[0];
  let roles = (Array.isArray(f.roles) ? f.roles : []).filter(r => ROLES.includes(r));
  const s = f.sell && typeof f.sell === 'object' ? f.sell : null;
  const sell = s ? Object.fromEntries(Object.entries({ hood: str(s.hood, 60), addr: str(s.addr, 120), type: TYPES.includes(s.type) ? s.type : '', rooms: num(s.rooms), sqm: num(s.sqm), floor: s.floor == null || s.floor === '' || isNaN(+s.floor) ? null : +s.floor, price: num(s.price), desc: str(s.desc, 300) }).filter(([, v]) => v !== '' && v != null)) : null;
  let budget = num(f.budget); if (budget && budget < 100) budget = budget * 1e6; // "4" meaning millions
  return {
    client: f.client === true || f.client === 'true', who, roles,
    budget, rooms: num(f.rooms), type: TYPES.includes(f.type) ? f.type : null,
    hoods: (Array.isArray(f.hoods) ? f.hoods : []).map(h => str(h, 40)).filter(Boolean).slice(0, 8),
    must: (Array.isArray(f.must) ? f.must : []).filter(m => MUSTS.includes(m)),
    avoid: str(f.avoid), when: str(f.when, 80), finance: str(f.finance, 120),
    sell: sell && Object.keys(sell).length ? sell : null, summary: str(f.summary, 240)
  };
}

export async function onRequestPost({ request, env }) {
  if (!env.AI) return json({ error: 'no_ai_binding' }, 503);
  const token = request.headers.get('x-wa-token') || '';
  let body; try { body = await request.json(); } catch (_) { return json({ error: 'bad_json' }, 400); }
  const { agent, phone, chat, upto } = body || {};
  if (!agent || !phone || !chat) return json({ error: 'missing' }, 400);
  let left;
  try { left = await rpc('wa_svc_ai_left', { p_token: token }); } catch (_) { return json({ error: 'unauthorized' }, 401); }
  if (left < 150) return json({ error: 'quota', left }, 429);

  const text = String(chat).slice(-7000);
  for (const [model, nIn, nOut] of MODELS) {
    try {
      const r = await env.AI.run(model, { messages: [{ role: 'system', content: SYS }, { role: 'user', content: text }], max_tokens: 700, temperature: 0.1 });
      const u = r?.usage || {};
      const neurons = u.neurons ?? ((u.prompt_tokens || text.length / 2 + 900) * nIn + (u.completion_tokens || 250) * nOut) / 1e6;
      const f = parseJSON(pickText(r));
      if (!f) { await rpc('wa_svc_ai_save', { p_token: token, p_agent: agent, p_phone: phone, p_ai: null, p_upto: null, p_neurons: neurons }); continue; }
      const ai = { ...clean(f), model: model.split('/').pop() };
      await rpc('wa_svc_ai_save', { p_token: token, p_agent: agent, p_phone: phone, p_ai: ai, p_upto: upto || null, p_neurons: neurons });
      return json({ ok: true, ai, neurons: Math.round(neurons) });
    } catch (e) {
      const m = String(e?.message || e);
      if (/allocation|quota|limit|3036|4006/i.test(m)) return json({ error: 'quota', message: m.slice(0, 200) }, 429);
    }
  }
  return json({ error: 'ai_failed' }, 502);
}
