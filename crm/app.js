import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SB = 'https://fqnvnaprmoujmxlizhva.supabase.co';
const KEY = 'sb_publishable_j7O4b-RIekwYLY_FWaIx9g_BN3jLSCY';
const sb = createClient(SB, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'kings-crm-auth' } });
const emailOf = k => `${k}@agents.kings-jerusalem.com`;

const SITE = 'https://www.kings-jerusalem.com/p/'; /* share link with photo preview in WhatsApp */
const B44 = 'https://base44.app/api/apps/695ef89753c5a9fa95b0602f/files/';
const HOODS = ['רחביה','טלביה','המושבה הגרמנית','המושבה היוונית','קטמון הישנה','בקעה','ארנונה','אבו תור','מרכז העיר','נחלאות','מוסררה','בית הכרם','ממילא','ימין משה','הרובע היהודי','קרית שמואל','רסקו','שערי חסד','גבעת שאול','הר נוף','רמות','תלפיות','קרית יובל','בית וגן','הגבעה הצרפתית','ארמון הנציב','עין כרם'];
const TYPES = ['דירה','פנטהאוז','דופלקס','דירת גן','בית פרטי','פרויקט חדש'];
const STATUS = ['פעיל','במשא ומתן','נמכר','מוקפא'];
const COLORS = ['#0a1c33','#7a5d17','#14532d','#6b2737','#1e3a8a','#5b3a8a','#0f766e','#9a3412'];

let A = [], props = {}, clients = {}, SIGN = [], MKT = [], INBOX = [], me = '', meRow = null, tab = 'props', loadedAt = 0;
const sel = new Set(), msel = new Set();
const F = { q: '', view: 'all', hood: '', sort: 'new' };
const MF0 = { q: '', hoods: [], srcs: [], types: [], rMin: '', rMax: '', pMin: '', pMax: '', sMin: '', sMax: '', ppmMax: '', age: '', drop: false, shown: 60, sort: 'new' };
const MF = JSON.parse(JSON.stringify(MF0));
const mfCount = () => ['hoods', 'srcs', 'types'].reduce((n, k) => n + (MF[k].length ? 1 : 0), 0) + [['rMin', 'rMax'], ['pMin', 'pMax'], ['sMin', 'sMax'], ['ppmMax'], ['age']].filter(g => g.some(k => MF[k] !== '')).length + (MF.drop ? 1 : 0);
const CF = { q: '' };

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => n ? '₪' + Number(n).toLocaleString('he-IL') : 'מחיר לפי פנייה';
const ic = n => `<svg class="ico"><use href="#i-${n}"/></svg>`;
const ag = id => A.find(a => a.id === id);
const isAdmin = () => !!ag(me)?.admin;
const canEdit = p => isAdmin() || p.owner === me || (p.co || []).includes(me);
const canPriv = p => isAdmin() || p.owner === me;
const initials = n => (n || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2);
const avColor = id => COLORS[Math.abs([...String(id)].reduce((s, c) => s * 31 + c.charCodeAt(0) | 0, 7)) % COLORS.length];
const av = id => { const a = ag(id); return `<span class="av" style="background:${avColor(id)}">${esc(initials(a ? a.name : '?'))}</span>`; };
const wa = (phone, text) => 'https://wa.me/' + String(phone || '').replace(/\D/g, '').replace(/^0/, '972') + (text ? '?text=' + encodeURIComponent(text) : '');
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2600); };
const all = () => Object.values(props);
const dmy = d => d ? String(d).slice(0, 10).split('-').reverse().join('.') : '';
const purl = s => !s ? '' : s.startsWith('sb:') ? `${SB}/storage/v1/object/public/property-photos/${s.slice(3)}` : s.startsWith('w/') ? 'https://www.kings-jerusalem.com/img/' + s : /^(m:|p:)/.test(s) ? B44 + (s.startsWith('m:') ? 'mp/public/' : 'public/') + '695ef89753c5a9fa95b0602f/' + s.slice(2) : s;
const thumb = (s, w) => { const u = purl(s); return /^https:\/\/fqnvnaprmoujmxlizhva/.test(u) ? 'https://wsrv.nl/?url=' + encodeURIComponent(u.slice(8)) + '&w=' + w + '&fit=inside&we&output=webp&q=78' : u; };
const ppm = (price, sqm) => price && sqm ? '₪' + Math.round(price / sqm).toLocaleString('he-IL') + ' למ״ר' : '';
const MKT_START = '2026-11-29'; /* first crawl: everything was "first seen" that day, so it isn't new */
const isNew = (d, days = 3) => d && String(d) > MKT_START && (Date.now() - new Date(d).getTime()) < days * 864e5;
const fail = (e, m) => { console.error(e); toast((m || 'שגיאה') + (e?.message ? ': ' + e.message : '')); };

/* ---------- data ---------- */
const fromProp = r => ({ id: r.id, title: r.title, deal: r.deal, type: r.type, hood: r.hood, address: r.address, price: r.price, rooms: r.rooms, sqm: r.sqm, floor: r.floor, desc: r.description, owner: r.owner_key, co: r.co_keys || [], exclusive: r.exclusive, exclUntil: r.excl_until, status: r.status, onSite: r.on_site, photos: r.photos || [], created: r.created_at, source: r.source, site: r.site || {}, home: r.site?.home !== false });
const toProp = p => ({ id: p.id, title: p.title, deal: p.deal, type: p.type, hood: p.hood || null, address: p.address || null, price: p.price || null, rooms: p.rooms || null, sqm: p.sqm || null, floor: p.floor ?? null, description: p.desc || null, owner_key: p.owner, co_keys: p.co || [], exclusive: !!p.exclusive, excl_until: p.exclUntil || null, status: p.status || 'פעיל', on_site: !!p.onSite, photos: p.photos || [], source: p.source || 'CRM', site: { ...(p.site || {}), home: p.home !== false } });
const fromCli = r => ({ id: r.id, agent: r.agent_key, name: r.name, phone: r.phone, deal: r.deal, budget: r.budget, rooms: r.rooms, type: r.type, hoods: r.hoods || [], notes: r.notes, source: r.source, created: r.created_at });

async function loadAll() {
  const [pr, pv, cl, mk, ib, sg] = await Promise.all([
    sb.from('crm_properties').select('*').order('created_at', { ascending: false }),
    sb.from('crm_property_private').select('*'),
    sb.from('crm_clients').select('*').order('created_at', { ascending: false }),
    sb.from('market_listings').select('id,source,url,title,hood,type,rooms,sqm,price,prev_price,price_changed_at,thumb_path,first_seen,last_seen,addr:raw->>address').is('removed_at', null).order('first_seen', { ascending: false }).limit(3000),
    sb.from('crm_inbox').select('*').is('decision', null).order('received_at', { ascending: false }),
    sb.rpc('crm_sign_clients'),
  ]);
  for (const r of [pr, pv, cl, mk, ib]) if (r.error) throw r.error;
  props = {}; for (const r of pr.data) props[r.id] = fromProp(r);
  for (const r of pv.data) if (props[r.property_id]) props[r.property_id].priv = { ownerName: r.owner_name, ownerPhone: r.owner_phone, notes: r.notes };
  clients = {}; for (const r of cl.data) clients[r.id] = fromCli(r);
  MKT = mk.data.map(m => ({ ...m, src: m.source, seen: m.last_seen, first: m.first_seen }));
  INBOX = ib.data;
  SIGN = sg.error ? [] : (sg.data || []);
  loadedAt = Date.now();
  signThumbs();
}
async function signThumbs() {
  const paths = MKT.filter(m => m.thumb_path && !m.thumb).map(m => m.thumb_path);
  for (let i = 0; i < paths.length; i += 300) {
    const { data } = await sb.storage.from('market-thumbs').createSignedUrls(paths.slice(i, i + 300), 60 * 60 * 12);
    const map = new Map((data || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl]));
    for (const m of MKT) if (map.has(m.thumb_path)) m.thumb = map.get(m.thumb_path);
  }
  if (tab === 'market' && !$('#ov').classList.contains('on')) render();
}
async function saveProp(p) {
  const row = toProp(p);
  const { data, error } = props[p.id] ? await sb.from('crm_properties').update(row).eq('id', p.id).select().single() : await sb.from('crm_properties').insert({ ...row, created_by: me }).select().single();
  if (error) throw error;
  props[p.id] = { ...fromProp(data), priv: p.priv };
}
async function savePriv(id, priv) {
  const { error } = await sb.from('crm_property_private').upsert({ property_id: id, owner_name: priv.ownerName || null, owner_phone: priv.ownerPhone || null, notes: priv.notes || null, updated_at: new Date().toISOString() });
  if (error) throw error;
  props[id].priv = priv;
}

/* ---------- property cards ---------- */
function filtered() {
  const q = F.q.trim();
  const r = all().filter(p => (F.view !== 'mine' || p.owner === me || (p.co || []).includes(me)) && (F.view !== 'excl' || p.exclusive) && (F.view !== 'site' || p.onSite) && (F.view !== 'nosite' || !p.onSite) && (!F.hood || p.hood === F.hood)
    && (!q || [p.title, p.hood, p.address, p.desc, ag(p.owner)?.name].join(' ').includes(q)));
  const s = { new: (a, b) => (b.created || '').localeCompare(a.created || ''), low: (a, b) => (a.price || 9e9) - (b.price || 9e9), high: (a, b) => (b.price || 0) - (a.price || 0) }[F.sort];
  return r.sort(s);
}
function card(p) {
  const o = ag(p.owner), picked = sel.has(p.id);
  return `<article class="card ${picked ? 'picked' : ''}" data-open="${esc(p.id)}">
  <div class="ph">${p.photos?.[0] ? `<img src="${esc(thumb(p.photos[0], 600))}" onerror="this.onerror=null;this.src='${esc(purl(p.photos[0]))}'" alt="" loading="lazy">` : 'אין תמונה'}
   <button class="pick" data-pick="${esc(p.id)}" aria-label="בחירה" aria-pressed="${picked}">${picked ? ic('check') : ''}</button>
   <div class="badges">${p.exclusive ? '<span class="b b-ex">בלעדיות</span>' : ''}${p.onSite ? '<span class="b b-site">באתר</span>' : ''}${p.status && p.status !== 'פעיל' ? `<span class="b b-st">${esc(p.status)}</span>` : ''}</div></div>
  <div class="cb"><div class="price">${money(p.price)}</div><div class="ttl">${esc(p.title)}</div>
   <div class="meta">${[p.hood, p.rooms && p.rooms + ' חד׳', p.sqm && p.sqm + ' מ״ר'].filter(Boolean).map(esc).join(' · ')}</div>
   <div class="own">${av(p.owner)}<span>${esc(o ? o.name : 'לא משויך')}</span>${(p.co || []).length ? `<small>${p.co.length > 1 ? '+' + p.co.length + ' שותפים' : '+ שותף'}</small>` : ''}</div></div></article>`;
}
function viewProps() {
  const r = filtered(); const hs = [...new Set(all().map(p => p.hood).filter(Boolean))].sort();
  return `<div class="tools"><label class="search">${ic('search')}<input id="q" type="search" placeholder="חיפוש: רחוב, שכונה, סוכן…" value="${esc(F.q)}"></label>
   ${[['all', 'הכל'], ['mine', 'שלי'], ['excl', 'בלעדיות'], ['site', 'באתר'], ['nosite', 'לא באתר']].map(([v, l]) => `<button class="chip ${F.view === v ? 'on' : ''}" data-view="${v}">${l}</button>`).join('')}
   <select class="sel" id="hoodSel" aria-label="שכונה"><option value="">כל השכונות</option>${hs.map(h => `<option ${F.hood === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select>
   <select class="sel" id="sortSel" aria-label="מיון"><option value="new">חדשים קודם</option><option value="low" ${F.sort === 'low' ? 'selected' : ''}>מחיר ↑</option><option value="high" ${F.sort === 'high' ? 'selected' : ''}>מחיר ↓</option></select><button class="btn pri sm" data-a="add">${ic('plus')}נכס חדש</button></div>
  <p class="count">${r.length} נכסים בתצוגה · לחיצה על ☐ לבחירה ושליחה ללקוח</p>
  ${r.length ? `<div class="grid">${r.map(card).join('')}</div>` : '<div class="empty">אין נכסים בסינון הזה.</div>'}`;
}

/* ---------- property detail ---------- */
function detail(id) {
  const p = props[id]; if (!p) return; const o = ag(p.owner); const mine = p.owner === me; const ed = canEdit(p);
  sheet(`<div class="sh"><h2>${esc(p.title)}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  ${p.photos?.length ? `<div class="gal">${p.photos.map(s => `<a href="${esc(purl(s))}" target="_blank" rel="noopener"><img src="${esc(thumb(s, 1000))}" onerror="this.onerror=null;this.src='${esc(purl(s))}'" alt="" loading="lazy"></a>`).join('')}</div>` : ''}
  <div class="facts"><div><b>${money(p.price)}</b><span>${esc(p.deal || 'מכירה')}</span></div>${p.rooms ? `<div><b>${esc(p.rooms)}</b><span>חדרים</span></div>` : ''}${p.sqm ? `<div><b>${esc(p.sqm)}</b><span>מ״ר</span></div>` : ''}${p.floor != null && p.floor !== '' ? `<div><b>${esc(p.floor)}</b><span>קומה</span></div>` : ''}<div><b>${esc(p.hood || '—')}</b><span>${esc(p.type || '')}</span></div></div>
  <div class="box"><h3>מי מחזיק בנכס</h3>
   <div class="row">${av(p.owner)}<div class="grow"><b>${esc(o ? o.name : 'לא משויך')}</b>${p.exclusive ? ` · <span class="b b-ex">בלעדיות${p.exclUntil ? ' עד ' + esc(dmy(p.exclUntil)) : ''}</span>` : ' · ללא בלעדיות'}</div>
    ${o?.phone && !mine ? `<a class="btn sm" href="tel:${esc(o.phone)}" aria-label="חיוג">${ic('phone')}</a><a class="btn sm wa" href="${wa(o.phone)}" target="_blank" rel="noopener" aria-label="וואטסאפ">${ic('wa')}</a>` : ''}</div>
   ${(p.co || []).map(c => `<div class="row">${av(c)}<div class="grow">${esc(ag(c)?.name || c)} <small style="color:var(--mute)">שותף</small></div></div>`).join('')}</div>
  <div class="box"><div class="row"><div class="grow"><b>מוצג באתר</b><div class="note">${p.onSite ? 'הנכס מופיע ב-kings-jerusalem.com. כיבוי המתג מוריד אותו מהאתר.' : 'הנכס פנימי בלבד. הדלקת המתג מפרסמת אותו באתר.'}</div></div><label class="sw"><input type="checkbox" data-toggle="onSite" ${p.onSite ? 'checked' : ''} ${ed ? '' : 'disabled'} aria-label="מוצג באתר"><span></span></label></div>
   <div class="row"><div class="grow"><b>סטטוס</b></div><select class="sel" data-field="status" ${ed ? '' : 'disabled'}>${STATUS.map(s => `<option ${p.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div></div>
  ${p.desc ? `<div class="box"><h3>תיאור</h3><p class="desc">${esc(p.desc)}</p></div>` : ''}
  ${canPriv(p) ? `<div class="box private"><h3>פרטים פנימיים – לסוכן האחראי ולהנהלה בלבד</h3>
   <div class="form"><label>שם בעל הנכס<input data-priv="ownerName" value="${esc(p.priv?.ownerName || '')}"></label><label>טלפון בעל הנכס<input data-priv="ownerPhone" type="tel" dir="ltr" value="${esc(p.priv?.ownerPhone || '')}"></label>
   <label class="full">הערות (מחיר גמיש, עמלה, זמינות לביקור…)<textarea data-priv="notes">${esc(p.priv?.notes || '')}</textarea></label></div></div>` : `<div class="box private"><h3>פרטי בעל הנכס</h3><p class="note" style="margin:0">גלויים רק ל${esc(o?.name || 'סוכן האחראי')} ולהנהלה. לתיאום ביקור – פנו ל${esc(o?.name || 'סוכן')}.</p></div>`}
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn wa" data-a="sendOne" data-id="${esc(p.id)}">${ic('wa')}שליחה ללקוח</button>
   ${p.onSite ? `<a class="btn" href="${SITE + encodeURIComponent(p.id)}" target="_blank" rel="noopener">${ic('globe')}בדף באתר</a><button class="btn" data-copylink="${esc(SITE + encodeURIComponent(p.id))}">${ic('copy')}קישור לנכס</button>` : ''}
   ${ed ? `<button class="btn" data-a="edit" data-id="${esc(p.id)}">${ic('edit')}עריכה</button>` : ''}</div>
  ${!mine && p.owner ? `<p class="note">הנכס של ${esc(o?.name || '')}. כל סוכן יכול לשלוח אותו ללקוח – כדאי לתאם איתו לפני ביקור.</p>` : ''}</div>`);
  $('#sheet').dataset.pid = id;
}

/* ---------- English versions of client messages ---------- */
const HOOD_EN = { 'רחביה': 'Rehavia', 'טלביה': 'Talbiyeh', 'המושבה הגרמנית': 'the German Colony', 'המושבה היוונית': 'the Greek Colony', 'קטמון הישנה': 'Old Katamon', 'קטמונים': 'Katamonim', 'בקעה': 'Baka', 'ארנונה': 'Arnona', 'אבו תור': 'Abu Tor', 'מרכז העיר': 'the City Center', 'נחלאות': 'Nachlaot', 'מוסררה': 'Musrara', 'בית הכרם': 'Beit HaKerem', 'רמת בית הכרם': 'Ramat Beit HaKerem', 'ממילא': 'Mamilla', 'ימין משה': 'Yemin Moshe', 'הרובע היהודי': 'the Jewish Quarter', 'קרית שמואל': 'Kiryat Shmuel', 'רסקו': 'Rassco', 'שערי חסד': 'Shaarei Chesed', 'גבעת שאול': 'Givat Shaul', 'הר נוף': 'Har Nof', 'רמות': 'Ramot', 'תלפיות': 'Talpiot', 'קרית יובל': 'Kiryat HaYovel', 'בית וגן': 'Bayit VeGan', 'הגבעה הצרפתית': 'French Hill', 'ארמון הנציב': 'Armon HaNatziv', 'עין כרם': 'Ein Kerem', 'גילה': 'Gilo', 'הר חומה': 'Har Homa', 'ניות': 'Nayot', 'קרית הלאום': 'Kiryat HaLeom', 'הולילנד': 'Holyland', 'קרית מנחם': 'Kiryat Menachem', 'מקור חיים': 'Mekor Chaim', 'מלחה': 'Malha', 'רמת שרת': 'Ramat Sharet', 'גבעת מרדכי': 'Givat Mordechai', 'קרית משה': 'Kiryat Moshe', 'גבעת משואה': 'Givat Massuah', 'פסגת זאב': 'Pisgat Zeev', 'רמת מוצא': 'Ramat Motza', 'מוצא': 'Motza', 'פת': 'Pat', 'מחנה יהודה': 'Mahane Yehuda', 'גבעת זאב': 'Givat Zeev', 'קטמון': 'Katamon', 'רמת אשכול': 'Ramat Eshkol', 'גאולה': 'Geula', 'רוממה': 'Romema' };
const TYPE_EN = { 'דירה': 'apartment', 'פנטהאוז': 'penthouse', 'דופלקס': 'duplex', 'דופלקס גן': 'garden duplex', 'דירת גן': 'garden apartment', 'בית פרטי': 'private house', 'דו־משפחתי': 'semi-detached house', 'פרויקט חדש': 'new development', 'מסחרי': 'commercial property', 'בניין': 'building' };
const hoodEn = h => HOOD_EN[h] || h || '';
const priceEn = n => n ? '₪' + Number(n).toLocaleString('en-US') : 'price on request';
const hasHeb = s => /[א-ת]/.test(s || '');
const signOff = lang => { const a = ag(me); return lang === 'en' ? `${a?.nameEn ? a.nameEn + ' | ' : ''}KINGS Jerusalem Luxury Real Estate` : `${a ? a.name + ' | ' : ''}KINGS Jerusalem`; };
const factsEn = x => `${x.rooms ? x.rooms + '-room ' : ''}${TYPE_EN[x.type] || 'apartment'}${x.hood ? ' in ' + hoodEn(x.hood) : ''}`;
const langBar = l => `<div style="display:flex;gap:6px;align-items:center;margin:0 0 10px"><span class="note" style="margin:0">שפת ההודעה:</span><button class="chip ${l === 'he' ? 'on' : ''}" data-mlang="he">עברית</button><button class="chip ${l === 'en' ? 'on' : ''}" data-mlang="en">English</button></div>`;

/* ---------- send office properties ---------- */
function msgFor(ids, client, lang = 'he') {
  const ps = ids.map(i => props[i]).filter(Boolean);
  if (lang === 'en') {
    const hi = client?.name && !hasHeb(client.name) ? `Hello ${client.name.split(' ')[0]},\n` : 'Hello,\n';
    const body = ps.map((p, i) => `${ps.length > 1 ? (i + 1) + '. ' : ''}${p.site?.title_en || factsEn(p)}\n${[p.site?.title_en ? hoodEn(p.hood) : '', p.site?.title_en && p.rooms && p.rooms + ' rooms', p.sqm && p.sqm + ' sqm', priceEn(p.price)].filter(Boolean).join(' · ')}${p.exclusive ? ' · exclusive to KINGS' : ''}${p.onSite ? '\n' + SITE + p.id + '?lang=en' : ''}`).join('\n\n');
    return `${hi}${ps.length > 1 ? 'I have put together a few properties that may suit you:' : 'I wanted to share a property that may suit you:'}\n\n${body}\n\nI would be happy to arrange a viewing.\n${signOff('en')}`;
  }
  const hi = client?.name ? `שלום ${client.name.split(' ')[0]},\n` : 'שלום,\n';
  const body = ps.map((p, i) => `${ps.length > 1 ? (i + 1) + '. ' : ''}${p.title}\n${[p.hood, p.rooms && p.rooms + ' חדרים', p.sqm && p.sqm + ' מ״ר', money(p.price)].filter(Boolean).join(' · ')}${p.exclusive ? ' · בבלעדיות KINGS' : ''}${p.onSite ? '\n' + SITE + p.id : ''}`).join('\n\n');
  const meA = ag(me);
  return `${hi}${ps.length > 1 ? 'ריכזתי עבורך כמה נכסים שיכולים להתאים:' : 'רציתי לשתף נכס שיכול להתאים לך:'}\n\n${body}\n\nאשמח לתאם ביקור.\n${meA ? meA.name + ' | ' : ''}KINGS Jerusalem`;
}
const cliOptions = sel => Object.values(clients).filter(x => x.agent === me || isAdmin()).map(x => `<option value="${esc(x.id)}" ${sel === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
function sendSheet(ids, clientId) {
  const c = clientId ? clients[clientId] : null;
  sheet(`<div class="sh"><h2>שליחה ללקוח · ${ids.length} נכסים</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  <div class="form"><label>לקוח קיים<select id="cliSel"><option value="">— בחירה —</option>${cliOptions(c?.id)}</select></label>
  <label>או מספר וואטסאפ<input id="cliPhone" type="tel" dir="ltr" placeholder="05X-XXXXXXX" value="${esc(c?.phone || '')}"></label>
  <div class="full">${langBar('he')}<label>ההודעה (אפשר לערוך)<textarea id="msg" dir="rtl" style="min-height:240px">${esc(msgFor(ids, c))}</textarea></label></div></div>
  <p class="note">מה לא נשלח: טלפון בעל הנכס, הערות פנימיות ומחירי סגירה.</p>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn wa" data-a="openWa">${ic('wa')}פתיחה בוואטסאפ</button>${navigator.share ? `<button class="btn" data-a="shareImgs">${ic('cam')}שיתוף עם תמונות</button>` : ''}<button class="btn" data-a="copyMsg">${ic('copy')}העתקה</button></div></div>`);
  const s = $('#sheet'); s.dataset.ids = ids.join(','); s.dataset.kind = 'office'; s.dataset.lang = 'he';
}

/* ---------- add / edit ---------- */
let draft = [];
function editSheet(id, prefill) {
  const p = id ? props[id] : { deal: 'מכירה', type: 'דירה', owner: me, status: 'פעיל', onSite: false, exclusive: false, co: [], ...(prefill || {}) };
  draft = (p.photos || []).map(s => ({ s }));
  const admin = isAdmin();
  sheet(`<div class="sh"><h2>${id ? 'עריכת נכס' : 'נכס חדש'}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  ${id ? '' : `<div class="paste"><p><b>${ic('magic')} מילוי אוטומטי:</b> הדביקו כאן מודעה מוואטסאפ, והמערכת תמלא מחיר, חדרים, מ״ר ושכונה.</p><textarea id="pasteTxt" style="width:100%;min-height:80px;border:1px solid var(--line);border-radius:10px;padding:8px;background:var(--card);color:var(--ink)">${esc(prefill?.desc || '')}</textarea><button class="btn sm" style="margin-top:8px" data-a="autofill">מלא אוטומטית</button></div><br>`}
  <form class="form" id="pform">
   <label class="full">כותרת<input name="title" required value="${esc(p.title || '')}" placeholder="לדוגמה: 4 חדרים עם מרפסת סוכה ברחביה"></label>
   <label>עסקה<select name="deal">${['מכירה', 'השכרה'].map(x => `<option ${p.deal === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
   <label>סוג<select name="type">${TYPES.map(x => `<option ${p.type === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
   <label>שכונה<input name="hood" list="hoodList" value="${esc(p.hood || '')}"><datalist id="hoodList">${HOODS.map(h => `<option value="${h}">`).join('')}</datalist></label>
   <label>כתובת<input name="address" value="${esc(p.address || '')}"></label>
   <label>מחיר (₪)<input name="price" inputmode="numeric" value="${esc(p.price || '')}"></label>
   <label>חדרים<input name="rooms" inputmode="decimal" value="${esc(p.rooms || '')}"></label>
   <label>מ״ר<input name="sqm" inputmode="numeric" value="${esc(p.sqm || '')}"></label>
   <label>קומה<input name="floor" inputmode="numeric" value="${esc(p.floor ?? '')}"></label>
   <label>סוכן אחראי<select name="owner" ${admin ? '' : 'disabled'}>${A.map(a => `<option value="${a.id}" ${p.owner === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
   <label>בלעדיות עד<input name="exclUntil" type="date" value="${esc(p.exclUntil || '')}"></label>
   <label class="chk"><input type="checkbox" name="exclusive" ${p.exclusive ? 'checked' : ''}>הנכס בבלעדיות של המשרד</label>
   <label class="chk"><input type="checkbox" name="onSite" ${p.onSite ? 'checked' : ''}>להציג באתר</label>
   <label class="chk full"><input type="checkbox" name="home" ${p.home !== false ? 'checked' : ''}>גם בעמוד הבית של האתר (רק כשהתמונה הראשונה יפה ואיכותית)</label>
   <fieldset class="full" style="border:1px solid var(--line);border-radius:10px;padding:10px"><legend style="font-size:13px;color:var(--mute)">סוכנים שותפים (יכולים לערוך)</legend><div style="display:flex;flex-wrap:wrap;gap:6px">${A.filter(a => a.id !== p.owner).map(a => `<label class="chip ${p.co?.includes(a.id) ? 'on' : ''}" style="display:inline-flex;align-items:center"><input type="checkbox" name="co" value="${a.id}" ${p.co?.includes(a.id) ? 'checked' : ''} hidden>${esc(a.name)}</label>`).join('')}</div></fieldset>
   <label class="full">תיאור<textarea name="desc">${esc(p.desc || '')}</textarea></label>
   <div class="full"><div class="thumbs" id="thumbs"></div><label class="btn" style="margin-top:8px;width:fit-content">${ic('cam')}הוספת תמונות<input type="file" id="photoIn" accept="image/*" multiple hidden></label><p class="note">התמונה הראשונה היא תמונת השער באתר. לחיצה על ★ הופכת תמונה לתמונת השער. התמונות מוקטנות אוטומטית ונשמרות באחסון של המשרד.</p></div>
   <div class="full" style="display:flex;gap:8px"><button class="btn pri" type="submit">${id ? 'שמירה' : 'הוספת הנכס'}</button><button class="btn" type="button" data-a="close">ביטול</button></div>
  </form></div>`);
  const s = $('#sheet'); s.dataset.eid = id || ''; s.dataset.inbox = prefill?._inbox || ''; renderThumbs();
}
function renderThumbs() { const t = $('#thumbs'); if (t) t.innerHTML = draft.map((d, i) => `<div><img src="${esc(d.blobUrl || purl(d.s))}" alt=""><button type="button" data-rmph="${i}" aria-label="הסרה">×</button>${i ? `<button type="button" data-cover="${i}" aria-label="תמונת שער" title="לתמונת שער" style="inset-inline-end:auto;inset-inline-start:2px">★</button>` : '<span style="position:absolute;bottom:2px;inset-inline-start:2px;background:#b8933a;color:#fff;font-size:10px;padding:0 5px;border-radius:6px">שער</span>'}</div>`).join(''); }
function shrink(file, max = 1400, q = .72) {
  return new Promise(res => { const u = URL.createObjectURL(file); const im = new Image(); im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); c.toBlob(b => res(b), 'image/jpeg', q); URL.revokeObjectURL(u); }; im.onerror = () => res(null); im.src = u; });
}
function parseListing(t) {
  const o = {}; const num = s => Number(String(s).replace(/[,.](?=\d{3})/g, ''));
  let m = t.match(/(\d[\d,.]*)\s*(מיליון|מליון)/); if (m) o.price = Math.round(parseFloat(m[1].replace(',', '.')) * 1e6);
  else { m = t.match(/(?:₪|ש"ח|ש״ח|מחיר)[^\d]{0,12}(\d{1,3}(?:[,.]\d{3})+|\d{6,9})|(\d{1,3}(?:[,.]\d{3})+|\d{6,9})\s*(?:₪|ש"ח|ש״ח|שח)/); if (m) o.price = num(m[1] || m[2]); }
  m = t.match(/(\d{2,4})\s*(?:מ"ר|מ״ר|מטר|מר\b)/); if (m) o.sqm = +m[1];
  m = t.match(/(\d(?:[.,]5)?)\s*(?:חדרים|חד'|חד׳)/); if (m) o.rooms = m[1].replace(',', '.');
  m = t.match(/קומה\s*(\d{1,2})/); if (m) o.floor = +m[1];
  const hits = HOODS.map(h => [t.indexOf(h), h]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0]); if (hits.length) o.hood = hits[0][1];
  m = t.match(/(?:רחוב|ברחוב|רח'|רח׳)\s+([א-ת"'׳״ ]{2,20}?)\s+(\d{1,3})\b/); if (m) o.address = m[1].trim() + ' ' + m[2];
  if (/בלעדיות|בבלעדיות/.test(t)) o.exclusive = true; if (/להשכרה|שכירות/.test(t)) o.deal = 'השכרה';
  for (const x of TYPES) if (t.includes(x)) { o.type = x; break; }
  const first = t.split('\n').map(s => s.replace(/[*_👑✓✔️📍📞🏡✅]/g, '').trim()).find(s => s.length > 8); if (first) { let x = first.split(/[,.|–-]\s/)[0]; if (x.length > 60) x = x.slice(0, 60).replace(/\s\S*$/, ''); o.title = x; }
  return o;
}

/* ---------- clients & matching ---------- */
const near = (a, b) => !!a && !!b && (a === b || a.includes(b) || b.includes(a));
function score(c, p) {
  if (c.deal && p.deal && p.deal !== c.deal) return -1; let s = 0;
  if (c.hoods?.length) { if (c.hoods.some(h => near(h, p.hood))) s += 40; else return -1; } else s += 20;
  if (c.budget && p.price) { const r = p.price / c.budget; if (r > 1.08) return -1; s += r >= .75 ? 30 : 15; } else s += 10;
  if (c.rooms && p.rooms) { const d = +p.rooms - +c.rooms; if (d < -.5) return -1; s += d <= 1 ? 20 : 10; } else s += 8;
  if (c.type && p.type && c.type === p.type) s += 10; else if (!c.type) s += 5; return Math.min(100, s);
}
const ranked = (c, list) => list.map(p => [score(c, p), p]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]);
const officeOpen = () => all().filter(p => p.status !== 'נמכר' && p.status !== 'מוקפא');
const matches = c => ranked(c, officeOpen()).map(x => x[1]);
function mini(p, s, own) {
  return `<div class="mrow" ${own ? `data-open="${esc(p.id)}"` : ''}>${own ? '' : `<input type="checkbox" class="mchk" data-mpick="${esc(p.id)}" ${msel.has(p.id) ? 'checked' : ''} aria-label="בחירה">`}<div class="grow"><b>${money(p.price)}</b>${!own && isNew(p.first, 7) ? ' <span class="b b-new">חדש</span>' : ''} <span class="ttl">${esc(p.title)}</span><div class="meta">${[p.hood, p.rooms && p.rooms + ' חד׳', p.sqm && p.sqm + ' מ״ר', own ? (ag(p.owner)?.name || '') : p.src].filter(Boolean).map(esc).join(' · ')}${p.exclusive ? ' · <span class="b b-ex">בלעדיות</span>' : ''}</div></div>${s !== '' ? `<span class="sc">${s}%</span>` : ''}${own ? '' : `<a class="btn sm" href="${esc(p.url)}" target="_blank" rel="noopener">למודעה</a>`}</div>`;
}
function clientDetail(id) {
  const c = clients[id]; if (!c) return; const office = ranked(c, officeOpen()); const mk = ranked(c, MKT).sort((a, b) => (isNew(b[1].first, 7) ? 1 : 0) - (isNew(a[1].first, 7) ? 1 : 0) || b[0] - a[0]);
  sheet(`<div class="sh"><h2>${esc(c.name)}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  <div class="meta">${[c.deal, c.budget && 'עד ' + money(c.budget), c.rooms && c.rooms + '+ חד׳', c.type, (c.hoods || []).join(', '), 'סוכן: ' + (ag(c.agent)?.name || '')].filter(Boolean).map(esc).join(' · ')}</div>
  ${c.notes ? `<p class="desc" style="margin-top:8px">${esc(c.notes)}</p>` : ''}
  <div style="display:flex;gap:8px;margin:12px 0;flex-wrap:wrap"><button class="btn sm" data-editcli="${esc(c.id)}">${ic('edit')}עריכה</button>${c.phone ? `<a class="btn sm wa" href="${wa(c.phone)}" target="_blank" rel="noopener">${ic('wa')}וואטסאפ ללקוח</a>` : ''}</div>
  <div class="box"><h3>מנכסי המשרד · ${office.length} מתאימים</h3>${office.slice(0, 12).map(([s, p]) => mini(p, s, true)).join('') || '<p class="note">אין כרגע נכס של המשרד שמתאים.</p>'}
   ${office.length ? `<button class="btn wa sm" style="margin-top:10px" data-sendmatch="${esc(c.id)}">${ic('wa')}שליחת ${Math.min(office.length, 8)} המתאימים ביותר ללקוח</button>` : ''}</div>
  <div class="box"><h3>מהשוק – משרדים אחרים · ${mk.length} מתאימים</h3><p class="note" style="margin-top:0">לעבודה בשיתוף פעולה מול המשרד המפרסם. סמנו כמה ושלחו בהודעה אחת.</p>${mk.slice(0, 20).map(([s, p]) => mini(p, s, false)).join('') || '<p class="note">אין התאמה בשוק.</p>'}
   ${mk.length ? `<button class="btn wa sm" style="margin-top:10px" data-a="msendSel" data-cid="${esc(c.id)}">${ic('wa')}שליחת המסומנים מהשוק</button>` : ''}</div>
  <p class="note">הציון: שכונה 40, תקציב 30, חדרים 20, סוג נכס 10.</p></div>`);
  $('#sheet').dataset.cli = id;
}
function viewClients() {
  const mine = Object.values(clients).filter(c => c.agent === me || isAdmin());
  const cs = mine.filter(c => !CF.q || [c.name, c.phone, c.notes, (c.hoods || []).join(' ')].join(' ').includes(CF.q)).sort((a, b) => (b.created || '').localeCompare(a.created || ''));
  const phones = new Set(mine.map(c => String(c.phone || '').replace(/\D/g, '').slice(-9)));
  const fresh = MKT.filter(m => isNew(m.first, 7));
  const sign = SIGN.filter(s => !phones.has(String(s.client_phone || '').replace(/\D/g, '').slice(-9)));
  return `<div class="tools"><label class="search">${ic('search')}<input id="cq" type="search" placeholder="חיפוש לקוח: שם, טלפון, שכונה…" value="${esc(CF.q)}"></label><button class="btn pri" data-a="addClient">${ic('plus')}לקוח חדש</button></div>${isAdmin() ? '<p class="count">כמנהל/ת את/ה רואה את הלקוחות של כל הסוכנים.</p>' : ''}
  ${cs.length ? `<div class="list">${cs.map(c => { const m = matches(c); return `<div class="lc" data-cli="${esc(c.id)}"><span class="av" style="background:${avColor(c.id)};width:42px;height:42px">${esc(initials(c.name))}</span><div class="grow">
   <b>${esc(c.name)}</b> <span class="meta">· ${esc(ag(c.agent)?.name || '')}</span>
   <div class="meta">${[c.deal, c.budget && 'עד ' + money(c.budget), c.rooms && c.rooms + '+ חד׳', (c.hoods || []).join(', ')].filter(Boolean).map(esc).join(' · ')}</div>
   ${c.notes ? `<div class="txt">${esc(c.notes)}</div>` : ''}
   <div class="acts"><span class="matchn">${m.length} מהמשרד · ${ranked(c, MKT).length} מהשוק${(() => { const n = ranked(c, fresh).length; return n ? ` · <b class="b b-new">${n} חדשים השבוע</b>` : ''; })()}</span>${m.length ? `<button class="btn sm wa" data-sendmatch="${esc(c.id)}">${ic('wa')}שליחת ההתאמות</button>` : ''}<button class="btn sm" data-editcli="${esc(c.id)}">${ic('edit')}עריכה</button></div></div></div>`; }).join('')}</div>`
    : '<div class="empty">עוד אין לקוחות. הוסיפו לקוח עם תקציב, שכונות וחדרים, והמערכת תציג נכסים מתאימים מהמשרד ומהשוק.</div>'}
  ${sign.length ? `<div class="box" style="margin-top:18px"><h3>✍️ מתעניינים מאפליקציית ההחתמות · ${sign.length}</h3><p class="note" style="margin-top:0">לקוחות שחתמו אצלך על הזמנת שירותי תיווך ועוד לא נמצאים ברשימה. לחיצה מוסיפה אותם כלקוח.</p>
   ${sign.slice(0, 60).map((s, i) => `<div class="mrow"><div class="grow"><b>${esc(s.client_name)}</b> <span class="meta">${esc(dmy(s.created_at))}${isAdmin() ? ' · ' + esc(s.agent) : ''}</span><div class="meta">${[s.addr, s.prop_price && money(s.prop_price)].filter(Boolean).map(esc).join(' · ')}</div></div><button class="btn sm" data-signadd="${i}">${ic('plus')}הוספה</button></div>`).join('')}</div>` : ''}`;
}
function clientSheet(id, pre) {
  const c = id ? clients[id] : { agent: me, deal: 'מכירה', hoods: [], ...(pre || {}) };
  sheet(`<div class="sh"><h2>${id ? 'עריכת לקוח' : 'לקוח חדש'}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  <form class="form" id="cform"><label>שם<input name="name" required value="${esc(c.name || '')}"></label><label>טלפון<input name="phone" type="tel" dir="ltr" value="${esc(c.phone || '')}"></label>
  <label>מחפש<select name="deal">${['מכירה', 'השכרה'].map(x => `<option ${c.deal === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
  <label>תקציב עד (₪)<input name="budget" inputmode="numeric" value="${esc(c.budget || '')}"></label><label>חדרים לפחות<input name="rooms" inputmode="decimal" value="${esc(c.rooms || '')}"></label>
  <label>סוג נכס<select name="type"><option value="">הכל</option>${TYPES.map(x => `<option ${c.type === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
  <label>סוכן מטפל<select name="agent" ${isAdmin() ? '' : 'disabled'}>${A.map(a => `<option value="${a.id}" ${c.agent === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
  <fieldset class="full" style="border:1px solid var(--line);border-radius:10px;padding:10px"><legend style="font-size:13px;color:var(--mute)">שכונות</legend><div style="display:flex;flex-wrap:wrap;gap:6px">${HOODS.map(h => `<label class="chip ${c.hoods?.includes(h) ? 'on' : ''}" style="display:inline-flex;align-items:center"><input type="checkbox" name="hoods" value="${h}" ${c.hoods?.includes(h) ? 'checked' : ''} hidden>${h}</label>`).join('')}</div></fieldset>
  <label class="full">הערות<textarea name="notes">${esc(c.notes || '')}</textarea></label>
  <div class="full"><button class="btn pri" type="submit">שמירה</button></div></form></div>`);
  const s = $('#sheet'); s.dataset.cid = id || ''; s.dataset.csrc = pre?.source || '';
}

/* ---------- market ---------- */
const DAY = 864e5;
const inRange = (v, lo, hi) => (lo === '' || (v != null && +v >= +lo)) && (hi === '' || (v != null && +v <= +hi));
const ageDays = m => (Date.now() - new Date(m.first).getTime()) / DAY;
function mFiltered() {
  return MKT.filter(m => (!MF.hoods.length || MF.hoods.includes(m.hood)) && (!MF.srcs.length || MF.srcs.includes(m.src)) && (!MF.types.length || MF.types.includes(m.type))
    && inRange(m.rooms, MF.rMin, MF.rMax) && inRange(m.price, MF.pMin, MF.pMax) && inRange(m.sqm, MF.sMin, MF.sMax)
    && (MF.ppmMax === '' || (m.price && m.sqm && m.price / m.sqm <= +MF.ppmMax))
    && (MF.age === '' || (String(m.first) > MKT_START && ageDays(m) < +MF.age)) && (!MF.drop || (m.prev_price && m.price < m.prev_price))
    && (!MF.q || [m.title, m.hood, m.addr, m.src].join(' ').includes(MF.q)))
    .sort({ new: (a, b) => String(b.first).localeCompare(String(a.first)), low: (a, b) => (a.price || 9e12) - (b.price || 9e12), high: (a, b) => (b.price || 0) - (a.price || 0), sqm: (a, b) => (b.sqm || 0) - (a.sqm || 0), ppm: (a, b) => (a.price && a.sqm ? a.price / a.sqm : 9e12) - (b.price && b.sqm ? b.price / b.sqm : 9e12) }[MF.sort]);
}
const countBy = k => { const o = {}; for (const m of MKT) if (m[k]) o[m[k]] = (o[m[k]] || 0) + 1; return Object.entries(o).sort((a, b) => b[1] - a[1]); };
const nf = n => Number(n).toLocaleString('he-IL');
function mfSummary() {
  const r = (lo, hi, u) => lo !== '' && hi !== '' ? (+lo === +hi ? `${nf(lo)}${u}` : `${nf(lo)}–${nf(hi)}${u}`) : lo !== '' ? `מ-${nf(lo)}${u}` : `עד ${nf(hi)}${u}`;
  return [MF.hoods.join(', '), MF.types.join(', '), MF.srcs.join(', '), (MF.rMin !== '' || MF.rMax !== '') && r(MF.rMin, MF.rMax, ' חד׳'), (MF.pMin !== '' || MF.pMax !== '') && r(MF.pMin, MF.pMax, ' ₪'), (MF.sMin !== '' || MF.sMax !== '') && r(MF.sMin, MF.sMax, ' מ״ר'), MF.ppmMax !== '' && `עד ₪${nf(MF.ppmMax)} למ״ר`, MF.age && `עלו ב-${MF.age} הימים האחרונים`, MF.drop && 'ירד מחיר'].filter(Boolean).map(esc).join(' · ');
}
function filterSheet() {
  const chips = (name, list, sel) => `<div style="display:flex;flex-wrap:wrap;gap:6px">${list.map(([v, n]) => `<label class="chip ${sel.includes(v) ? 'on' : ''}" style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="${name}" value="${esc(v)}" ${sel.includes(v) ? 'checked' : ''} hidden>${esc(v)} <small style="opacity:.6">${n}</small></label>`).join('')}</div>`;
  const pair = (label, a, b, ph1, ph2, mode = 'numeric') => `<fieldset class="full" style="border:0;padding:0;margin:0"><legend style="font-size:13px;color:var(--mute);margin-bottom:4px">${label}</legend><div style="display:flex;gap:8px;align-items:center"><input name="${a}" inputmode="${mode}" placeholder="${ph1}" value="${esc(MF[a])}" style="flex:1"><span>–</span><input name="${b}" inputmode="${mode}" placeholder="${ph2}" value="${esc(MF[b])}" style="flex:1"></div></fieldset>`;
  const drops = MKT.filter(m => m.prev_price && m.price < m.prev_price).length;
  sheet(`<div class="sh"><h2>סינון מודעות השוק</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  <form id="mfform" class="form">
   ${pair('חדרים', 'rMin', 'rMax', 'מ-', 'עד', 'decimal')}
   ${pair('מחיר (₪)', 'pMin', 'pMax', 'מ-', 'עד')}
   ${pair('שטח (מ״ר)', 'sMin', 'sMax', 'מ-', 'עד')}
   <label>מחיר למ״ר עד (₪)<input name="ppmMax" inputmode="numeric" value="${esc(MF.ppmMax)}" placeholder="לדוגמה 45,000"></label>
   <label>עלו לאחרונה<select name="age"><option value="">הכל</option><option value="3" ${MF.age === '3' ? 'selected' : ''}>3 ימים</option><option value="7" ${MF.age === '7' ? 'selected' : ''}>שבוע</option><option value="30" ${MF.age === '30' ? 'selected' : ''}>חודש</option></select></label>
   <label class="chk full"><input type="checkbox" name="drop" ${MF.drop ? 'checked' : ''}>רק מודעות שהמחיר שלהן ירד${drops ? ` (${drops})` : ' – יופיעו מהסריקה הבאה'}</label>
   <fieldset class="full" style="border:0;padding:0"><legend style="font-size:13px;color:var(--mute);margin-bottom:6px">שכונות</legend>${chips('hoods', countBy('hood'), MF.hoods)}</fieldset>
   <fieldset class="full" style="border:0;padding:0"><legend style="font-size:13px;color:var(--mute);margin-bottom:6px">סוג נכס</legend>${chips('types', countBy('type'), MF.types)}</fieldset>
   <fieldset class="full" style="border:0;padding:0"><legend style="font-size:13px;color:var(--mute);margin-bottom:6px">משרד מפרסם</legend>${chips('srcs', countBy('src'), MF.srcs)}</fieldset>
   <div class="full" style="display:flex;gap:8px;position:sticky;bottom:0;background:var(--card);padding:10px 0"><button class="btn pri" type="submit">הצגת תוצאות</button><button class="btn" type="button" data-a="mclear">ניקוי</button></div>
  </form></div>`);
}
function viewMarket() {
  const srcs = [...new Set(MKT.map(m => m.src))].sort();
  const r = mFiltered();
  return `<div class="banner"><b>נכסים בשוק – ${MKT.length} מודעות מ-${srcs.length} משרדים</b>פיילוט: ${srcs.map(esc).join(', ')}. כל מודעה נשמרת עם התאריך שבו נראתה לראשונה, כך שאפשר לחפש גם בנכסים שמפורסמים כבר חודשים. סמנו כמה מודעות ושלחו ללקוח בהודעה אחת.</div>
  <div class="tools"><label class="search">${ic('search')}<input id="mq" type="search" placeholder="רחוב, שכונה, מילה…" value="${esc(MF.q)}"></label>
   <button class="btn ${mfCount() ? 'pri' : ''}" data-a="mfilter">${ic('search')}סינון${mfCount() ? ` (${mfCount()})` : ''}</button>
   <select class="sel" id="msort" aria-label="מיון"><option value="new">חדשים קודם</option><option value="low" ${MF.sort === 'low' ? 'selected' : ''}>מחיר ↑</option><option value="high" ${MF.sort === 'high' ? 'selected' : ''}>מחיר ↓</option><option value="ppm" ${MF.sort === 'ppm' ? 'selected' : ''}>₪ למ״ר ↑</option><option value="sqm" ${MF.sort === 'sqm' ? 'selected' : ''}>מ״ר ↓</option></select>
   ${mfCount() ? '<button class="chip" data-a="mclear">ניקוי סינון ×</button>' : ''}</div>
  ${mfCount() ? `<p class="count" style="margin-top:-6px">${mfSummary()}</p>` : ''}
  <p class="count">${r.length} מודעות${msel.size ? ` · ${msel.size} מסומנות` : ''}</p><div class="list">${r.slice(0, MF.shown).map(m => `<div class="lc ${msel.has(m.id) ? 'picked' : ''}"><input type="checkbox" class="mchk" data-mpick="${esc(m.id)}" ${msel.has(m.id) ? 'checked' : ''} aria-label="בחירה"><div class="ph">${m.thumb ? `<img src="${esc(m.thumb)}" alt="" loading="lazy">` : 'אין תמונה'}</div><div class="grow"><b>${money(m.price)}</b>${isNew(m.first) ? ' <span class="b b-new">חדש</span>' : ''}${m.prev_price && m.price < m.prev_price ? ` <span class="b b-drop">ירד מ-${money(m.prev_price)}</span>` : ''} <span class="meta">${esc(ppm(m.price, m.sqm))}</span><div class="ttl" style="margin-top:2px">${esc(m.title)}</div><div class="meta">${[m.hood, m.type, m.rooms && m.rooms + ' חד׳', m.sqm && m.sqm + ' מ״ר'].filter(Boolean).map(esc).join(' · ')}</div><div class="meta">${esc(m.src)} · נראה לראשונה ${esc(dmy(m.first))}</div></div><a class="btn sm" href="${esc(m.url)}" target="_blank" rel="noopener">למודעה</a></div>`).join('') || '<div class="empty">אין מודעות בסינון הזה.</div>'}</div>
  ${r.length > MF.shown ? `<div style="text-align:center;margin-top:14px"><button class="btn" data-a="more">הצגת עוד ${Math.min(60, r.length - MF.shown)}</button></div>` : ''}`;
}
function marketMsg(ms, c, lang = 'he') {
  if (lang === 'en') {
    const hi = c?.name && !hasHeb(c.name) ? `Hello ${c.name.split(' ')[0]},\n` : 'Hello,\n';
    const body = ms.map((m, i) => `${ms.length > 1 ? (i + 1) + '. ' : ''}${factsEn(m)}\n${[m.sqm && m.sqm + ' sqm', priceEn(m.price)].filter(Boolean).join(' · ')}`).join('\n\n');
    return `${hi}${ms.length > 1 ? `I have put together ${ms.length} properties that may suit you:` : 'I have a property that may suit you:'}\n\n${body}\n\nI would be happy to arrange a viewing.\n${signOff('en')}`;
  }
  const hi = c?.name ? `שלום ${c.name.split(' ')[0]},\n` : 'שלום,\n';
  const body = ms.map((m, i) => `${ms.length > 1 ? (i + 1) + '. ' : ''}${[m.type || 'דירה', m.rooms && m.rooms + ' חדרים', m.hood && 'ב' + m.hood].filter(Boolean).join(' ')}\n${[m.sqm && m.sqm + ' מ״ר', money(m.price)].filter(Boolean).join(' · ')}`).join('\n\n');
  const meA = ag(me);
  return `${hi}${ms.length > 1 ? `ריכזתי עבורך ${ms.length} נכסים שיכולים להתאים:` : 'יש לי נכס שיכול להתאים לך:'}\n\n${body}\n\nאשמח לתאם ביקור.\n${meA ? meA.name + ' | ' : ''}KINGS Jerusalem`;
}
function marketSendSheet(ids, cid) {
  const ms = ids.map(id => MKT.find(x => x.id === id)).filter(Boolean); if (!ms.length) return toast('לא סומנו מודעות');
  const c = cid ? clients[cid] : null; const srcs = [...new Set(ms.map(m => m.src))];
  sheet(`<div class="sh"><h2>שליחה ללקוח · ${ms.length} נכסים ממשרדים אחרים</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  <div class="banner" style="margin-bottom:12px"><b>לפני ששולחים</b>הנכסים משווקים על ידי ${srcs.map(esc).join(', ')}. כדאי לתאם שיתוף פעולה לפני שהלקוח מקבל פרטים. ההודעה בנויה מהעובדות בלבד (שכונה, חדרים, מ״ר, מחיר), בלי טקסט המודעה ובלי שם המשרד.</div>
  <div class="list" style="margin-bottom:12px">${ms.map(m => `<div class="mrow"><div class="grow"><b>${money(m.price)}</b> <span class="ttl">${esc(m.title)}</span><div class="meta">${esc(m.src)}</div></div><button class="btn sm" data-munpick="${esc(m.id)}" aria-label="הסרה">×</button></div>`).join('')}</div>
  <div class="form"><label>לקוח קיים<select id="cliSel"><option value="">— בחירה —</option>${cliOptions(c?.id)}</select></label>
  <label>או מספר וואטסאפ<input id="cliPhone" type="tel" dir="ltr" placeholder="05X-XXXXXXX" value="${esc(c?.phone || '')}"></label>
  <div class="full">${langBar('he')}<label>ההודעה (אפשר לערוך)<textarea id="msg" dir="rtl" style="min-height:220px">${esc(marketMsg(ms, c))}</textarea></label></div></div>
  <p class="note">"שיתוף עם תמונות" (בטלפון) שולח את ההודעה יחד עם התמונות המוקטנות. "פתיחה בוואטסאפ" שולח טקסט בלבד.</p>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${navigator.share ? `<button class="btn wa" data-a="shareImgs">${ic('cam')}שיתוף עם תמונות</button>` : ''}<button class="btn ${navigator.share ? '' : 'wa'}" data-a="openWa">${ic('wa')}פתיחה בוואטסאפ</button><button class="btn" data-a="copyMsg">${ic('copy')}העתקה</button></div></div>`);
  const s = $('#sheet'); s.dataset.ids = ms.map(m => m.id).join(','); s.dataset.kind = 'market'; s.dataset.lang = 'he';
}
async function shareWithImages() {
  const s = $('#sheet'); const ids = s.dataset.ids.split(','); const text = $('#msg').value;
  const urls = s.dataset.kind === 'market' ? ids.map(id => MKT.find(m => m.id === id)?.thumb).filter(Boolean) : ids.map(id => purl(props[id]?.photos?.[0])).filter(Boolean);
  toast('מכין תמונות…');
  const files = [];
  for (const [i, u] of urls.slice(0, 10).entries()) { try { const b = await fetch(u).then(r => r.ok ? r.blob() : null); if (b) files.push(new File([b], `nekes-${i + 1}.jpg`, { type: b.type || 'image/jpeg' })); } catch (_) { } }
  try {
    if (files.length && navigator.canShare?.({ files })) await navigator.share({ files, text });
    else await navigator.share({ text });
  } catch (e) { if (e.name !== 'AbortError') toast('השיתוף נכשל – נסו "פתיחה בוואטסאפ"'); }
}

/* ---------- recruitment ---------- */
const normSt = s => String(s || '').replace(/["'״׳]/g, '').replace(/^(?:ב?רחוב|רח)\s+/, '').replace(/\s+/g, ' ').trim();
function addrKey(t) { const m = normSt(t).match(/^([א-ת ]{2,24}?)\s+(\d{1,3})(?!\d)/) || String(t || '').replace(/["'״׳]/g, '').match(/(?:ברחוב|רחוב|רח)\s+([א-ת ]{2,20}?)\s+(\d{1,3})(?!\d)/); return m ? m[1].trim() + ' ' + m[2] : null; }
function findDup() {
  const g = {};
  const add = (k, src, label, p) => { if (k) (g[k] = g[k] || []).push({ src, label, p }); };
  for (const m of MKT) add(addrKey(m.addr) || addrKey(m.title), m.src, m.title, m);
  for (const x of INBOX) add(addrKey(x.address) || addrKey(x.body), 'וואטסאפ – ' + (x.poster || ''), (x.body || '').split('\n')[0].slice(0, 60), x);
  for (const p of all()) add(addrKey(p.address) || addrKey(p.title), 'KINGS – ' + (ag(p.owner)?.name || ''), p.title, p);
  return Object.entries(g).filter(([, v]) => new Set(v.map(x => x.src.split(' – ')[0])).size > 1).sort((a, b) => b[1].length - a[1].length);
}
function findSimilar() {
  const out = []; const seen = new Set();
  const byHood = {}; for (const m of MKT) if (m.hood && m.rooms && m.sqm && m.price) (byHood[m.hood] = byHood[m.hood] || []).push(m);
  for (const list of Object.values(byHood)) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j]; if (a.src === b.src) continue;
    if (+a.rooms === +b.rooms && Math.abs(a.sqm - b.sqm) <= 3 && Math.abs(a.price - b.price) / Math.max(a.price, b.price) <= .05) { const k = [a.id, b.id].sort().join('|'); if (!seen.has(k)) { seen.add(k); out.push([a, b]); } }
  }
  return out;
}
function viewRecruit() {
  const dup = findDup(); const sim = findSimilar();
  return `<div class="banner"><b>גיוס נכסים</b>בעלי נכסים שכדאי לפנות אליהם: נכס שמשווק אצל כמה מתווכים במקביל (כלומר אין בלעדיות למשרד אחד), ומוכרים פרטיים שפרסמו לאחרונה.</div>
  <div class="box"><h3>1. אותה כתובת אצל כמה מתווכים · ${dup.length}</h3><p class="note" style="margin-top:0">השוואה לפי רחוב ומספר בית בין ${new Set(MKT.map(m => m.src)).size} אתרי המשרדים, קבוצת הוואטסאפ ונכסי KINGS. רוב האתרים לא מפרסמים מספר בית, ולכן הרשימה חלקית – ראו גם סעיף 2.</p>
   ${dup.map(([k, v]) => `<div class="mrow"><div class="grow"><b>${esc(k)}</b><div class="meta">${v.map(x => x.p.url ? `<a href="${esc(x.p.url)}" target="_blank" rel="noopener">${esc(x.src)}</a>` : esc(x.src)).join(' · ')}</div></div></div>`).join('') || '<p class="note">אין כרגע התאמה ודאית.</p>'}</div>
  <div class="box"><h3>2. כנראה אותו נכס – אותה שכונה, אותם חדרים, מ״ר ומחיר כמעט זהים · ${sim.length}</h3><p class="note" style="margin-top:0">שתי מודעות ממשרדים שונים עם אותו מספר חדרים, הפרש של עד 3 מ״ר ועד 5% במחיר. כדאי לפתוח את שתיהן ולהשוות תמונות.</p>
   ${sim.slice(0, 40).map(([a, b]) => `<div class="mrow"><div class="grow"><b>${esc(a.hood)} · ${esc(a.rooms)} חד׳ · ${esc(a.sqm)} מ״ר</b><div class="meta"><a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.src)} – ${money(a.price)}</a> · <a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.src)} – ${money(b.price)}</a></div></div></div>`).join('') || '<p class="note">אין כרגע.</p>'}</div>
  <div class="box"><h3>3. מוכרים פרטיים שפרסמו לאחרונה</h3><p class="note" style="margin:0">מקורות פתוחים שנבדקו: komo.co.il ו-homeless.co.il – קובץ ה-robots שלהם מתיר כניסה, ותנאי השימוש עוד בבדיקה. ביד2 אסור איסוף אוטומטי. אחרי אישור יופיעו כאן מודעות "ללא תיווך" מ-7 הימים האחרונים.</p></div>`;
}

/* ---------- inbox ---------- */
function viewInbox() {
  return `<div class="banner"><b>נכסים נכנסים – זוהו מקבוצת הוואטסאפ</b>המערכת מזהה מודעות נכסים ומחלצת מחיר, שכונה, חדרים ומ״ר. סוכן מחליט בלחיצה אם לייבא ל-CRM.</div>
  ${INBOX.length ? `<div class="list">${INBOX.map(x => `<div class="lc"><div class="grow">
   <div class="top"><b>${x.price ? money(x.price) : 'ללא מחיר'}</b> <span class="cls ${x.cls === 'משרד' ? 'o' : ''}">${esc({ 'משרד': 'נכס משרד', 'חיצוני': 'משרד אחר' }[x.cls] || 'לא ברור')}</span>${x.exclusive ? ' <span class="b b-ex">בלעדיות</span>' : ''}</div>
   <div class="meta">${[x.hood, x.rooms && x.rooms + ' חד׳', x.sqm && x.sqm + ' מ״ר', x.address].filter(Boolean).map(esc).join(' · ')}</div>
   <div class="meta">פורסם ע״י ${esc(x.poster)} · ${esc(dmy(x.received_at))}${x.posts > 1 ? ` · ${x.posts} פרסומים` : ''}</div>
   <div class="txt">${esc(x.body)}</div>
   <div class="acts"><button class="btn sm pri" data-import="${esc(x.id)}">${ic('plus')}ייבוא ל-CRM</button><button class="btn sm" data-ignore="${esc(x.id)}">התעלמות</button></div></div></div>`).join('')}</div>` : '<div class="empty">אין נכסים חדשים לבדיקה.</div>'}`;
}
async function decideInbox(id, decision, propId) {
  const { error } = await sb.from('crm_inbox').update({ decision, decided_by: me, decided_at: new Date().toISOString(), property_id: propId || null }).eq('id', id);
  if (error) throw error; INBOX = INBOX.filter(x => x.id !== id);
}

/* ---------- team (admins) ---------- */
function viewTeam() {
  return `<div class="banner"><b>צוות – כניסה לסוכנים</b>לכל סוכן יוצרים קישור הזמנה חד־פעמי ושולחים לו בוואטסאפ. הוא לוחץ, קובע סיסמה, ומאז נכנס עם השם והסיסמה. הקישור בתוקף לזמן קצר (בערך שעה), אז שולחים אותו כשהסוכן זמין. שכח סיסמה – שולחים קישור חדש.</div>
  <div class="list">${A.map(a => `<div class="lc"><span class="av" style="background:${avColor(a.id)};width:42px;height:42px">${esc(initials(a.name))}</span><div class="grow"><b>${esc(a.name)}</b> ${a.admin ? '<span class="b b-ex">מנהל</span>' : ''}<div class="meta">${[a.phone, a.activated ? 'חשבון פעיל' : 'עוד לא הופעל'].filter(Boolean).map(esc).join(' · ')}</div></div>
   ${a.id !== me ? `<button class="btn sm wa" data-invite="${esc(a.id)}">${ic('wa')}${a.activated ? 'קישור חדש' : 'קישור הזמנה'}</button>` : '<span class="meta">זה את/ה</span>'}</div>`).join('')}</div>`;
}
async function invite(key) {
  const a = ag(key); toast('יוצר קישור…');
  const { data, error } = await sb.functions.invoke('crm-admin', { body: { action: 'invite', key } });
  if (error || !data?.token_hash) return fail(error || data, 'יצירת הקישור נכשלה');
  const link = `${location.origin}${location.pathname}#invite=${encodeURIComponent(data.token_hash)}`;
  const text = `שלום ${a.name.split(' ')[0]}, זה הקישור שלך לכניסה ל-CRM של KINGS. לחץ עליו וקבע סיסמה (הקישור חד־פעמי ובתוקף כשעה):\n${link}`;
  sheet(`<div class="sh"><h2>קישור הזמנה – ${esc(a.name)}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <div class="form"><label class="full">ההודעה<textarea id="msg" style="min-height:150px">${esc(text)}</textarea></label></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${a.phone ? `<a class="btn wa" href="${wa(a.phone, text)}" target="_blank" rel="noopener">${ic('wa')}שליחה ל${esc(a.name.split(' ')[0])}</a>` : '<p class="note">אין מספר טלפון לסוכן – העתיקו ושלחו ידנית.</p>'}<button class="btn" data-a="copyMsg">${ic('copy')}העתקה</button></div></div>`);
}

/* ---------- auth screens ---------- */
let NAMES = [];
async function loginSheet(msg) {
  if (!NAMES.length) { const { data, error } = await sb.rpc('crm_login_names'); if (error) { $('#app').innerHTML = '<div class="empty">אין חיבור לשרת. נסו לרענן.</div>'; return; } NAMES = data; }
  const last = localStorage.getItem('kcrm-last') || '';
  sheet(`<div class="sh"><h2>כניסה ל-KINGS CRM</h2></div><div class="sb">${msg ? `<div class="banner">${esc(msg)}</div>` : ''}
   <form id="lform" class="form"><label class="full">מי את/ה?<select name="key" required><option value="">— בחירת שם —</option>${NAMES.map(n => `<option value="${esc(n.key)}" ${n.key === last ? 'selected' : ''}>${esc(n.full_name)}${n.activated ? '' : ' (עוד לא הופעל)'}</option>`).join('')}</select></label>
   <label class="full">סיסמה<input name="pw" type="password" required autocomplete="current-password" dir="ltr"></label>
   <div class="full"><button class="btn pri" type="submit">כניסה</button></div></form>
   <p class="note">פעם ראשונה? המנהל שולח לך בוואטסאפ קישור הזמנה. לוחצים עליו וקובעים סיסמה. המכשיר נשאר מחובר עד שמתנתקים.</p>
   ${NAMES.some(n => n.role === 'admin' && !n.activated) ? '<p class="note"><a href="#" data-a="boot">הפעלה ראשונה של חשבון מנהל</a></p>' : ''}</div>`);
}
function bootSheet() {
  sheet(`<div class="sh"><h2>הפעלה ראשונה – מנהל</h2></div><div class="sb"><p class="note" style="margin-top:0">קוד ההפעלה הוא הקוד שהוזן בלוח הבקרה של Supabase (CRM_BOOTSTRAP_CODE). משתמשים בו פעם אחת לכל מנהל.</p>
   <form id="bform" class="form"><label class="full">מנהל<select name="key">${NAMES.filter(n => n.role === 'admin' && !n.activated).map(n => `<option value="${esc(n.key)}">${esc(n.full_name)}</option>`).join('')}</select></label>
   <label class="full">קוד הפעלה<input name="code" type="password" required dir="ltr" autocomplete="off"></label>
   <label>סיסמה חדשה (8 תווים לפחות)<input name="pw" type="password" minlength="8" required dir="ltr" autocomplete="new-password"></label><label>שוב<input name="pw2" type="password" minlength="8" required dir="ltr" autocomplete="new-password"></label>
   <div class="full" style="display:flex;gap:8px"><button class="btn pri" type="submit">הפעלה</button><button class="btn" type="button" data-a="toLogin">חזרה</button></div></form></div>`);
}
function pwSheet(first) {
  sheet(`<div class="sh"><h2>${first ? 'ברוכים הבאים – קביעת סיסמה' : 'החלפת סיסמה'}</h2>${first ? '' : '<button class="x" data-a="close" aria-label="סגירה">×</button>'}</div><div class="sb">
   <form id="pwform" class="form"><label>סיסמה (8 תווים לפחות)<input name="pw" type="password" minlength="8" required dir="ltr" autocomplete="new-password"></label><label>שוב<input name="pw2" type="password" minlength="8" required dir="ltr" autocomplete="new-password"></label>
   <div class="full"><button class="btn pri" type="submit">שמירה</button></div></form><p class="note">מעכשיו נכנסים עם השם והסיסמה הזו. המכשיר נשאר מחובר.</p></div>`);
}
function meSheet() {
  const a = ag(me);
  sheet(`<div class="sh"><h2>${esc(a?.name || '')}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-a="pw">החלפת סיסמה</button><button class="btn" data-a="reload">רענון נתונים</button><button class="btn" data-a="logout">התנתקות</button></div></div>`);
}

/* ---------- shell ---------- */
function rebuildMsg() {
  const s = $('#sheet'), c = clients[$('#cliSel')?.value], ids = s.dataset.ids.split(','), l = s.dataset.lang || 'he';
  const m = $('#msg'); m.value = s.dataset.kind === 'market' ? marketMsg(ids.map(id => MKT.find(x => x.id === id)).filter(Boolean), c, l) : msgFor(ids, c, l); m.dir = l === 'en' ? 'ltr' : 'rtl';
  s.querySelectorAll('[data-mlang]').forEach(b => b.classList.toggle('on', b.dataset.mlang === l));
}
function sheet(html) { $('#sheet').innerHTML = html; $('#ov').classList.add('on'); document.body.style.overflow = 'hidden'; $('#sheet').scrollTop = 0; }
function closeSheet() { if (!me) return; $('#ov').classList.remove('on'); document.body.style.overflow = ''; const s = $('#sheet'); for (const k of Object.keys(s.dataset)) delete s.dataset[k]; }
function render() {
  if (!me) return;
  const n = INBOX.length;
  const tabs = [['props', 'נכסים'], ['clients', 'לקוחות'], ['market', 'שוק'], ['recruit', 'גיוס'], ['inbox', 'נכנסים' + (n ? `<i>${n}</i>` : '')]];
  if (isAdmin()) tabs.push(['team', 'צוות']);
  $('#tabs').innerHTML = tabs.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('');
  const a = ag(me); $('#meBtn').innerHTML = `<span>${esc(a ? a.name : '')}</span>${a ? av(me) : ''}`;
  $('#app').innerHTML = { props: viewProps, clients: viewClients, market: viewMarket, recruit: viewRecruit, inbox: viewInbox, team: viewTeam }[tab]();
  $('#fab').style.display = tab === 'props' ? '' : 'none'; selbar();
}
function selbar() {
  const onP = tab === 'props' && sel.size > 0, onM = tab === 'market' && msel.size > 0;
  $('#selN').textContent = onP ? `נבחרו ${sel.size} נכסים` : `נבחרו ${msel.size} מודעות מהשוק`;
  $('#selbar').classList.toggle('on', onP || onM);
}

async function boot() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('invite')) {
    history.replaceState(null, '', location.pathname);
    const { error } = await sb.auth.verifyOtp({ token_hash: h.get('invite'), type: 'magiclink' });
    if (error) return loginSheet('קישור ההזמנה כבר שומש או שפג תוקפו. בקשו מהמנהל קישור חדש.');
  }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return loginSheet();
  const { data: prof, error } = await sb.from('crm_profiles').select('*').order('full_name');
  if (error) return loginSheet('שגיאה בטעינה: ' + error.message);
  A = prof.filter(p => p.active).map(p => ({ id: p.key, name: p.full_name, nameEn: p.name_en, phone: p.phone, admin: p.role === 'admin', activated: !!p.auth_user_id, uid: p.auth_user_id }));
  meRow = A.find(a => a.uid === session.user.id);
  if (!meRow) { await sb.auth.signOut(); return loginSheet('החשבון לא מקושר לסוכן פעיל. פנו למנהל.'); }
  me = meRow.id; localStorage.setItem('kcrm-last', me);
  $('#app').innerHTML = '<div class="empty">טוען…</div>';
  try { await loadAll(); } catch (e) { return fail(e, 'טעינת הנתונים נכשלה'); }
  closeSheet(); render();
  if (!session.user.user_metadata?.pw_set) pwSheet(true);
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const q = s => e.target.closest(s); let t;
  try {
    if ((t = q('[data-pick]'))) { e.stopPropagation(); const id = t.dataset.pick; sel.has(id) ? sel.delete(id) : sel.add(id); const c = t.closest('.card'); c.classList.toggle('picked', sel.has(id)); t.innerHTML = sel.has(id) ? ic('check') : ''; t.setAttribute('aria-pressed', sel.has(id)); selbar(); return; }
    if ((t = q('[data-mpick]'))) { e.stopPropagation(); const id = t.dataset.mpick; t.checked ? msel.add(id) : msel.delete(id); t.closest('.lc')?.classList.toggle('picked', t.checked); const c = $('.count'); if (c && tab === 'market') c.textContent = `${mFiltered().length} מודעות${msel.size ? ` · ${msel.size} מסומנות` : ''}`; selbar(); return; }
    if ((t = q('[data-munpick]'))) { msel.delete(t.dataset.munpick); const l = $('#sheet').dataset.lang; const ids = $('#sheet').dataset.ids.split(',').filter(x => x !== t.dataset.munpick); if (ids.length) { marketSendSheet(ids, $('#cliSel')?.value); if (l === 'en') { $('#sheet').dataset.lang = 'en'; rebuildMsg(); } } else { closeSheet(); render(); } selbar(); return; }
    if ((t = q('[data-open]'))) { detail(t.dataset.open); return; }
    if ((t = q('[data-view]'))) { F.view = t.dataset.view; render(); return; }
    if ((t = q('[data-tab]'))) { tab = t.dataset.tab; render(); window.scrollTo(0, 0); return; }
    if ((t = q('[data-mlang]'))) { $('#sheet').dataset.lang = t.dataset.mlang; rebuildMsg(); return; }
    if ((t = q('[data-copylink]'))) { navigator.clipboard?.writeText(t.dataset.copylink).then(() => toast('הקישור הועתק – בוואטסאפ יופיע עם תמונה')).catch(() => toast(t.dataset.copylink)); return; }
    if ((t = q('[data-cover]'))) { draft.unshift(draft.splice(+t.dataset.cover, 1)[0]); renderThumbs(); return; }
    if ((t = q('[data-rmph]'))) { draft.splice(+t.dataset.rmph, 1); renderThumbs(); return; }
    if ((t = q('[data-import]'))) { const x = INBOX.find(i => i.id === t.dataset.import); const pre = { ...parseListing(x.body || ''), desc: x.body, _inbox: x.id, price: x.price || undefined, sqm: x.sqm || undefined, rooms: x.rooms || undefined, hood: x.hood || undefined, address: x.address || undefined, exclusive: !!x.exclusive, source: 'וואטסאפ' }; editSheet(null, pre); return; }
    if ((t = q('[data-ignore]'))) { await decideInbox(t.dataset.ignore, 'ignored'); render(); toast('הוסר מהרשימה'); return; }
    if ((t = q('[data-sendmatch]'))) { const c = clients[t.dataset.sendmatch]; sendSheet(matches(c).slice(0, 8).map(p => p.id), c.id); return; }
    if ((t = q('[data-editcli]'))) { clientSheet(t.dataset.editcli); return; }
    if ((t = q('[data-signadd]'))) { const phones = new Set(Object.values(clients).map(c => String(c.phone || '').replace(/\D/g, '').slice(-9))); const s = SIGN.filter(x => !phones.has(String(x.client_phone || '').replace(/\D/g, '').slice(-9)))[+t.dataset.signadd]; clientSheet(null, { name: s.client_name, phone: s.client_phone, budget: s.prop_price || '', notes: `מאפליקציית ההחתמות (${dmy(s.created_at)}): ${s.type_name || ''}${s.addr ? ' – ' + s.addr : ''}`, source: 'החתמות' }); return; }
    if ((t = q('[data-invite]'))) { await invite(t.dataset.invite); return; }
    if (q('a[href]') && !q('[data-a]')) return;
    if ((t = q('[data-cli]'))) { clientDetail(t.dataset.cli); return; }
    if (e.target === $('#ov')) { closeSheet(); return; }
    const el = q('[data-a]'); const a = el?.dataset.a; if (!a) return;
    if (a === 'boot') { e.preventDefault(); bootSheet(); }
    if (a === 'toLogin') loginSheet();
    if (a === 'close') closeSheet();
    if (a === 'clearSel') { if (tab === 'market') msel.clear(); else sel.clear(); render(); }
    if (a === 'sendSel') { if (tab === 'market') marketSendSheet([...msel]); else sendSheet([...sel]); }
    if (a === 'msendSel') { const cid = el.dataset.cid; marketSendSheet([...msel], cid); }
    if (a === 'sendOne') sendSheet([el.dataset.id]);
    if (a === 'add') editSheet(null);
    if (a === 'edit') editSheet(el.dataset.id);
    if (a === 'addClient') clientSheet(null);
    if (a === 'more') { MF.shown += 60; render(); }
    if (a === 'mfilter') filterSheet();
    if (a === 'mclear') { const keep = { q: MF.q, sort: MF.sort }; Object.assign(MF, JSON.parse(JSON.stringify(MF0)), keep); closeSheet(); render(); }
    if (a === 'pw') pwSheet(false);
    if (a === 'reload') { closeSheet(); await loadAll(); render(); toast('עודכן'); }
    if (a === 'logout') { await sb.auth.signOut(); me = ''; location.reload(); }
    if (a === 'autofill') { const o = parseListing($('#pasteTxt').value); const f = $('#pform'); for (const [k, v] of Object.entries(o)) { const x = f.elements[k]; if (!x || x instanceof RadioNodeList) continue; if (x.type === 'checkbox') x.checked = !!v; else x.value = v; } if (!f.elements.desc.value) f.elements.desc.value = $('#pasteTxt').value; toast(Object.keys(o).length ? 'מולאו ' + Object.keys(o).length + ' שדות – כדאי לבדוק' : 'לא זוהו פרטים'); }
    if (a === 'openWa') { const ph = $('#cliPhone')?.value || ''; const link = ph ? wa(ph, $('#msg').value) : 'https://wa.me/?text=' + encodeURIComponent($('#msg').value); window.open(link, '_blank', 'noopener'); }
    if (a === 'shareImgs') await shareWithImages();
    if (a === 'copyMsg') navigator.clipboard?.writeText($('#msg').value).then(() => toast('ההודעה הועתקה')).catch(() => toast('ההעתקה נחסמה'));
  } catch (err) { fail(err); }
});
document.addEventListener('change', async e => {
  const t = e.target, s = $('#sheet');
  try {
    if (t.id === 'msort') { MF.sort = t.value; MF.shown = 60; render(); }
    if (t.id === 'hoodSel') { F.hood = t.value; render(); } if (t.id === 'sortSel') { F.sort = t.value; render(); }
    if (t.id === 'cliSel') { $('#cliPhone').value = clients[t.value]?.phone || ''; rebuildMsg(); }
    if (t.id === 'photoIn') { for (const f of [...t.files].slice(0, 20)) { const b = await shrink(f); if (b) draft.push({ blob: b, blobUrl: URL.createObjectURL(b) }); } renderThumbs(); t.value = ''; }
    if (t.name === 'hoods' || t.name === 'co' || t.name === 'types' || t.name === 'srcs') t.closest('.chip').classList.toggle('on', t.checked);
    const pid = s.dataset.pid; if (!pid) return; const p = { ...props[pid] };
    if (t.dataset.toggle) { p.onSite = t.checked; await saveProp(p); detail(pid); render(); toast(t.checked ? 'פורסם באתר' : 'הוסר מהאתר'); }
    if (t.dataset.field) { p[t.dataset.field] = t.value; await saveProp(p); render(); toast('עודכן'); }
    if (t.dataset.priv !== undefined) { await savePriv(pid, { ...(p.priv || {}), [t.dataset.priv]: t.value }); toast('נשמר'); }
  } catch (err) { fail(err, 'השמירה נכשלה'); }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'mq' || el.id === 'q' || el.id === 'cq') {
    clearTimeout(el._t); el._t = setTimeout(() => { if (el.id === 'mq') MF.q = el.value; else if (el.id === 'cq') CF.q = el.value; else F.q = el.value; MF.shown = 60; const id = el.id, pos = el.selectionStart; render(); const n = $('#' + id); n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) { } }, 300);
  }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, s = $('#sheet'); const btn = f.querySelector('[type=submit]'); if (btn) btn.disabled = true;
  try {
    if (f.id === 'mfform') {
      const fd = new FormData(f); const num = v => String(v || '').replace(/[^\d.]/g, '');
      Object.assign(MF, { hoods: fd.getAll('hoods'), types: fd.getAll('types'), srcs: fd.getAll('srcs'), rMin: num(fd.get('rMin')), rMax: num(fd.get('rMax')), pMin: num(fd.get('pMin')), pMax: num(fd.get('pMax')), sMin: num(fd.get('sMin')), sMax: num(fd.get('sMax')), ppmMax: num(fd.get('ppmMax')), age: fd.get('age') || '', drop: !!f.elements.drop.checked, shown: 60 });
      closeSheet(); render(); window.scrollTo(0, 0); return;
    }
    if (f.id === 'lform') {
      const key = f.elements.key.value; const n = NAMES.find(x => x.key === key);
      if (n && !n.activated) return toast('החשבון עוד לא הופעל – בקשו מהמנהל קישור הזמנה');
      const { error } = await sb.auth.signInWithPassword({ email: emailOf(key), password: f.elements.pw.value });
      if (error) return toast(/invalid/i.test(error.message) ? 'סיסמה שגויה' : error.message);
      await boot(); return;
    }
    if (f.id === 'bform') {
      if (f.elements.pw.value !== f.elements.pw2.value) return toast('הסיסמאות לא זהות');
      const { data, error } = await sb.functions.invoke('crm-admin', { body: { action: 'bootstrap', key: f.elements.key.value, code: f.elements.code.value, password: f.elements.pw.value } });
      if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch (_) { } return toast(m); }
      const r = await sb.auth.signInWithPassword({ email: data.email, password: f.elements.pw.value }); if (r.error) return toast(r.error.message);
      NAMES = []; await boot(); return;
    }
    if (f.id === 'pwform') {
      if (f.elements.pw.value !== f.elements.pw2.value) return toast('הסיסמאות לא זהות');
      const { error } = await sb.auth.updateUser({ password: f.elements.pw.value, data: { pw_set: true } });
      if (error) return toast(error.message);
      closeSheet(); toast('הסיסמה נשמרה'); return;
    }
    if (f.id === 'pform') {
      const d = Object.fromEntries(new FormData(f)); const id = s.dataset.eid || 'k' + Date.now().toString(36); const old = props[id] || {};
      const photos = [];
      for (const [i, x] of draft.entries()) {
        if (x.s) { photos.push(x.s); continue; }
        const path = `props/${id}/${Date.now().toString(36)}${i}.jpg`;
        const { error } = await sb.storage.from('property-photos').upload(path, x.blob, { contentType: 'image/jpeg', upsert: false });
        if (error) throw error; photos.push('sb:' + path);
      }
      const p = { ...old, id, title: d.title, deal: d.deal, type: d.type, hood: d.hood, address: d.address, price: +String(d.price).replace(/\D/g, '') || null, rooms: d.rooms ? +String(d.rooms).replace(',', '.') : null, sqm: +d.sqm || null, floor: d.floor === '' ? null : +d.floor, owner: isAdmin() ? d.owner : (old.owner || me), co: new FormData(f).getAll('co'), exclUntil: d.exclUntil || null, exclusive: !!f.elements.exclusive.checked, onSite: !!f.elements.onSite.checked, home: !!f.elements.home.checked, desc: d.desc, photos, status: old.status || 'פעיל', source: old.source || (s.dataset.inbox ? 'וואטסאפ' : 'CRM') };
      await saveProp(p);
      if (s.dataset.inbox) await decideInbox(s.dataset.inbox, 'imported', id);
      closeSheet(); tab = 'props'; F.view = 'all'; render(); toast(s.dataset.eid ? 'הנכס עודכן' : 'הנכס נוסף'); return;
    }
    if (f.id === 'cform') {
      const fd = new FormData(f); const d = Object.fromEntries(fd); const id = s.dataset.cid || 'c' + Date.now().toString(36); const old = clients[id];
      const row = { id, agent_key: isAdmin() ? d.agent : (old?.agent || me), name: d.name, phone: d.phone || null, deal: d.deal, budget: +String(d.budget).replace(/\D/g, '') || null, rooms: d.rooms ? +String(d.rooms).replace(',', '.') : null, type: d.type || null, hoods: fd.getAll('hoods'), notes: d.notes || null, source: old?.source || s.dataset.csrc || 'CRM', updated_at: new Date().toISOString() };
      const { data, error } = await sb.from('crm_clients').upsert(row).select().single(); if (error) throw error;
      clients[id] = fromCli(data); closeSheet(); render(); toast('הלקוח נשמר'); return;
    }
  } catch (err) { fail(err, 'השמירה נכשלה'); } finally { if (btn) btn.disabled = false; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#ov').classList.contains('on')) closeSheet(); });
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && me && Date.now() - loadedAt > 120000 && !$('#ov').classList.contains('on')) { try { await loadAll(); render(); } catch (_) { } } });
$('#meBtn').addEventListener('click', () => me && meSheet());
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && me) location.reload(); });
boot();
