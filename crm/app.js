import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SB = 'https://fqnvnaprmoujmxlizhva.supabase.co';
const KEY = 'sb_publishable_j7O4b-RIekwYLY_FWaIx9g_BN3jLSCY';
const sb = createClient(SB, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'kings-crm-auth' } });
const emailOf = k => `${k}@agents.kings-jerusalem.com`;
/* single login with the signing app (sign.kings-jerusalem.com): it reads this short-lived access token
   from a cookie on the parent domain (or from the #crm= link of the החתמות button) and maps it to the agent. */
const SHARED = /(^|\.)kings-jerusalem\.com$/.test(location.hostname);
function shareSession(sess) {
  if (!SHARED) return;
  document.cookie = sess ? `kings_at=${encodeURIComponent(sess.access_token)}; Domain=.kings-jerusalem.com; Path=/; Max-Age=${Math.max(60, (sess.expires_at || 0) - Math.floor(Date.now() / 1000))}; Secure; SameSite=Lax`
    : 'kings_at=; Domain=.kings-jerusalem.com; Path=/; Max-Age=0; Secure; SameSite=Lax';
}
sb.auth.onAuthStateChange((ev, sess) => { if (ev === 'SIGNED_OUT') shareSession(null); else if (sess) shareSession(sess); });
document.addEventListener('click', async e => {
  const l = e.target.closest('a.me.sign'); if (!l) return;
  const { data: { session } } = await sb.auth.getSession();
  if (session) { e.preventDefault(); window.open('https://sign.kings-jerusalem.com/#crm=' + encodeURIComponent(session.access_token), '_blank', 'noopener'); }
}, true);

const SITE = 'https://www.kings-jerusalem.com/p/'; /* share link with photo preview in WhatsApp */
const B44 = 'https://base44.app/api/apps/695ef89753c5a9fa95b0602f/files/';
const HOODS = ['רחביה','טלביה','המושבה הגרמנית','המושבה היוונית','קטמון הישנה','בקעה','ארנונה','אבו תור','מרכז העיר','נחלאות','מוסררה','בית הכרם','ממילא','ימין משה','הרובע היהודי','קרית שמואל','רסקו','שערי חסד','גבעת שאול','הר נוף','רמות','תלפיות','קרית יובל','בית וגן','הגבעה הצרפתית','ארמון הנציב','עין כרם'];
const TYPES = ['דירה','פנטהאוז','דופלקס','דירת גן','בית פרטי','פרויקט חדש'];
const STATUS = ['פעיל','במשא ומתן','נמכר','מוקפא','הוסר'];
const COLORS = ['#0a1c33','#7a5d17','#14532d','#6b2737','#1e3a8a','#5b3a8a','#0f766e','#9a3412'];

let A = [], props = {}, clients = {}, SIGN = [], MKT = [], INBOX = [], me = '', meRow = null, tab = 'today', loadedAt = 0;
const sel = new Set(), msel = new Set();
/* one filter for office properties (F) and market listings (MF): same fields, same sheet */
const FL0 = { hoods: [], srcs: [], types: [], rMin: '', rMax: '', pMin: '', pMax: '', sMin: '', sMax: '', ppmMax: '', age: '', drop: false, site: '', sort: 'new' };
const clone = o => JSON.parse(JSON.stringify(o));
const F = { q: '', view: 'all', ...clone(FL0) };
const MF = { q: '', shown: 60, ...clone(FL0) };
const fCount = S => ['hoods', 'srcs', 'types'].reduce((n, k) => n + (S[k].length ? 1 : 0), 0) + [['rMin', 'rMax'], ['pMin', 'pMax'], ['sMin', 'sMax'], ['ppmMax'], ['age']].filter(g => g.some(k => S[k] !== '')).length + (S.drop ? 1 : 0) + (S.site ? 1 : 0);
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
const all = () => Object.values(props).filter(p => p.status !== 'הוסר'); /* removed ("not relevant") listings leave every list */
const removedProps = () => Object.values(props).filter(p => p.status === 'הוסר');
const dmy = d => d ? String(d).slice(0, 10).split('-').reverse().join('.') : '';
const purl = s => !s ? '' : s.startsWith('sb:') ? `${SB}/storage/v1/object/public/property-photos/${s.slice(3)}` : s.startsWith('w/') ? 'https://www.kings-jerusalem.com/img/' + s : /^(m:|p:)/.test(s) ? B44 + (s.startsWith('m:') ? 'mp/public/' : 'public/') + '695ef89753c5a9fa95b0602f/' + s.slice(2) : s;
const thumb = (s, w) => { const u = purl(s); return /^https:\/\/fqnvnaprmoujmxlizhva/.test(u) ? 'https://wsrv.nl/?url=' + encodeURIComponent(u.slice(8)) + '&w=' + w + '&fit=inside&we&output=webp&q=78' : u; };
/* office listings: built area and outdoor area (balconies, garden, roof) are kept apart */
const sqmHe = p => p.sqm || p.sqmOut ? [p.sqm && p.sqm + ' מ״ר בנוי', p.sqmOut && p.sqmOut + ' מ״ר חוץ'].filter(Boolean).join(' + ') : '';
const sqmEn = p => p.sqm || p.sqmOut ? [p.sqm && p.sqm + ' sqm built', p.sqmOut && p.sqmOut + ' sqm outdoor'].filter(Boolean).join(' + ') : '';
const sqmShort = p => [p.sqm && p.sqm + ' מ״ר', p.sqmOut && '+ ' + p.sqmOut + ' חוץ'].filter(Boolean).join(' ');
const ppm = (price, sqm) => price && sqm ? '₪' + Math.round(price / sqm).toLocaleString('he-IL') + ' למ״ר' : '';
/* market: a listing found on its office's first crawl (baseline) is that office's existing stock, not new */
const isNew = (m, days = 3) => !!m && !m.baseline && !!m.first && (Date.now() - new Date(m.first).getTime()) < days * 864e5;
const fail = (e, m) => { console.error(e); toast((m || 'שגיאה') + (e?.message ? ': ' + e.message : '')); };

/* ---------- data ---------- */
const fromProp = r => ({ id: r.id, title: r.title, deal: r.deal, type: r.type, hood: r.hood, address: r.address, price: r.price, rooms: r.rooms, sqm: r.sqm, sqmOut: r.sqm_out, floor: r.floor, desc: r.description, owner: r.owner_key, co: r.co_keys || [], exclusive: r.exclusive, exclUntil: r.excl_until, status: r.status, onSite: r.on_site, photos: r.photos || [], created: r.created_at, source: r.source, site: r.site || {}, home: r.site?.home !== false, total: r.total_floors, listing: r.listing || {}, portals: r.portals || {} });
const toProp = p => ({ id: p.id, title: p.title, deal: p.deal, type: p.type, hood: p.hood || null, address: p.address || null, price: p.price || null, rooms: p.rooms || null, sqm: p.sqm || null, sqm_out: p.sqmOut || null, floor: p.floor ?? null, description: p.desc || null, owner_key: p.owner, co_keys: p.co || [], exclusive: !!p.exclusive, excl_until: p.exclUntil || null, status: p.status || 'פעיל', on_site: !!p.onSite, photos: p.photos || [], source: p.source || 'CRM', site: { ...(p.site || {}), home: p.home !== false }, total_floors: p.total ?? null, listing: p.listing || {} });
const fromCli = r => ({ id: r.id, agent: r.agent_key, name: r.name, phone: r.phone, deal: r.deal, budget: r.budget, rooms: r.rooms, type: r.type, hoods: r.hoods || [], notes: r.notes, source: r.source, created: r.created_at, lastContact: r.last_contact_at, prefs: r.prefs || {} });

async function loadAll() {
  const [pr, pv, cl, mk, ib, sg] = await Promise.all([
    sb.from('crm_properties').select('*').order('created_at', { ascending: false }),
    sb.from('crm_property_private').select('*'),
    sb.from('crm_clients').select('*').order('created_at', { ascending: false }),
    sb.from('market_listings').select('id,source,url,title,hood,type,rooms,sqm,price,prev_price,price_changed_at,thumb_path,first_seen,last_seen,baseline,addr:raw->>address').is('removed_at', null).eq('expired', false).order('first_seen', { ascending: false }).limit(5000),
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
  await Promise.all([loadToday(), prLoad(), portLoad(), waLoad().catch(() => null), isAdmin() ? afLoad() : null, isAdmin() ? puLoad() : null]);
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
const normP = p => ({ p, hood: p.hood, type: p.type, rooms: p.rooms, price: p.price, sqm: p.sqm, first: p.created, src: ag(p.owner)?.name || 'לא משויך', onSite: p.onSite });
function filtered() {
  const q = F.q.trim();
  const base = all().filter(p => (F.view !== 'mine' || p.owner === me || (p.co || []).includes(me)) && (F.view !== 'excl' || p.exclusive)
    && (!q || [p.title, p.hood, p.address, p.desc, ag(p.owner)?.name].join(' ').includes(q)));
  return applyF(F, base.map(normP)).map(x => x.p);
}
function card(p) {
  const o = ag(p.owner), picked = sel.has(p.id);
  return `<article class="card ${picked ? 'picked' : ''}" data-open="${esc(p.id)}">
  <div class="ph">${p.photos?.[0] ? `<img src="${esc(thumb(p.photos[0], 600))}" onerror="this.onerror=null;this.src='${esc(purl(p.photos[0]))}'" alt="" loading="lazy">` : 'אין תמונה'}
   <button class="pick" data-pick="${esc(p.id)}" aria-label="בחירה" aria-pressed="${picked}">${picked ? ic('check') : ''}</button>
   <div class="badges">${p.exclusive ? '<span class="b b-ex">בלעדיות</span>' : ''}${p.onSite ? '<span class="b b-site">באתר</span>' : ''}${portBadge(p)}${p.status && p.status !== 'פעיל' ? `<span class="b b-st">${esc(p.status)}</span>` : ''}</div></div>
  <div class="cb"><div class="price">${money(p.price)}</div><div class="ttl">${esc(p.title)}</div>
   <div class="meta">${[p.hood, p.rooms && p.rooms + ' חד׳', sqmShort(p)].filter(Boolean).map(esc).join(' · ')}</div>
   <div class="own">${av(p.owner)}<span>${esc(o ? o.name : 'לא משויך')}</span>${(p.co || []).length ? `<small>${p.co.length > 1 ? '+' + p.co.length + ' שותפים' : '+ שותף'}</small>` : ''}</div></div></article>`;
}
function viewProps() {
  const r = filtered();
  return `${INBOX.length ? `<button class="strip gold" data-tab="inbox"><span><b>${INBOX.length}</b> ${INBOX.length === 1 ? 'נכס חדש מוואטסאפ מחכה' : 'נכסים חדשים מוואטסאפ מחכים'} לאישור</span><span>›</span></button>` : ''}
  <div class="tools"><label class="search">${ic('search')}<input id="q" type="search" placeholder="חיפוש: רחוב, שכונה, סוכן…" value="${esc(F.q)}"></label>
   <button class="btn fbtn ${fCount(F) ? 'pri' : ''}" data-a="mfilter" data-kind="props" aria-label="סינון ומיון">${ic('filter')}<span>סינון${fCount(F) ? ` (${fCount(F)})` : ''}</span></button></div>
  <div class="seg">${[['all', 'הכל'], ['mine', 'שלי'], ['excl', 'בלעדיות']].map(([v, l]) => `<button class="${F.view === v ? 'on' : ''}" data-view="${v}">${l}</button>`).join('')}</div>
  ${fCount(F) ? `<p class="count">${fSummary(F)} · <button class="lnk" data-a="mclear" data-kind="props">ניקוי</button></p>` : ''}
  <p class="count">${r.length} נכסים</p>
  ${r.length ? `<div class="grid">${r.map(card).join('')}</div>` : '<div class="empty">אין נכסים בסינון הזה.</div>'}
  ${(rm => rm.length ? `<details class="box" style="margin-top:16px"><summary><b>נכסים שהוסרו</b> <span class="meta">(${rm.length}) – לא מופיעים ברשימות. פותחים ומחזירים בשורת הסטטוס</span></summary><div class="rows" style="margin-top:8px">${rm.map(p => `<div class="mrow" data-open="${esc(p.id)}" style="cursor:pointer"><div class="grow"><b>${esc(p.title)}</b><div class="meta">${esc([p.address, ag(p.owner)?.name].filter(Boolean).join(' · '))}</div></div></div>`).join('')}</div></details>` : '')(removedProps().filter(p => isAdmin() || p.owner === me))}`;
}
/* ---------- property detail ---------- */
function detail(id) {
  const p = props[id]; if (!p) return; const o = ag(p.owner); const mine = p.owner === me; const ed = canEdit(p);
  sheet(`<div class="sh"><h2>${esc(p.title)}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  ${p.photos?.length ? `<div class="gal">${p.photos.map(s => `<a href="${esc(purl(s))}" target="_blank" rel="noopener"><img src="${esc(thumb(s, 1000))}" onerror="this.onerror=null;this.src='${esc(purl(s))}'" alt="" loading="lazy"></a>`).join('')}</div>` : ''}
  <div class="facts"><div><b>${money(p.price)}</b><span>${esc(p.deal || 'מכירה')}</span></div>${p.rooms ? `<div><b>${esc(p.rooms)}</b><span>חדרים</span></div>` : ''}${p.sqm ? `<div><b>${esc(p.sqm)}</b><span>מ״ר בנוי</span></div>` : ''}${p.sqmOut ? `<div><b>${esc(p.sqmOut)}</b><span>מ״ר חוץ</span></div>` : ''}${p.floor != null && p.floor !== '' ? `<div><b>${esc(p.floor)}</b><span>קומה</span></div>` : ''}<div><b>${esc(p.hood || '—')}</b><span>${esc(p.type || '')}</span></div></div>
  <div class="box"><h3>מי מחזיק בנכס</h3>
   <div class="row">${av(p.owner)}<div class="grow"><b>${esc(o ? o.name : 'לא משויך')}</b>${p.exclusive ? ` · <span class="b b-ex">בלעדיות${p.exclUntil ? ' עד ' + esc(dmy(p.exclUntil)) : ''}</span>` : ' · ללא בלעדיות'}</div>
    ${o?.phone && !mine ? `<a class="btn sm" href="tel:${esc(o.phone)}" aria-label="חיוג">${ic('phone')}</a><a class="btn sm wa" href="${wa(o.phone)}" target="_blank" rel="noopener" aria-label="וואטסאפ">${ic('wa')}</a>` : ''}</div>
   ${(p.co || []).map(c => `<div class="row">${av(c)}<div class="grow">${esc(ag(c)?.name || c)} <small style="color:var(--mute)">שותף</small></div></div>`).join('')}</div>
  ${p.status === 'הוסר' ? `<div class="box" style="border-color:#c0392b55"><b>הנכס הוסר</b> – הוא לא מופיע ברשימות ובמשימות. כדי להחזיר: בשורת הסטטוס בוחרים "פעיל".</div>` : ''}
  <div class="box"><div class="row"><div class="grow"><b>מוצג באתר</b><div class="note">${p.onSite ? 'הנכס מופיע ב-kings-jerusalem.com. כיבוי המתג מוריד אותו מהאתר.' : 'הנכס פנימי בלבד. הדלקת המתג מפרסמת אותו באתר.'}</div>
   ${p.onSite ? `<div class="sitelink"><a href="${SITE + encodeURIComponent(p.id)}" target="_blank" rel="noopener" dir="ltr">${esc((SITE + p.id).replace('https://www.', ''))}</a><button class="btn sm" data-copylink="${esc(SITE + encodeURIComponent(p.id))}">${ic('copy')}העתקה</button></div>` : ''}</div><label class="sw"><input type="checkbox" data-toggle="onSite" ${p.onSite ? 'checked' : ''} ${ed ? '' : 'disabled'} aria-label="מוצג באתר"><span></span></label></div>
   <div class="row"><div class="grow"><b>סטטוס</b></div><select class="sel" data-field="status" ${ed ? '' : 'disabled'}>${STATUS.map(s => `<option ${p.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div></div>
  ${featBox(p)}
  ${portBox(p)}
  ${ed || isAdmin() ? `<div class="box" id="propFb"><h3>מי ראה את הנכס</h3><p class="note">טוען…</p></div>` : ''}
  ${p.desc ? `<div class="box"><h3>תיאור</h3><p class="desc">${esc(p.desc)}</p></div>` : ''}
  ${canPriv(p) ? `<div class="box private"><h3>פרטים פנימיים – לסוכן האחראי ולהנהלה בלבד</h3>
   <div class="form"><label>שם בעל הנכס<input data-priv="ownerName" value="${esc(p.priv?.ownerName || '')}"></label><label>טלפון בעל הנכס<input data-priv="ownerPhone" type="tel" dir="ltr" value="${esc(p.priv?.ownerPhone || '')}"></label>
   <label class="full">הערות (מחיר גמיש, עמלה, זמינות לביקור…)<textarea data-priv="notes">${esc(p.priv?.notes || '')}</textarea></label></div></div>` : `<div class="box private"><h3>פרטי בעל הנכס</h3><p class="note" style="margin:0">גלויים רק ל${esc(o?.name || 'סוכן האחראי')} ולהנהלה. לתיאום ביקור – פנו ל${esc(o?.name || 'סוכן')}.</p></div>`}
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn wa" data-a="sendOne" data-id="${esc(p.id)}">${ic('wa')}שליחה ללקוח</button>
   ${p.onSite ? `<a class="btn" href="${SITE + encodeURIComponent(p.id)}" target="_blank" rel="noopener">${ic('globe')}בדף באתר</a><button class="btn" data-copylink="${esc(SITE + encodeURIComponent(p.id))}">${ic('copy')}קישור לנכס</button>` : ''}
   ${ed ? `<button class="btn" data-a="edit" data-id="${esc(p.id)}">${ic('edit')}עריכה</button>` : ''}
   ${(ed || isAdmin()) && p.status !== 'הוסר' ? `<button class="btn q" data-premove="${esc(p.id)}">הנכס לא רלוונטי – הסרה</button>` : ''}</div>
  ${!mine && p.owner ? `<p class="note">הנכס של ${esc(o?.name || '')}. כל סוכן יכול לשלוח אותו ללקוח – כדאי לתאם איתו לפני ביקור.</p>` : ''}</div>`);
  $('#sheet').dataset.pid = id;
  if (ed || isAdmin()) propFeedback(id);
}

/* ---------- property details shown on the property page ---------- */
function featBox(p) {
  const L = p.listing || {}; const parts = [...portFeatures(p)];
  const no = [L.elevator === false && 'בלי מעלית', L.mamad === false && 'בלי ממ״ד', L.parking === '0' && 'בלי חניה', L.storage === false && 'בלי מחסן', L.balcony === false && 'בלי מרפסת'].filter(Boolean);
  const rows = [p.total ? `קומה ${p.floor ?? '?'} מתוך ${p.total}` : '', L.condition && 'מצב: ' + L.condition, L.entry && 'כניסה: ' + L.entry,
    L.potential && L.potential !== 'אין' ? `פוטנציאל: ${L.potential}${L.potentialNote ? ' – ' + L.potentialNote : ''}` : ''].filter(Boolean);
  if (!parts.length && !no.length && !rows.length) return canEdit(p) ? `<div class="box"><h3>פרטי הנכס</h3><p class="note" style="margin:0">עוד לא מולאו מעלית, ממ״ד, חניה, מרפסת וכו׳. בלי זה ההתאמות ללקוחות פחות מדויקות.</p><button class="btn sm" style="margin-top:8px" data-a="edit" data-id="${esc(p.id)}">${ic('edit')}מילוי הפרטים</button></div>` : '';
  return `<div class="box"><h3>פרטי הנכס</h3>${parts.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap">${parts.map(x => `<span class="b b-site">${esc(x)}</span>`).join('')}</div>` : ''}
   ${no.length ? `<div class="meta">${esc(no.join(' · '))}</div>` : ''}${rows.length ? `<div class="meta">${esc(rows.join(' · '))}</div>` : ''}</div>`;
}
const FB = new Map(); /* property id → feedback rows from crm_property_feedback */
async function propFeedback(id) {
  const { data, error } = await sb.rpc('crm_property_feedback', { pid: id });
  if ($('#sheet').dataset.pid !== id) return; const box = $('#propFb'); if (!box) return;
  if (error) { box.innerHTML = '<h3>מי ראה את הנכס</h3><p class="note">לא נטען. נסו לפתוח שוב.</p>'; return; }
  FB.set(id, data || []); box.outerHTML = fbBox(props[id], data || []);
}
const fbStats = rows => ({ sent: rows.filter(r => r.sent_at).length, vis: rows.filter(r => r.viewed_at).length, like: rows.filter(r => r.reaction === 'like').length, maybe: rows.filter(r => r.reaction === 'maybe').length, no: rows.filter(r => r.reaction === 'no').length });
function fbBox(p, rows) {
  const st = fbStats(rows); const RL = { like: 'מעניין', maybe: 'אולי', no: 'לא מתאים' };
  const who = r => r.client_name ? esc(r.client_name) : `לקוח של ${esc(ag(r.agent_key)?.name || 'סוכן אחר')}`;
  const head = rows.length ? [st.sent && `נשלח ל-${st.sent}`, st.vis && `${st.vis} ${st.vis === 1 ? 'ביקור' : 'ביקורים'}`, st.like && (st.like === 1 ? 'מעוניין אחד' : `${st.like} מעוניינים`), st.maybe && (st.maybe === 1 ? 'אחד שוקל' : `${st.maybe} שוקלים`), st.no && (st.no === 1 ? 'אחד לא מתאים' : `${st.no} לא מתאים`)].filter(Boolean).join(' · ') : '';
  return `<div class="box" id="propFb"><h3>מי ראה את הנכס${rows.length ? ` · ${rows.length}` : ''}</h3>${rows.length ? `<p class="meta" style="margin-top:0"><b>${head}</b></p>
   <div class="rows">${rows.map(r => `<div class="mrow" ${r.client_name ? `data-cli="${esc(r.client_id)}" style="cursor:pointer"` : ''}><div class="grow"><b>${who(r)}</b>${r.reaction ? ` <span class="b ${r.reaction === 'no' ? 'b-st' : 'b-site'}">${RL[r.reaction]}</span>` : ''}
    <div class="meta">${[r.sent_at && 'נשלח ' + dmy(r.sent_at), r.viewed_at && 'ביקר ' + dmy(r.viewed_at), r.client_name ? '' : ''].filter(Boolean).join(' · ')}</div>
    ${[r.reaction_note, r.visit_note].filter(Boolean).map(n => `<div style="white-space:pre-line">${esc(n)}</div>`).join('')}</div></div>`).join('')}</div>
   ${canPriv(p) ? `<button class="btn wa sm" style="margin-top:10px" data-ownerupd="${esc(p.id)}">${ic('wa')}עדכון לבעל הנכס</button>` : ''}`
   : '<p class="note" style="margin:0">עוד לא נשלח לאף לקוח ולא תועד ביקור. כששולחים מה-CRM ומסמנים ביקור ותגובה בדף הלקוח, זה מופיע כאן.</p>'}</div>`;
}
function ownerMsg(p) {
  const rows = FB.get(p.id) || []; const st = fbStats(rows); const name = (p.priv?.ownerName || '').trim().split(' ')[0];
  const notes = [...new Set(rows.flatMap(r => [r.reaction_note, r.visit_note]).filter(Boolean).map(x => x.trim()))].slice(0, 6);
  const lines = [st.sent && `• נשלח ל-${st.sent} ${st.sent === 1 ? 'לקוח' : 'לקוחות'}`, `• ${st.vis ? st.vis + (st.vis === 1 ? ' ביקור בנכס' : ' ביקורים בנכס') : 'עוד לא היו ביקורים'}`, (st.like || st.maybe) && `• ${[st.like && (st.like === 1 ? 'לקוח אחד מעוניין' : st.like + ' לקוחות מעוניינים'), st.maybe && (st.maybe === 1 ? 'לקוח אחד שוקל' : st.maybe + ' שוקלים')].filter(Boolean).join(', ')}`].filter(Boolean);
  const a = ag(p.owner) || ag(me);
  return `שלום${name ? ' ' + name : ''},\nעדכון על הנכס ${[p.address, p.hood].filter(Boolean).join(', ')}:\n${lines.join('\n')}${notes.length ? `\n\nמה עלה מהלקוחות:\n${notes.map(n => '- ' + n).join('\n')}` : ''}\n\nנמשיך לעדכן.\n${a ? a.name + ' | ' : ''}KINGS Jerusalem`;
}
function ownerSheet(id) {
  const p = props[id];
  sheet(`<div class="sh"><h2>עדכון לבעל הנכס</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <p class="note" style="margin-top:0">${esc(p.title)}${p.priv?.ownerName ? ' · ' + esc(p.priv.ownerName) : ''}. ההערות מגיעות מדפי הלקוחות – עברו עליהן לפני השליחה, ושמות לקוחות לא נכנסים להודעה.</p>
   <div class="form"><label class="full">טלפון בעל הנכס<input id="ownPhone" type="tel" dir="ltr" value="${esc(p.priv?.ownerPhone || '')}"></label>
   <label class="full">ההודעה (אפשר לערוך)<textarea id="ownMsg" dir="rtl" style="min-height:240px">${esc(ownerMsg(p))}</textarea></label></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn wa" data-a="ownerWa">${ic('wa')}פתיחה בוואטסאפ</button><button class="btn" data-a="ownerCopy">${ic('copy')}העתקה</button></div></div>`);
  $('#sheet').dataset.opid = id;
}

/* ---------- English versions of client messages ---------- */
const HOOD_EN = { 'רחביה': 'Rehavia', 'טלביה': 'Talbiyeh', 'המושבה הגרמנית': 'the German Colony', 'המושבה היוונית': 'the Greek Colony', 'קטמון הישנה': 'Old Katamon', 'קטמונים': 'Katamonim', 'בקעה': 'Baka', 'ארנונה': 'Arnona', 'אבו תור': 'Abu Tor', 'מרכז העיר': 'the City Center', 'נחלאות': 'Nachlaot', 'מוסררה': 'Musrara', 'בית הכרם': 'Beit HaKerem', 'רמת בית הכרם': 'Ramat Beit HaKerem', 'ממילא': 'Mamilla', 'ימין משה': 'Yemin Moshe', 'הרובע היהודי': 'the Jewish Quarter', 'קרית שמואל': 'Kiryat Shmuel', 'רסקו': 'Rassco', 'שערי חסד': 'Shaarei Chesed', 'גבעת שאול': 'Givat Shaul', 'הר נוף': 'Har Nof', 'רמות': 'Ramot', 'תלפיות': 'Talpiot', 'קרית יובל': 'Kiryat HaYovel', 'בית וגן': 'Bayit VeGan', 'הגבעה הצרפתית': 'French Hill', 'ארמון הנציב': 'Armon HaNatziv', 'עין כרם': 'Ein Kerem', 'גילה': 'Gilo', 'הר חומה': 'Har Homa', 'ניות': 'Nayot', 'קרית הלאום': 'Kiryat HaLeom', 'הולילנד': 'Holyland', 'קרית מנחם': 'Kiryat Menachem', 'מקור חיים': 'Mekor Chaim', 'מלחה': 'Malha', 'רמת שרת': 'Ramat Sharet', 'גבעת מרדכי': 'Givat Mordechai', 'קרית משה': 'Kiryat Moshe', 'גבעת משואה': 'Givat Massuah', 'פסגת זאב': 'Pisgat Zeev', 'רמת מוצא': 'Ramat Motza', 'מוצא': 'Motza', 'פת': 'Pat', 'מחנה יהודה': 'Mahane Yehuda', 'גבעת זאב': 'Givat Zeev', 'קטמון': 'Katamon', 'רמת אשכול': 'Ramat Eshkol', 'גאולה': 'Geula', 'רוממה': 'Romema' };
const TYPE_EN = { 'דירה': 'apartment', 'פנטהאוז': 'penthouse', 'דופלקס': 'duplex', 'דופלקס גן': 'garden duplex', 'דירת גן': 'garden apartment', 'בית פרטי': 'private house', 'דו־משפחתי': 'semi-detached house', 'פרויקט חדש': 'new development', 'מסחרי': 'commercial property', 'בניין': 'building' };
const hoodEn = h => HOOD_EN[h] || h || '';
const priceEn = n => n ? '₪' + Number(n).toLocaleString('en-US') : 'price on request';
const hasHeb = s => /[א-ת]/.test(s || '');
/* photos for a client message: a photo tagged for one language (site.photo_lang, e.g. a Hebrew floor plan) goes only with that language */
const photosFor = (p, l) => (p?.photos || []).filter(s => { const x = p.site?.photo_lang?.[s]; return !x || x === l; });
const signOff = lang => { const a = ag(me); return lang === 'en' ? `${a?.nameEn ? a.nameEn + ' | ' : ''}KINGS Jerusalem Luxury Real Estate` : `${a ? a.name + ' | ' : ''}KINGS Jerusalem`; };
const factsEn = x => `${x.rooms ? x.rooms + '-room ' : ''}${TYPE_EN[x.type] || 'apartment'}${x.hood ? ' in ' + hoodEn(x.hood) : ''}`;
const langBar = l => `<div style="display:flex;gap:6px;align-items:center;margin:0 0 10px"><span class="note" style="margin:0">שפת ההודעה:</span><button class="chip ${l === 'he' ? 'on' : ''}" data-mlang="he">עברית</button><button class="chip ${l === 'en' ? 'on' : ''}" data-mlang="en">English</button></div>`;

/* ---------- send office properties ---------- */
function msgFor(ids, client, lang = 'he') {
  const ps = ids.map(i => props[i]).filter(Boolean);
  /* one property with a saved client message in this language: send that text as written */
  const cm = ps.length === 1 && ps[0].listing?.[lang === 'en' ? 'msgEn' : 'msgHe'];
  if (cm) {
    const hi = lang === 'en' ? (client?.name && !hasHeb(client.name) ? `Hello ${client.name.split(' ')[0]},` : 'Hello,') : (client?.name ? `שלום ${client.name.split(' ')[0]},` : 'שלום,');
    return `${hi}\n\n${cm}${ps[0].onSite ? '\n' + SITE + ps[0].id + (lang === 'en' ? '?lang=en' : '') : ''}`;
  }
  if (lang === 'en') {
    const hi = client?.name && !hasHeb(client.name) ? `Hello ${client.name.split(' ')[0]},\n` : 'Hello,\n';
    const body = ps.map((p, i) => `${ps.length > 1 ? (i + 1) + '. ' : ''}${p.site?.title_en || factsEn(p)}\n${[p.site?.title_en ? hoodEn(p.hood) : '', p.site?.title_en && p.rooms && p.rooms + ' rooms', sqmEn(p), priceEn(p.price)].filter(Boolean).join(' · ')}${p.exclusive ? ' · exclusive to KINGS' : ''}${p.onSite ? '\n' + SITE + p.id + '?lang=en' : ''}`).join('\n\n');
    return `${hi}${ps.length > 1 ? 'I have put together a few properties that may suit you:' : 'I wanted to share a property that may suit you:'}\n\n${body}\n\nI would be happy to arrange a viewing.\n${signOff('en')}`;
  }
  const hi = client?.name ? `שלום ${client.name.split(' ')[0]},\n` : 'שלום,\n';
  const body = ps.map((p, i) => `${ps.length > 1 ? (i + 1) + '. ' : ''}${p.title}\n${[p.hood, p.rooms && p.rooms + ' חדרים', sqmHe(p), money(p.price)].filter(Boolean).join(' · ')}${p.exclusive ? ' · בבלעדיות KINGS' : ''}${p.onSite ? '\n' + SITE + p.id : ''}`).join('\n\n');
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
  ${ids.length === 1 && navigator.share ? `<p class="note">"וואטסאפ עם התמונות" שולח את כל תמונות הנכס בשפה שנבחרה, עם הטקסט. אם הטקסט לא הופיע ליד התמונות – הוא כבר מועתק, מדביקים אותו בשיחה.</p>` : ''}
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${navigator.share ? `<button class="btn wa" data-a="shareImgs">${ic('cam')}${ids.length === 1 ? 'וואטסאפ עם התמונות והטקסט' : 'שיתוף עם תמונות'}</button>` : ''}<button class="btn ${navigator.share ? '' : 'wa'}" data-a="openWa">${ic('wa')}${navigator.share ? 'טקסט בלבד בוואטסאפ' : 'פתיחה בוואטסאפ'}</button><button class="btn" data-a="copyMsg">${ic('copy')}העתקה</button></div></div>`);
  const s = $('#sheet'); s.dataset.ids = ids.join(','); s.dataset.kind = 'office'; s.dataset.lang = 'he';
}

/* ---------- add / edit ---------- */
let draft = [];
function editSheet(id, prefill) {
  const p = id ? props[id] : { deal: 'מכירה', type: 'דירה', owner: me, status: 'פעיל', onSite: false, exclusive: false, co: [], ...(prefill || {}) };
  draft = (p.photos || []).map(s => ({ s }));
  const admin = isAdmin();
  sheet(`<div class="sh"><h2>${id ? 'עריכת נכס' : 'נכס חדש'}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  ${voiceBox('property')}
  ${id ? '' : `<div class="paste"><p><b>${ic('magic')} מילוי אוטומטי:</b> הדביקו כאן מודעה מוואטסאפ, והמערכת תמלא מחיר, חדרים, מ״ר ושכונה.</p><textarea id="pasteTxt" style="width:100%;min-height:80px;border:1px solid var(--line);border-radius:10px;padding:8px;background:var(--card);color:var(--ink)">${esc(prefill?.desc || '')}</textarea><button class="btn sm" style="margin-top:8px" data-a="autofill">מלא אוטומטית</button></div><br>`}
  <form class="form" id="pform">
   <label class="full">כותרת<input name="title" required value="${esc(p.title || '')}" placeholder="לדוגמה: 4 חדרים עם מרפסת סוכה ברחביה"></label>
   <label>עסקה<select name="deal">${['מכירה', 'השכרה'].map(x => `<option ${p.deal === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
   <label>סוג<select name="type">${TYPES.map(x => `<option ${p.type === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
   <label>שכונה<input name="hood" list="hoodList" value="${esc(p.hood || '')}"><datalist id="hoodList">${HOODS.map(h => `<option value="${h}">`).join('')}</datalist></label>
   <label>כתובת<input name="address" value="${esc(p.address || '')}"></label>
   <label>מחיר (₪)<input name="price" inputmode="numeric" value="${esc(p.price || '')}"></label>
   <label>חדרים<input name="rooms" inputmode="decimal" value="${esc(p.rooms || '')}"></label>
   <label>מ״ר בנוי<input name="sqm" inputmode="numeric" value="${esc(p.sqm || '')}"></label>
   <label>מ״ר חוץ <small>(מרפסות, גינה, גג)</small><input name="sqmOut" inputmode="numeric" value="${esc(p.sqmOut || '')}"></label>
   <label>קומה<input name="floor" inputmode="numeric" value="${esc(p.floor ?? '')}"></label>
   <label>סוכן אחראי<select name="owner" ${admin ? '' : 'disabled'}>${A.map(a => `<option value="${a.id}" ${p.owner === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
   <label>בלעדיות עד<input name="exclUntil" type="date" value="${esc(p.exclUntil || '')}"></label>
   <label class="chk"><input type="checkbox" name="exclusive" ${p.exclusive ? 'checked' : ''}>הנכס בבלעדיות של המשרד</label>
   <label class="chk"><input type="checkbox" name="onSite" ${p.onSite ? 'checked' : ''}>להציג באתר</label>
   <label class="chk full"><input type="checkbox" name="home" ${p.home !== false ? 'checked' : ''}>גם בעמוד הבית של האתר (רק כשהתמונה הראשונה יפה ואיכותית)</label>
   <fieldset class="full" style="border:1px solid var(--line);border-radius:10px;padding:10px"><legend style="font-size:13px;color:var(--mute)">סוכנים שותפים (יכולים לערוך)</legend><div style="display:flex;flex-wrap:wrap;gap:6px">${A.filter(a => a.id !== p.owner).map(a => `<label class="chip ${p.co?.includes(a.id) ? 'on' : ''}" style="display:inline-flex;align-items:center"><input type="checkbox" name="co" value="${a.id}" ${p.co?.includes(a.id) ? 'checked' : ''} hidden>${esc(a.name)}</label>`).join('')}</div></fieldset>
   <label class="full">תיאור<textarea name="desc">${esc(p.desc || '')}</textarea></label>
   <label class="full">נוסח לשליחה ללקוח – עברית <small>(אם ממלאים, הוא נשלח ב"שליחה ללקוח" במקום ההודעה האוטומטית)</small><textarea name="msgHe" rows="6">${esc(p.listing?.msgHe || '')}</textarea></label>
   <label class="full">נוסח לשליחה ללקוח – English<textarea name="msgEn" dir="ltr" rows="6">${esc(p.listing?.msgEn || '')}</textarea></label>
   ${portFields(p)}
   <label class="full vpriv" hidden>מידע פנימי מההקלטה – יישמר בפרטי בעל הנכס (לא מתפרסם)<textarea name="privNotes"></textarea></label>
   <div class="full"><div class="thumbs" id="thumbs"></div><label class="btn" style="margin-top:8px;width:fit-content">${ic('cam')}הוספת תמונות<input type="file" id="photoIn" accept="image/*" multiple hidden></label><p class="note">התמונה הראשונה היא תמונת השער באתר. לחיצה על ★ הופכת תמונה לתמונת השער. התמונות מוקטנות אוטומטית ונשמרות באחסון של המשרד.</p></div>
   <div class="full" style="display:flex;gap:8px"><button class="btn pri" type="submit">${id ? 'שמירה' : 'הוספת הנכס'}</button><button class="btn" type="button" data-a="close">ביטול</button></div>
  </form></div>`);
  const s = $('#sheet'); s.dataset.eid = id || ''; s.dataset.inbox = prefill?._inbox || ''; renderThumbs();
}
function renderThumbs() { const t = $('#thumbs'); if (t) t.innerHTML = draft.map((d, i) => `<div><img src="${esc(d.blobUrl || purl(d.s))}" alt=""><button type="button" data-rmph="${i}" aria-label="הסרה">×</button>${i ? `<button type="button" data-cover="${i}" aria-label="תמונת שער" title="לתמונת שער" style="inset-inline-end:auto;inset-inline-start:2px">★</button>` : '<span style="position:absolute;bottom:2px;inset-inline-start:2px;background:#be9a30;color:#fff;font-size:10px;padding:0 5px;border-radius:6px">שער</span>'}</div>`).join(''); }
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
/* a client's must-haves against an office property's details: a known "no" drops the property, an unknown costs a little.
   Market ads carry no such details, so they are not filtered by this. */
const MUST_TEST = {
  'מעלית': p => p.listing?.elevator, 'ממ״ד': p => p.listing?.mamad, 'מחסן': p => p.listing?.storage, 'מרפסת': p => p.listing?.balcony,
  'מרפסת סוכה': p => p.listing?.balcony === false ? false : p.listing?.sukkah,
  'חניה': p => p.listing?.parking == null || p.listing.parking === '' ? undefined : p.listing.parking !== '0',
  'דירת גן / קרקע': p => p.type === 'דירת גן' || p.floor === 0 ? true : p.floor != null && p.floor !== '' ? false : undefined,
  'קומה גבוהה': p => p.floor != null && p.floor !== '' ? +p.floor >= 4 : undefined,
  'משופצת': p => p.listing?.condition ? ['חדש מקבלן', 'חדש (עד 10 שנים)', 'משופץ'].includes(p.listing.condition) : undefined,
  'נגישות': p => p.floor === 0 || p.listing?.elevator === true ? true : p.listing?.elevator === false && +p.floor > 0 ? false : undefined,
};
function mustCheck(c, p) {
  const r = { fail: [], unknown: [] }; if (!p.listing) return r;
  for (const m of c.prefs?.must || []) { const t = MUST_TEST[m]; if (!t) continue; const v = t(p); if (v === false) r.fail.push(m); else if (v !== true) r.unknown.push(m); }
  return r;
}
function score(c, p) {
  if (!seeks(c)) return -1;
  if (c.deal && p.deal && p.deal !== c.deal) return -1; let s = 0;
  const mc = mustCheck(c, p); if (mc.fail.length) return -1; s -= mc.unknown.length * 5;
  if (c.hoods?.length) { if (c.hoods.some(h => near(h, p.hood))) s += 40; else return -1; } else s += 20;
  if (c.budget && p.price) { const r = p.price / c.budget; if (r > 1.08) return -1; s += r >= .75 ? 30 : 15; } else s += 10;
  if (c.rooms && p.rooms) { const d = +p.rooms - +c.rooms; if (d < -.5) return -1; s += d <= 1 ? 20 : 10; } else s += 8;
  if (c.type && p.type && c.type === p.type) s += 10; else if (!c.type) s += 5; return Math.max(0, Math.min(100, s));
}
const ranked = (c, list) => list.map(p => [score(c, p), p]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]);
const officeOpen = () => all().filter(p => p.status !== 'נמכר' && p.status !== 'מוקפא');
const matches = c => ranked(c, officeOpen()).map(x => x[1]);
function mini(p, s, own) {
  return `<div class="mrow" ${own ? `data-open="${esc(p.id)}"` : ''}>${own ? '' : `<input type="checkbox" class="mchk" data-mpick="${esc(p.id)}" ${msel.has(p.id) ? 'checked' : ''} aria-label="בחירה">`}<div class="grow"><b>${money(p.price)}</b>${!own && isNew(p, 7) ? ' <span class="b b-new">חדש</span>' : ''} <span class="ttl">${esc(p.title)}</span><div class="meta">${[p.hood, p.rooms && p.rooms + ' חד׳', sqmShort(p), own ? (ag(p.owner)?.name || '') : p.src].filter(Boolean).map(esc).join(' · ')}${p.exclusive ? ' · <span class="b b-ex">בלעדיות</span>' : ''}</div></div>${s !== '' ? `<span class="sc">${s}%</span>` : ''}${own ? '' : `<a class="btn sm" href="${esc(p.url)}" target="_blank" rel="noopener">למודעה</a>`}</div>`;
}
function clientDetail(id) {
  const c = clients[id]; if (!c) return; const office = ranked(c, officeOpen()); const mk = ranked(c, MKT).sort((a, b) => (isNew(b[1], 7) ? 1 : 0) - (isNew(a[1], 7) ? 1 : 0) || b[0] - a[0]);
  sheet(`<div class="sh"><h2>${esc(c.name)}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  <div class="meta">${[c.phone, 'סוכן: ' + (ag(c.agent)?.name || ''), c.source && 'מקור: ' + c.source, c.created && 'מאז ' + dmy(c.created), c.lastContact && 'שיחה אחרונה: ' + dmy(c.lastContact)].filter(Boolean).map(esc).join(' · ')}</div>
  <div style="display:flex;gap:8px;margin:12px 0;flex-wrap:wrap"><button class="btn sm" data-editcli="${esc(c.id)}">${ic('edit')}עריכה</button>${c.phone ? `<a class="btn sm" href="${wa(c.phone)}" target="_blank" rel="noopener">${ic('wa')}וואטסאפ ללקוח</a>` : ''}${readyFor(c).length ? `<button class="btn sm wa" data-rsend="${esc(c.id)}">${ic('wa')}${readyFor(c).length} נכסים מוכנים לשליחה</button>` : ''}</div>
  ${prefsBox(c)}
  ${activityBox(c.id)}
  ${shownBox(c.id)}
  <div class="box"><h3>מנכסי המשרד · ${office.length} מתאימים</h3>${office.slice(0, 12).map(([s, p]) => mini(p, s, true) + (mustCheck(c, p).unknown.length ? `<div class="meta" style="margin:-4px 0 8px">לא ידוע בנכס: ${esc(mustCheck(c, p).unknown.join(', '))}</div>` : '')).join('') || '<p class="note">אין כרגע נכס של המשרד שמתאים.</p>'}
   ${office.length ? `<button class="btn wa sm" style="margin-top:10px" data-sendmatch="${esc(c.id)}">${ic('wa')}שליחת ${Math.min(office.length, 8)} המתאימים ביותר ללקוח</button>` : ''}</div>
  ${mk.length ? `<details class="box"><summary><b>מהשוק – משרדים אחרים · ${mk.length} מתאימים</b></summary><p class="note">סמנו כמה ושלחו בהודעה אחת (בתיאום עם המשרד המפרסם).</p>${mk.slice(0, 20).map(([s, p]) => mini(p, s, false)).join('')}
   <button class="btn wa sm" style="margin-top:10px" data-a="msendSel" data-cid="${esc(c.id)}">${ic('wa')}שליחת המסומנים</button></details>` : ''}</div>`);
  $('#sheet').dataset.openCli = id;
  cliHistory(id);
}
function viewClients() {
  const mine = Object.values(clients).filter(c => c.agent === me || isAdmin());
  const cs = mine.filter(c => !CF.q || [c.name, c.phone, c.notes, (c.hoods || []).join(' ')].join(' ').includes(CF.q)).sort((a, b) => (b.created || '').localeCompare(a.created || ''));
  const phones = new Set(mine.map(c => String(c.phone || '').replace(/\D/g, '').slice(-9)));
  const fresh = MKT.filter(m => isNew(m, 7));
  const sign = SIGN.filter(s => !phones.has(String(s.client_phone || '').replace(/\D/g, '').slice(-9)));
  return `<div class="tools"><label class="search">${ic('search')}<input id="cq" type="search" placeholder="חיפוש לקוח: שם, טלפון, שכונה…" value="${esc(CF.q)}"></label><button class="btn imp" data-a="import">${ic('phone')}ייבוא</button><span class="wagrp"><button class="btn imp wab" data-a="waOpen" title="סנכרון לקוחות מהוואטסאפ">${ic('wa')}<span>וואטסאפ</span></button><button class="qh" data-a="waHelp" aria-label="איך עובד סנכרון הוואטסאפ?">?</button></span><button class="btn pri" data-a="addClient">${ic('plus')}<span>לקוח חדש</span></button></div>
  ${waPending() ? `<button class="strip gold" data-a="waReview"><span><b>${ic('wa')} אנשי קשר מהוואטסאפ</b> מחכים לבדיקה – את/ה מאשר/ת מי לקוח</span><span>›</span></button>` : ''}
  ${mine.filter(c => c.agent === me).length < 5 ? `<button class="strip gold" data-a="import"><span><b>ייבוא הלקוחות שלי</b> מאנשי הקשר בטלפון – המערכת מציעה, את/ה מאשר/ת</span><span>›</span></button>` : ''}
  ${sign.length ? `<details class="strip-d"><summary><span><b>${sign.length}</b> מתעניינים מאפליקציית ההחתמות עוד לא ברשימה</span><span class="chev">›</span></summary><div class="rows">
   ${sign.slice(0, 60).map((s, i) => `<div class="mrow"><div class="grow"><b>${esc(s.client_name)}</b> <span class="meta">${esc(dmy(s.created_at))}${isAdmin() ? ' · ' + esc(s.agent) : ''}</span><div class="meta">${[s.addr, s.prop_price && money(s.prop_price)].filter(Boolean).map(esc).join(' · ')}</div></div><button class="btn sm" data-signadd="${i}">${ic('plus')}הוספה</button></div>`).join('')}</div></details>` : ''}
  <p class="count">${cs.length} לקוחות${isAdmin() ? ' · של כל הסוכנים' : ''}</p>
  ${cs.length ? `<div class="list">${cs.map(c => { const m = matches(c); return `<div class="lc" data-cli="${esc(c.id)}"><span class="av" style="background:${avColor(c.id)};width:42px;height:42px">${esc(initials(c.name))}</span><div class="grow">
   <b>${esc(c.name)}</b> <span class="meta">· ${esc(ag(c.agent)?.name || '')}</span>
   <div class="meta">${[rolesTxt(c), c.budget && 'עד ' + money(c.budget), c.rooms && c.rooms + '+ חד׳', (c.hoods || []).join(', ')].filter(Boolean).map(esc).join(' · ')}</div>
   ${c.notes ? `<div class="txt">${esc(c.notes)}</div>` : ''}
   <div class="meta"><span class="matchn">${m.length} מהמשרד · ${ranked(c, MKT).length} מהשוק${(() => { const n = ranked(c, fresh).length; return n ? ` · <b class="b b-new">${n} חדשים השבוע</b>` : ''; })()}</span></div></div></div>`; }).join('')}</div>`
    : '<div class="empty">עוד אין לקוחות. הוסיפו לקוח עם תקציב, שכונות וחדרים, והמערכת תציג נכסים מתאימים מהמשרד ומהשוק.</div>'}
`;
}
/* ---------- import my clients from phone contacts ----------
   WhatsApp chats can't be read by any outside app, so the sources are the phone's contacts:
   a contacts file (vCard/CSV, scanned in full) or the phone's contact picker (Android Chrome).
   Everything is parsed on the device; only contacts the agent approves are saved. */
const IMP = { all: [], list: [], i: 0, added: 0, skipped: 0, q: '', mode: 'sug' };
const KW = ['קונה', 'קונים', 'קנייה', 'לקנות', 'מוכר', 'מוכרת', 'מוכרים', 'למכור', 'שוכר', 'שוכרת', 'שוכרים', 'משכיר', 'משכירה', 'לשכור', 'שכירות', 'להשכרה', 'למכירה', 'משקיע', 'משקיעה', 'השקעה', 'לקוח', 'לקוחה', 'דירה', 'דירת', 'דירות', 'נכס', 'חדרים', 'חד׳', "חד'", 'מיליון', 'מליון', 'תקציב', 'נדל"ן', 'נדל״ן', 'נדלן', 'פנטהאוז', 'דופלקס', 'וילה', "קוטג'", 'מגרש', 'בית פרטי', 'דירת גן', 'עולה', 'עולים', 'מחו"ל', 'ממריקה', 'מצרפת'];
const KW_EN = /\b(buyer|buying|seller|selling|client|investor|apartment|apt|rent|renter|tenant|landlord|property|real ?estate|olim|penthouse)\b/gi;
const BROKER = /מתווך|מתווכת|תיווך|realtor|broker|רי.?מקס|re\/?max|אנגלו סכסון|anglo saxon|century ?21/i;
const ROLE = [['מוכר', /מוכר|למכור|seller|selling/i], ['משכיר', /משכיר|landlord/i], ['שוכר', /שוכר|לשכור|renter|tenant/i], ['משקיע', /משקיע|השקעה|investor/i], ['קונה', /קונה|קונים|לקנות|buyer|buying/i]];
const telKey = p => String(p || '').replace(/\D/g, '').slice(-9);
const telNice = p => { let d = String(p || '').replace(/[^\d+]/g, ''); if (d.startsWith('+972')) d = '0' + d.slice(4); else if (d.startsWith('972') && d.length >= 12) d = '0' + d.slice(3); return d.replace(/^\+/, '+'); };
function scoreContact(c) {
  const t = [c.name, c.org, c.title, c.note, c.cats].filter(Boolean).join(' · ');
  const hits = new Set();
  for (const k of KW) if (t.includes(k)) hits.add(k);
  for (const m of t.matchAll(KW_EN)) hits.add(m[0].toLowerCase());
  for (const h of HOODS) if (t.includes(h)) hits.add(h);
  if (/\d(?:[.,]5)?\s*(?:חד|ח['׳]|rooms?\b)/i.test(t)) hits.add('חדרים');
  if (/\d+(?:[.,]\d+)?\s*(?:מיליון|מליון|מ['׳](?=\s|$)|M\b|mil)/i.test(t)) hits.add('מיליון');
  const broker = BROKER.test(t);
  return { ...c, text: t, hits: [...hits], score: broker ? 0 : hits.size, broker };
}
function guessFields(c) {
  const t = c.text, o = { hoods: HOODS.filter(h => t.includes(h)).slice(0, 4) };
  let m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:מיליון|מליון|מ['׳](?=\s|$)|M\b|mil)/i); if (m) o.budget = Math.round(parseFloat(m[1].replace(',', '.')) * 1e6);
  else { m = t.match(/(\d{1,3}(?:,\d{3}){2,})/); if (m) o.budget = +m[1].replace(/,/g, ''); }
  m = t.match(/(\d(?:[.,]5)?)\s*(?:חד|ח['׳]|rooms?\b)/i); if (m) o.rooms = m[1].replace(',', '.');
  o.deal = /שוכר|לשכור|שכירות|להשכרה|renter|tenant|\brent\b/i.test(t) ? 'השכרה' : 'מכירה';
  o.role = (ROLE.find(([, re]) => re.test(t)) || [])[0] || '';
  const RM = { 'קונה': 'לקנות', 'משקיע': 'לקנות', 'מוכר': 'למכור', 'שוכר': 'לשכור', 'משכיר': 'להשכיר' };
  o.roles = [...new Set(ROLE.filter(([, re]) => re.test(t)).map(([k]) => RM[k]))]; if (!o.roles.length) o.roles = [o.deal === 'השכרה' ? 'לשכור' : 'לקנות'];
  for (const x of TYPES.slice(1)) if (t.includes(x)) { o.type = x; break; }
  // "משה קונה 4 חד רחביה" → "משה"; keep the full contact name if nothing would remain
  let n = c.name; for (const k of [...KW, ...HOODS]) n = n.split(k).join(' ');
  n = n.replace(KW_EN, ' ').replace(/\d+(?:[.,]\d+)?\s*(?:חד['׳]?|ח['׳]|מ['׳]|M\b|mil\w*)?/gi, ' ').replace(/[-–|/\\(),.]+/g, ' ').replace(/\s+/g, ' ').trim();
  o.name = n.length >= 2 ? n : c.name;
  return o;
}
function unfoldVcf(txt) { return txt.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').replace(/=\n/g, ''); }
function qpDecode(v) { try { return decodeURIComponent(v.replace(/=([0-9A-F]{2})/gi, '%$1')); } catch (_) { return v; } }
function parseVcf(txt) {
  const out = [];
  for (const card of unfoldVcf(txt).split(/BEGIN:VCARD/i).slice(1)) {
    const c = { name: '', tels: [], org: '', title: '', note: '', cats: '' }; let n = '';
    for (const line of card.split('\n')) {
      const i = line.indexOf(':'); if (i < 0) continue;
      const head = line.slice(0, i), key = head.split(';')[0].replace(/^item\d+\./i, '').toUpperCase();
      let v = line.slice(i + 1).trim(); if (/QUOTED-PRINTABLE/i.test(head)) v = qpDecode(v);
      v = v.replace(/\\n/gi, ' ').replace(/\\([,;:\\])/g, '$1');
      if (key === 'FN') c.name = v; else if (key === 'N') n = v.split(';').slice(0, 3).reverse().filter(Boolean).join(' ');
      else if (key === 'TEL') c.tels.push(v); else if (key === 'ORG') c.org = v.replace(/;/g, ' ').trim();
      else if (key === 'TITLE') c.title = v; else if (key === 'NOTE') c.note = v; else if (key === 'CATEGORIES') c.cats = v;
    }
    c.name = (c.name || n || c.org || '').trim(); out.push(c);
  }
  return out;
}
function parseCsv(txt) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"' && txt[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; } else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const h = (rows.shift() || []).map(x => x.trim().toLowerCase());
  const col = re => h.map((x, i) => re.test(x) ? i : -1).filter(i => i >= 0);
  const nm = col(/^(name|full name|display name|שם)$/), first = col(/first name|given name|שם פרטי/), last = col(/last name|family name|שם משפחה/);
  const tel = col(/phone.*value|^phone|mobile|טלפון|נייד/), note = col(/^notes?$|הערות/), org = col(/organization.*name|company|^organi[sz]ation|חברה/), cats = col(/labels|group membership|תוויות/);
  const g = (r, is) => is.map(i => r[i] || '').filter(Boolean).join(' ').trim();
  return rows.filter(r => r.some(Boolean)).map(r => ({ name: g(r, nm) || [g(r, first), g(r, last)].filter(Boolean).join(' '), tels: tel.flatMap(i => String(r[i] || '').split(':::')).map(s => s.trim()).filter(Boolean), org: g(r, org), title: '', note: g(r, note), cats: g(r, cats).replace(/\* ?myContacts|:::/g, ' ') }));
}
function loadContacts(list, picked = false, wa = false) {
  const have = new Set(Object.values(clients).map(c => telKey(c.phone)).filter(Boolean)); const seen = new Set();
  let dup = 0, nophone = 0;
  IMP.all = [];
  for (const c of list) {
    const tel = (c.tels || []).find(x => telKey(x).length >= 9); if (!tel) { nophone++; continue; }
    const k = telKey(tel); if (seen.has(k)) continue; seen.add(k);
    if (have.has(k)) { dup++; continue; }
    IMP.all.push(scoreContact({ ...c, name: c.name || telNice(tel), tel: telNice(tel), recent: !!c.last && Date.now() - Date.parse(c.last) < 90 * 864e5 }));
  }
  IMP.all.sort(wa ? (a, b) => (b.ai?.client ? 1 : 0) - (a.ai?.client ? 1 : 0) || b.score - a.score || String(b.last || '').localeCompare(String(a.last || '')) : (a, b) => b.score - a.score || a.name.localeCompare(b.name, 'he'));
  Object.assign(IMP, { mode: picked ? 'all' : 'sug', i: 0, added: 0, skipped: 0, q: '', dup, nophone, picked, wa });
  IMP.list = picked ? IMP.all : IMP.all.filter(c => c.ai ? c.ai.client : (c.score > 0 || (wa && c.recent)));
  importOverview();
}
function importSheet() {
  const picker = 'contacts' in navigator && 'select' in (navigator.contacts || {});
  sheet(`<div class="sh"><h2>ייבוא הלקוחות שלי</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  <p class="note" style="margin-top:0">אנשי הקשר נסרקים רק בטלפון שלך. המערכת מציעה את מי שנראה כמו לקוח (לפי מילים כמו קונה, מוכר, דירה, חד׳, מיליון, שם של שכונה), ואת/ה מאשר/ת אחד־אחד. רק מי שאושר נשמר ב-CRM.</p>
  <label class="btn pri" style="width:100%;justify-content:center;margin:6px 0 4px">📷 צילום רשימה / מספר טלפון<input type="file" id="impShot" accept="image/*" hidden></label>
  <p class="note" style="margin:0 0 8px">מצלמים דף לקוחות, מחברת, כרטיס ביקור או צילום מסך – המערכת קוראת את השמות והמספרים, ואת/ה מאשר/ת אחד־אחד מי נכנס ללקוחות שלך.</p>
  <label class="btn" style="width:100%;justify-content:center;margin:6px 0 4px">${ic('plus')}העלאת קובץ אנשי קשר<input type="file" id="impFile" accept=".vcf,.vcard,.csv,text/vcard,text/x-vcard,text/csv" hidden></label>
  <details class="box" style="margin-top:8px"><summary><b>איך מוציאים קובץ אנשי קשר?</b></summary>
   <p><b>אייפון:</b> אפליקציית אנשי הקשר ← "רשימות" (למעלה) ← לחיצה ארוכה על "כל אנשי הקשר" ← ייצוא ← שמירה בקבצים. אחר כך כאן: "העלאת קובץ" ובחירת הקובץ.</p>
   <p><b>אנדרואיד:</b> אפליקציית אנשי הקשר ← תיקון וניהול (בסמסונג: ניהול אנשי קשר) ← ייצוא לקובץ / לאחסון הטלפון.</p>
   <p><b>Google Contacts במחשב:</b> contacts.google.com ← ייצוא ← vCard או CSV.</p></details>
  ${picker ? `<button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-a="impPick">${ic('phone')}בחירה ידנית מאנשי הקשר בטלפון</button><p class="note">נפתחת רשימת אנשי הקשר של הטלפון: אפשר לחפש בה (למשל "קונה") ולסמן כמה בבת אחת.</p>` : ''}
  <div class="wabox"><button class="btn" style="flex:1;justify-content:center" data-a="waOpen">${ic('wa')}סנכרון מהוואטסאפ שלי</button><button class="qh" data-a="waHelp" aria-label="איך זה עובד?">?</button></div>
  </div>`);
}
function importOverview() {
  const n = IMP.list.length, all = IMP.all.length;
  const extra = [IMP.dup && `${IMP.dup} כבר ב-CRM`, IMP.nophone && `${IMP.nophone} בלי טלפון`].filter(Boolean).join(' · ');
  sheet(`<div class="sh"><h2>ייבוא הלקוחות שלי</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  ${IMP.picked ? `<p><b>${n}</b> אנשי קשר נבחרו.</p>` : IMP.wa ? `<p style="margin-top:0"><b>${all}</b> אנשי קשר חדשים מהוואטסאפ · <b>${n}</b> מוצעים${IMP.all.some(c => c.ai) ? ` · 🤖 ${IMP.all.filter(c => c.ai?.client).length} זוהו מהשיחות כלקוחות` : ''}</p><p class="note">${IMP.all.some(c => c.ai) ? 'לקוחות שה-AI זיהה מהשיחות מופיעים ראשונים, עם הפרטים כבר ממולאים (בצהוב) – רק לבדוק ולאשר. ' : ''}מוצעים גם: מי שבשם שלו יש מילה כמו קונה, דירה או שכונה, ומי שדיברת איתו ב-3 החודשים האחרונים. את השאר אפשר לחפש למטה.</p>` : `<p style="margin-top:0"><b>${all}</b> אנשי קשר בקובץ · <b>${n}</b> נראים כמו לקוחות</p>`}
  ${extra ? `<p class="note">${extra} – לא יוצגו.</p>` : ''}
  ${n ? `<button class="btn pri" style="width:100%;justify-content:center" data-a="impGo">לעבור עליהם אחד־אחד</button>` : `<p class="note">לא נמצא איש קשר עם מילים שמרמזות על לקוח. אפשר לחפש למטה בכל אנשי הקשר.</p>`}
  ${IMP.wa ? `<p class="note">${ic('wa')} מחובר לוואטסאפ · <button class="lnk" data-a="waManage">הגדרות וניתוק</button></p>` : ''}
  ${IMP.picked ? '' : `<section class="sec" style="margin-top:18px"><h3>חיפוש בכל אנשי הקשר</h3><label class="search">${ic('search')}<input id="impQ" type="search" placeholder="שם, טלפון, מילה…" value="${esc(IMP.q)}"></label><div class="rows" id="impRes" style="margin-top:8px">${impResults()}</div></section>`}</div>`);
}
function impResults() {
  const q = IMP.q.trim(); if (!q) return '<p class="note" style="padding:4px 0">הקלידו כדי למצוא איש קשר שלא הוצע.</p>';
  const r = IMP.all.filter(c => (c.text + ' ' + c.tel).includes(q) || telKey(c.tel).includes(q.replace(/\D/g, '') || '#')).slice(0, 30);
  return r.map(c => `<div class="mrow" data-impone="${esc(c.tel)}" style="cursor:pointer"><div class="grow"><b>${esc(c.name)}</b><div class="meta" dir="ltr" style="text-align:right">${esc(c.tel)}</div></div>${c.done ? `<span class="meta">${c.done === 'add' ? 'נוסף ✓' : 'דולג'}</span>` : '<span class="chev">›</span>'}</div>`).join('') || '<p class="note" style="padding:4px 0">לא נמצא.</p>';
}
/* what the AI read from the WhatsApp chat goes into the card; the agent only checks and approves */
function impPre(c, g) {
  const a = c.ai || {};
  return { name: g.name, phone: c.tel, deal: g.deal, roles: a.roles?.length ? a.roles : g.roles, budget: a.budget || g.budget, rooms: a.rooms || g.rooms, type: a.type || g.type,
    hoods: [...new Set([...(a.hoods || []), ...g.hoods])], agent: me, lastContact: c.last || null,
    prefs: { must: a.must || [], avoid: a.avoid || '', when: a.when || '', finance: a.finance || '', sell: a.sell || null, roles: a.roles?.length ? a.roles : g.roles },
    notes: [a.summary && `מהשיחה: ${a.summary}`, g.role && `תפקיד: ${g.role}`, c.wa ? '' : c.note].filter(Boolean).join(' · ') };
}
function aiMark(form, a) {
  const on = (n, v) => { if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) form.elements[n]?.classList?.add('vfill'); };
  on('budget', a.budget); on('rooms', a.rooms); on('type', a.type); on('avoid', a.avoid); on('when', a.when); on('finance', a.finance); on('notes', a.summary);
  for (const k of ['hood', 'addr', 'type', 'rooms', 'sqm', 'floor', 'price', 'desc']) on('s_' + k, a.sell?.[k]);
}
function impCard() {
  while (IMP.i < IMP.list.length && IMP.list[IMP.i].done) IMP.i++;
  const c = IMP.list[IMP.i];
  if (!c) return sheet(`<div class="sh"><h2>סיימת ✓</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb"><p style="margin-top:0"><b>${IMP.added}</b> לקוחות נוספו${IMP.skipped ? ` · ${IMP.skipped} דולגו` : ''}.</p>
   <p class="note">הלקוחות החדשים יופיעו בלשונית "היום" תחת "מחכים לקשר" ו"נכסים מוכנים לשליחה" כשיש להם התאמות.</p>
   <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" data-a="close">סגירה</button>${IMP.picked ? '' : '<button class="btn" data-a="impOver">חיפוש בשאר אנשי הקשר</button>'}</div></div>`);
  const g = guessFields(c); const hl = s => esc(s).replace(new RegExp(c.hits.map(h => esc(h).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '$^', 'gi'), m => `<mark>${m}</mark>`);
  const left = IMP.list.slice(IMP.i).filter(x => !x.done).length;
  sheet(`<div class="sh"><h2>${IMP.i + 1} מתוך ${IMP.list.length}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  <div class="impc"><div class="meta">באנשי הקשר: <b style="color:var(--ink)">${hl(c.name)}</b></div>
   ${[c.org, c.title, c.note, c.cats].filter(Boolean).map(x => `<div class="meta">${hl(x)}</div>`).join('')}
   ${c.broker || c.ai?.who === 'מתווך' ? '<p class="late" style="margin:6px 0 0">נראה כמו מתווך ולא לקוח</p>' : ''}</div>
  <form class="form" id="impform">
   ${cliFields(impPre(c, g))}
   <div class="full impbar"><button class="btn pri" type="submit">${ic('check')}הוספה כלקוח</button><button class="btn" type="button" data-a="impSkip">לא לקוח</button>${IMP.i ? '<button class="btn q" type="button" data-a="impBack">הקודם</button>' : ''}</div>
  </form><p class="note" style="text-align:center">נשארו ${left} · <button class="lnk" data-a="impStop">לסיים כאן</button></p></div>`);
  rolesSync($('#impform')); if (c.ai) aiMark($('#impform'), c.ai);
  $('#sheet').dataset.imptel = c.tel;
}
async function impSave(f) {
  const c = IMP.list[IMP.i];
  const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const { row, lastc } = cliRow(f, id, null, c?.wa ? 'וואטסאפ' : 'אנשי קשר');
  const { data, error } = await sb.from('crm_clients').upsert(row).select().single(); if (error) throw error;
  clients[id] = fromCli(data);
  if (lastc) await setLastContact(id, lastc, c?.wa && lastc === isoDay(c.last) ? 'wachat' : 'contact', c?.wa && lastc === isoDay(c.last) ? 'לפי הוואטסאפ' : '').catch(e => fail(e, 'תאריך השיחה לא נשמר'));
  c.done = 'add'; waMark(c, 'added'); IMP.added++; IMP.i++; impCard(); toast(`${row.name} נוסף/ה`);
}
/* ---------- WhatsApp sync ----------
   The agent links their WhatsApp once with a pairing code (Linked devices → link with phone number) to the bridge
   service on the office Mac (tools/wa-bridge). From then on one button pulls names, numbers and the date of the last
   chat – never message content – into wa_contacts, and they go through the same one-by-one approval as a contacts file.
   Management can press "sync" for an agent only if the agent allowed it; the contacts still come back to the agent. */
const WA = { st: null, poll: null, phase: '', job: null, t0: 0 };
const waMine = () => (WA.st?.links || []).find(l => l.agent_key === me);
const waStop = () => { clearInterval(WA.poll); WA.poll = null; WA.phase = ''; };
const waPending = () => { const l = waMine(); return !!(l && l.status === 'linked' && l.last_sync_at && (!l.reviewed_at || l.last_sync_at > l.reviewed_at)); };
const waX = '<button class="x" data-a="close" aria-label="סגירה">×</button>';
async function waLoad() { const { data, error } = await sb.rpc('wa_status'); if (error) throw error; WA.st = data || {}; return WA.st; }
function waMark(c, state) { if (c?.wa) sb.from('wa_contacts').update({ state }).eq('agent_key', me).eq('phone', c.wa).then(() => { }); }
function waHelp() {
  sheet(`<div class="sh"><h2>סנכרון לקוחות מהוואטסאפ</h2>${waX}</div><div class="sb">
  <p style="margin-top:0">מביא את הלקוחות מהוואטסאפ שלך, ואת/ה רק מאשר/ת מי נכנס.</p>
  <h3 style="margin:14px 0 6px">חיבור ראשון – פעם אחת, כדקה</h3>
  <ol class="wasteps"><li>לוחצים על <b>${ic('wa')} וואטסאפ</b> ובודקים שהמספר שלך נכון.</li>
   <li>מופיע <b>קוד של 8 תווים</b>.</li>
   <li>בטלפון: וואטסאפ ← <b>הגדרות</b> (באנדרואיד: <b>⋮</b> למעלה) ← <b>מכשירים מקושרים</b> ← <b>קישור מכשיר</b>.</li>
   <li>כשנפתחת המצלמה – למטה: <b>"קישור באמצעות מספר טלפון"</b>, ומקלידים את הקוד.</li>
   <li>תוך דקה–שתיים אנשי הקשר מגיעים, ועוברים עליהם אחד־אחד: "הוספה כלקוח" או "לא לקוח".</li></ol>
  <h3 style="margin:14px 0 6px">מעכשיו</h3>
  <p>לחיצה על <b>וואטסאפ</b> מביאה את מי שנוסף מאז. מי שכבר הוספת או סימנת "לא לקוח" לא יוצע שוב.</p>
  <h3 style="margin:14px 0 6px">טוב לדעת</h3>
  <ul class="wasteps"><li>ברשימת המכשירים המקושרים זה מופיע כמחשב Mac. הטלפון ממשיך לקבל התראות כרגיל.</li>
   <li>אפשר לנתק בכל רגע: כאן ב"הגדרות וניתוק", או בטלפון ← מכשירים מקושרים ← התנתקות.</li>
   <li>אם הטלפון לא מתחבר לאינטרנט 14 יום, וואטסאפ מנתק לבד – פשוט מחברים שוב.</li>
   <li>לכל וואטסאפ יש עד 4 מכשירים מקושרים. אם כבר יש 4, צריך לנתק אחד.</li></ul></div>`);
}
async function waOpen() {
  waStop();
  try { await waLoad(); } catch (e) { return fail(e, 'אין חיבור לשרת'); }
  if (!WA.st.bridge_ok) return sheet(`<div class="sh"><h2>הסנכרון לא זמין כרגע</h2>${waX}</div><div class="sb"><p style="margin-top:0">השירות במחשב המשרד לא מחובר כרגע${WA.st.bridge_beat ? ` (נראה לאחרונה ${esc(new Date(WA.st.bridge_beat).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }))})` : ''}.</p>
   <p class="note">${isAdmin() ? 'לבדוק שהמחשב הישן דלוק, מחובר לחשמל ולאינטרנט, והמכסה שלו פתוח. אחרי שהוא חוזר זה מתחבר לבד תוך דקה.' : 'נסו שוב מאוחר יותר, או עדכנו את רן.'}</p></div>`);
  const l = waMine();
  if (l?.status === 'linked') return waSync(false);
  if (l?.status === 'pairing' && (l.pairing_code || Date.now() - Date.parse(l.updated_at) < 90e3)) { WA.phase = 'code'; return waCode(); }
  waLinkForm();
}
function waLinkForm() {
  const l = waMine();
  const ph = l?.phone ? '+' + l.phone : (ag(me)?.phone || '');
  sheet(`<div class="sh"><h2>חיבור הוואטסאפ שלך</h2>${waX}</div><div class="sb">
  ${l?.status === 'error' && l.error ? `<p class="late" style="margin-top:0">${esc(l.error)}</p>` : ''}
  <p class="note" style="margin-top:0">פעם אחת, כדקה. אחרי זה לחיצה אחת מביאה את הלקוחות מהוואטסאפ.</p>
  <form class="form" id="waform">
   <label class="full">מספר הוואטסאפ שלך<input name="phone" type="tel" dir="ltr" required value="${esc(telNice(ph))}"></label>
   <div class="full"><button class="btn pri" type="submit" style="width:100%;justify-content:center">קבלת קוד חיבור</button></div>
  </form><p class="note"><button class="lnk" data-a="waHelp">איך זה עובד?</button></p></div>`);
}
async function waPair(f) {
  const d = Object.fromEntries(new FormData(f));
  const { error } = await sb.rpc('wa_request', { p_kind: 'pair', p_phone: d.phone, p_allow_admin: true });
  if (error) throw error;
  await waLoad(); WA.phase = 'code'; WA.t0 = Date.now(); WA.slow = false; waCode();
}
function waCode() {
  const code = waMine()?.pairing_code;
  WA.shown = code || '';
  sheet(`<div class="sh"><h2>קוד החיבור</h2>${waX}</div><div class="sb">
  ${code ? `<div class="wacode" dir="ltr">${esc(code)}</div><button class="btn" data-a="waCopy" style="width:100%;justify-content:center;margin-bottom:10px">${ic('copy')}העתקת הקוד</button>`
      : `<p class="wawait">מכין קוד חיבור… (עד חצי דקה)</p>`}
  <ol class="wasteps"><li>בטלפון: וואטסאפ ← <b>הגדרות</b> (באנדרואיד: <b>⋮</b> למעלה)</li>
   <li><b>מכשירים מקושרים</b> ← <b>קישור מכשיר</b></li>
   <li>כשנפתחת המצלמה – למטה: <b>"קישור באמצעות מספר טלפון"</b></li>
   <li>מקלידים את הקוד ${code ? 'שלמעלה' : 'שיופיע כאן'}</li></ol>
  <p class="note">הקוד מתחלף מדי כמה דקות – תמיד מקלידים את מה שמופיע כאן עכשיו. המסך מתעדכן לבד כשהחיבור מצליח.</p>
  <p class="note"><button class="lnk" data-a="waRelink">לא עובד? להתחיל מחדש</button></p></div>`);
  WA.poll ||= setInterval(waTick, 2500);
}
async function waSync(fresh) {
  const { data, error } = await sb.rpc('wa_request', { p_kind: 'sync' }); if (error) throw error;
  WA.phase = 'sync'; WA.job = data?.job; WA.t0 = Date.now();
  sheet(`<div class="sh"><h2>מסנכרן מהוואטסאפ</h2>${waX}</div><div class="sb"><p class="wawait">${fresh ? 'הוואטסאפ חובר ✓<br>אוסף את אנשי הקשר והשיחות – בפעם הראשונה זה יכול לקחת עד 2 דקות.' : 'מביא את אנשי הקשר העדכניים…'}</p>
  <p class="note">אפשר לסגור את החלון – כשזה יסתיים יופיע בלשונית "לקוחות" פס "אנשי קשר מהוואטסאפ מחכים לבדיקה".</p></div>`);
  WA.poll ||= setInterval(waTick, 2500);
}
async function waTick() {
  if (!$('#ov').classList.contains('on') && WA.phase !== 'sync') return waStop();
  try { await waLoad(); } catch (_) { return; }
  const l = waMine();
  if (WA.phase === 'code') {
    if (l?.status === 'linked') { waStop(); toast('הוואטסאפ חובר ✓'); return waSync(true); }
    if (l?.status === 'error' || l?.status === 'unlinked') { waStop(); return waLinkForm(); }
    if ((l?.pairing_code || '') !== WA.shown && $('#ov').classList.contains('on')) waCode();
    else if (!l?.pairing_code && Date.now() - WA.t0 > 75e3 && !WA.slow && $('#ov').classList.contains('on')) { WA.slow = true; $('.wawait') && ($('.wawait').innerHTML = 'לוקח יותר מהרגיל… אפשר לחכות עוד רגע, או ללחוץ למטה "להתחיל מחדש".'); }
  } else if (WA.phase === 'sync') {
    const j = (WA.st.jobs || []).find(x => x.id === WA.job);
    if (j?.status === 'done') { waStop(); render(); if ($('#ov').classList.contains('on')) return waReview(); toast('אנשי הקשר מהוואטסאפ מוכנים לבדיקה'); return; }
    if (j?.status === 'error' || Date.now() - WA.t0 > 4 * 60e3) {
      waStop(); if (!$('#ov').classList.contains('on')) return;
      sheet(`<div class="sh"><h2>הסנכרון לא הצליח</h2>${waX}</div><div class="sb"><p style="margin-top:0">${esc(j?.result?.msg || 'לא התקבלה תשובה מהמחשב במשרד.')}</p><button class="btn pri" data-a="waOpen">לנסות שוב</button></div>`);
    }
  }
}
async function waReview() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('wa_contacts').select('phone,name,push_name,last_chat_at,ai').eq('agent_key', me).eq('state', 'new').order('phone').range(from, from + 999);
    if (error) throw error; rows.push(...data); if (data.length < 1000) break;
  }
  sb.rpc('wa_request', { p_kind: 'reviewed' }).then(() => waLoad().then(() => tab === 'clients' && render())).catch(() => { });
  if (!rows.length) return sheet(`<div class="sh"><h2>אין אנשי קשר חדשים</h2>${waX}</div><div class="sb"><p style="margin-top:0">כל אנשי הקשר מהוואטסאפ כבר עברו בדיקה. כשיתווספו חדשים – לוחצים שוב על "וואטסאפ".</p><p class="note"><button class="lnk" data-a="waManage">הגדרות וניתוק</button></p></div>`);
  loadContacts(rows.map(r => ({ name: r.name || r.push_name || '', tels: ['+' + r.phone], ai: r.ai || null, org: r.ai?.summary ? '🤖 ' + r.ai.summary : '', title: r.push_name && r.name && r.push_name !== r.name ? 'השם בוואטסאפ: ' + r.push_name : '', note: r.last_chat_at ? 'שיחה אחרונה בוואטסאפ: ' + dmy(r.last_chat_at) : '', cats: '', last: r.last_chat_at, wa: r.phone })), false, true);
}
/* followed WhatsApp groups: Kings group = office (only an agent's explicitly exclusive post reaches the inbox, the rest
   goes to the market); big real-estate groups = market; the rest are not read */
function waGroupsBox() {
  if (!WA.groups) return '';
  const G = [...WA.groups].sort((a, b) => (a.role === 'off') - (b.role === 'off') || (b.archived - a.archived) || (b.size || 0) - (a.size || 0));
  const on = G.filter(g => g.role !== 'off').length;
  const row = g => `<div class="mrow"><div class="grow"><b>${esc(g.name || 'קבוצה')}</b><div class="meta">${[g.size && g.size + ' משתתפים', g.archived && 'בארכיון', g.posts && g.posts + ' מודעות נקלטו'].filter(Boolean).join(' · ')}</div></div>
    <select data-wagroup="${esc(g.jid)}" style="max-width:130px">${[['office', 'קבוצת המשרד'], ['market', 'לשוק'], ['off', 'לא לעקוב']].map(([v, l]) => `<option value="${v}" ${g.role === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
  return `<details class="box" style="margin:10px 0"><summary><b>קבוצות וואטסאפ</b> · ${on} במעקב מתוך ${G.length}</summary>
   <p class="note">קבוצת המשרד: רק מודעה של סוכן מהמשרד שכתוב בה במפורש "בלעדיות" נכנסת ל"נכסים שהתקבלו" לאישורך – כל השאר הולך ל"שוק". קבוצות "לשוק": כל מודעה נכנסת ל"שוק".</p>
   <div class="rows">${G.slice(0, 120).map(row).join('')}</div></details>`;
}
async function waManage() {
  waStop(); await waLoad().catch(() => { });
  if (isAdmin()) {
    const [u, g] = await Promise.all([sb.rpc('wa_ai_usage'), sb.from('wa_groups').select('jid,name,size,archived,role,posts,last_post_at').order('size', { ascending: false }).limit(500)]);
    WA.ai = u.data || null; WA.groups = g.error ? null : g.data;
  }
  const l = waMine(), others = (WA.st.links || []).filter(x => x.agent_key !== me);
  const when = d => d ? new Date(d).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : '—';
  const stHe = { linked: 'מחובר', pairing: 'בתהליך חיבור', unlinking: 'מתנתק', unlinked: 'לא מחובר', error: 'שגיאה', new: 'לא מחובר' };
  sheet(`<div class="sh"><h2>וואטסאפ – הגדרות</h2>${waX}</div><div class="sb">
  ${l && l.status === 'linked' ? `<p style="margin-top:0">${ic('wa')} מחובר: <b dir="ltr">${esc(telNice('+' + l.phone))}</b><br><span class="meta">סנכרון אחרון: ${when(l.last_sync_at)} · ${l.contacts_n || 0} אנשי קשר</span></p>
   <button class="btn" style="margin-top:12px" data-a="waUnlink">ניתוק הוואטסאפ מהמערכת</button>`
      : `<p style="margin-top:0">הוואטסאפ שלך לא מחובר.</p><button class="btn pri" data-a="waOpen">${ic('wa')}חיבור</button>`}
  ${isAdmin() ? `<section class="sec" style="margin-top:20px"><h3>סוכנים</h3><p class="note">${WA.st.bridge_ok ? '🟢 השירות במחשב המשרד פעיל' : '🔴 השירות במחשב המשרד לא מחובר'}${WA.ai ? `<br>🤖 קריאת שיחות היום: ${WA.ai.chats || 0} שיחות · ${WA.ai.neurons || 0} מתוך ${WA.ai.cap} יחידות (מתאפס כל לילה ב-02:00)` : ''}</p>
   ${waGroupsBox()}
   ${others.length ? `<div class="rows">${others.map(x => `<div class="mrow"><div class="grow"><b>${esc(ag(x.agent_key)?.name || x.agent_key)}</b><div class="meta">${stHe[x.status] || x.status} · סנכרון אחרון ${when(x.last_sync_at)}</div></div>${x.status === 'linked' ? `<button class="btn sm" data-a="waAdminSync" data-agent="${esc(x.agent_key)}">סנכרון</button>` : ''}</div>`).join('')}</div>` : '<p class="note">עוד אף סוכן לא חיבר וואטסאפ.</p>'}</section>` : ''}
  </div>`);
}
/* ---------- voice notes: record → /api/voice (Workers AI: Whisper + field extraction) → fill the open form ---------- */
const VOICE = { rec: null, chunks: [], t0: 0, timer: null, kind: '', stream: null };
const voiceBox = kind => `<div class="voice" data-vkind="${kind}"><button type="button" class="btn vbtn" data-a="voice">${ic('mic')}<span>${kind === 'client' ? 'הקלטה במקום הקלדה' : 'לתאר את הנכס בהקלטה'}</span></button>
 <p class="note vhint">${kind === 'client' ? 'לדוגמה: "משה כהן, 052…, מחפש 4 חדרים ברחביה או טלביה עד 6 מיליון, עם חניה, רוצה להיכנס בקיץ"' : 'לדוגמה: "דירת 4 חדרים ברחוב עזה, קומה 3, 110 מטר, 5.2 מיליון, בלעדיות, מרפסת סוכה… הבעלים גמיש עד 5"'}</p><div class="vout" hidden></div></div>`;
async function voiceToggle() {
  if (VOICE.rec && VOICE.rec.state === 'recording') { VOICE.rec.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return toast('הדפדפן לא תומך בהקלטה');
  const box = $('#sheet .voice'); if (!box) return;
  try { VOICE.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); }
  catch (_) { return toast('צריך לאשר גישה למיקרופון'); }
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
  VOICE.rec = new MediaRecorder(VOICE.stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
  VOICE.chunks = []; VOICE.kind = box.dataset.vkind; VOICE.t0 = Date.now();
  VOICE.rec.ondataavailable = e => { if (e.data.size) VOICE.chunks.push(e.data); };
  VOICE.rec.onstop = voiceSend;
  VOICE.rec.start(1000);
  const btn = box.querySelector('.vbtn'); btn.classList.add('rec');
  const tick = () => { const s = Math.floor((Date.now() - VOICE.t0) / 1000); btn.querySelector('span').textContent = `עצירה ושליחה · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (s >= 180) VOICE.rec.stop(); };
  tick(); VOICE.timer = setInterval(tick, 500);
}
function voiceStopTracks() { clearInterval(VOICE.timer); VOICE.stream?.getTracks().forEach(t => t.stop()); VOICE.stream = null; }
async function voiceSend() {
  voiceStopTracks();
  const box = $('#sheet .voice'); const btn = box?.querySelector('.vbtn'); if (!box) return;
  const blob = new Blob(VOICE.chunks, { type: VOICE.rec.mimeType || 'audio/webm' });
  btn.classList.remove('rec'); btn.disabled = true; btn.querySelector('span').textContent = 'מתמלל וממלא…';
  try {
    if (blob.size < 2000) throw new Error('short');
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`/api/voice?kind=${VOICE.kind}`, { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': blob.type }, body: blob });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'http' + r.status);
    voiceApply(box, j);
  } catch (e) {
    const m = { short: 'ההקלטה קצרה מדי', no_speech: 'לא נשמע דיבור בהקלטה', too_large: 'ההקלטה ארוכה מדי (עד 3 דקות)', unauthorized: 'צריך להתחבר מחדש', no_ai_binding: 'שירות ההקלטה עוד לא הופעל בשרת' }[e.message];
    toast(m || 'התמלול נכשל – אפשר לנסות שוב'); if (!m) console.error(e);
  } finally { btn.disabled = false; btn.querySelector('span').textContent = 'הקלטה נוספת'; }
}
function voiceApply(box, { kind, text, fields: f = {} }) {
  const form = box.closest('.sb').querySelector('form'); if (!form) return;
  // what the model missed, the local parsers fill (numbers, neighbourhoods)
  if (kind === 'property') { const loc = parseListing(text); for (const k of ['price', 'rooms', 'sqm', 'floor', 'hood', 'type', 'address']) if (f[k] == null && loc[k] != null) f[k] = loc[k]; }
  else { const loc = guessFields({ text, name: '' }); if (f.budget == null && loc.budget) f.budget = loc.budget; if (f.rooms == null && loc.rooms) f.rooms = loc.rooms; if (!f.hoods?.length && loc.hoods.length) f.hoods = loc.hoods; }
  const filled = [], L = { name: 'שם', phone: 'טלפון', deal: 'סוג עסקה', budget: 'תקציב', rooms: 'חדרים', type: 'סוג נכס', title: 'כותרת', hood: 'שכונה', address: 'כתובת', price: 'מחיר', sqm: 'מ״ר', floor: 'קומה' };
  const set = (name, v, force) => { const el = form.elements[name]; if (!el || v == null || v === '') return; if (!force && el.value && el.tagName !== 'SELECT') return; el.value = v; el.classList.add('vfill'); filled.push(L[name] || name); };
  for (const k of ['name', 'phone', 'budget', 'rooms', 'title', 'hood', 'address', 'price', 'sqm', 'floor']) set(k, f[k]);
  for (const k of ['deal', 'type']) if (f[k] && [...(form.elements[k]?.options || [])].some(o => o.value === f[k])) set(k, f[k], true);
  if (kind === 'client' && f.deal && form.querySelector('input[name=roles]')) { const want = f.deal === 'השכרה' ? 'לשכור' : 'לקנות'; form.querySelectorAll('input[name=roles]').forEach(x => { if (x.value === want && !x.checked) { x.checked = true; x.closest('.chip').classList.add('on'); } }); rolesSync(form); filled.push('סוג עסקה'); }
  if (kind === 'client' && f.hoods?.length) { for (const h of f.hoods) hoodAdd(form, h); filled.push('שכונות'); }
  if (kind === 'property' && typeof f.exclusive === 'boolean' && form.elements.exclusive) { form.elements.exclusive.checked = f.exclusive; if (f.exclusive) filled.push('בלעדיות'); }
  const ta = form.elements[kind === 'client' ? 'notes' : 'desc'], add = kind === 'client' ? f.notes : f.desc;
  if (ta && add) { ta.value = ta.value ? ta.value.trim() + '\n' + add : add; ta.classList.add('vfill'); filled.push(kind === 'client' ? 'הערות' : 'תיאור'); }
  if (kind === 'property' && f.private && form.elements.privNotes) { const w = form.querySelector('.vpriv'); w.hidden = false; form.elements.privNotes.value = (form.elements.privNotes.value ? form.elements.privNotes.value + '\n' : '') + f.private; filled.push('מידע פנימי'); }
  const out = box.querySelector('.vout'); out.hidden = false;
  out.innerHTML = `<b>${filled.length ? 'מולא: ' + esc(filled.join(', ')) : 'לא זוהו שדות – התמלול נוסף למטה'}</b><div class="meta">"${esc(text)}"</div>`;
  if (!filled.length && ta) { ta.value = ta.value ? ta.value.trim() + '\n' + text : text; }
  box.querySelector('.vhint')?.remove();
  toast(filled.length ? 'מולא מההקלטה – כדאי לעבור לפני שמירה' : 'התמלול נוסף');
}
/* neighbourhood picker: the common ones as chips, any other by typing (autocomplete from the full list) */
const COMMON_HOODS = ['רחביה', 'קטמון הישנה', 'טלביה', 'מרכז העיר', 'תלפיות', 'ארנונה', 'שערי חסד', 'נחלאות'];
const hoodChip = (h, on) => `<label class="chip ${on ? 'on' : ''}" style="display:inline-flex;align-items:center"><input type="checkbox" name="hoods" value="${esc(h)}" ${on ? 'checked' : ''} hidden>${esc(h)}</label>`;
const hoodPicker = sel => `<fieldset class="full hoodpick" style="border:1px solid var(--line);border-radius:10px;padding:10px"><legend style="font-size:13px;color:var(--mute)">שכונות</legend>
 <div class="hchips" style="display:flex;flex-wrap:wrap;gap:6px">${[...COMMON_HOODS, ...sel.filter(h => !COMMON_HOODS.includes(h))].map(h => hoodChip(h, sel.includes(h))).join('')}</div>
 <div style="position:relative;margin-top:8px"><input class="hq" placeholder="שכונה אחרת – להתחיל להקליד…" autocomplete="off" enterkeyhint="done"><div class="hsug"></div></div></fieldset>`;
function hoodAdd(form, h) {
  h = String(h || '').trim(); if (!h) return;
  const box = form.querySelector('.hchips'); if (!box) return;
  let c = [...box.querySelectorAll('input[name=hoods]')].find(x => x.value === h);
  if (!c) { box.insertAdjacentHTML('beforeend', hoodChip(h, true)); return; }
  c.checked = true; c.closest('.chip').classList.add('on');
}
function hoodSuggest(inp) {
  const q = inp.value.trim(), out = inp.parentElement.querySelector('.hsug');
  const shown = new Set([...inp.closest('.hoodpick').querySelectorAll('input[name=hoods]:checked')].map(x => x.value));
  const r = q ? [...HOODS.filter(h => h.startsWith(q)), ...HOODS.filter(h => !h.startsWith(q) && h.includes(q))].filter(h => !shown.has(h)).slice(0, 6) : [];
  out.innerHTML = r.map(h => `<button type="button" data-hsug="${esc(h)}">${esc(h)}</button>`).join('') + (q && !HOODS.includes(q) && !r.length ? `<button type="button" data-hsug="${esc(q)}">הוספת "${esc(q)}"</button>` : '');
}
/* what the client wants – can be several at once (buys and also sells, etc.) */
const ROLES = ['לקנות', 'לשכור', 'למכור', 'להשכיר'];
const rolesOf = c => c?.prefs?.roles?.length ? c.prefs.roles : c?.roles?.length ? c.roles : [c?.deal === 'השכרה' ? 'לשכור' : 'לקנות'];
const seeks = c => rolesOf(c).some(r => r === 'לקנות' || r === 'לשכור');
const rolesTxt = c => 'רוצה ' + rolesOf(c).join(' + ');
const SELL_F = [['hood', 'שכונה'], ['addr', 'כתובת'], ['type', 'סוג'], ['rooms', 'חדרים'], ['sqm', 'מ״ר'], ['floor', 'קומה'], ['price', 'מחיר מבוקש'], ['desc', 'פרטים']];
const sellTxt = sp => sp ? SELL_F.filter(([k]) => sp[k]).map(([k, l]) => k === 'price' ? 'מבקש ' + money(sp[k]) : k === 'rooms' ? sp[k] + ' חד׳' : k === 'sqm' ? sp[k] + ' מ״ר' : k === 'floor' ? 'קומה ' + sp[k] : sp[k]).join(' · ') : '';
function rolesSync(form) {
  if (!form) return; const r = [...form.querySelectorAll('input[name=roles]:checked')].map(x => x.value);
  const buy = !r.length || r.includes('לקנות') || r.includes('לשכור'), sell = r.includes('למכור') || r.includes('להשכיר');
  form.querySelectorAll('[data-sec=buy]').forEach(el => el.hidden = !buy); form.querySelectorAll('[data-sec=sell]').forEach(el => el.hidden = !sell);
  const sp = form.querySelector('[data-sec=sell] h3, h3[data-sec=sell]'); if (sp) sp.textContent = r.includes('להשכיר') && !r.includes('למכור') ? 'הנכס שהוא משכיר' : 'הנכס שלו';
}
/* every client detail, editable – shared by "new/edit client" and by the one-by-one import card */
const isoDay = d => d ? new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) : '';
const cliFields = c => { const R = rolesOf(c), sp = c.prefs?.sell || c.sell || {}; return `<label>שם<input name="name" required value="${esc(c.name || '')}"></label><label>טלפון<input name="phone" type="tel" dir="ltr" value="${esc(c.phone || '')}"></label>
  <fieldset class="full pfx"><legend>מה הלקוח רוצה (אפשר כמה)</legend><div style="display:flex;flex-wrap:wrap;gap:6px">${ROLES.map(x => `<label class="chip ${R.includes(x) ? 'on' : ''}" style="display:inline-flex;align-items:center"><input type="checkbox" name="roles" value="${x}" ${R.includes(x) ? 'checked' : ''} hidden>${x}</label>`).join('')}</div></fieldset>
  <label>סוכן מטפל<select name="agent" ${isAdmin() ? '' : 'disabled'}>${A.map(a => `<option value="${a.id}" ${(c.agent || me) === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
  <label>שיחה אחרונה איתו<input name="lastc" type="date" max="${isoDay(new Date())}" value="${esc(isoDay(c.lastContact))}"></label>
  <h3 class="full csec" data-sec="buy">מה הוא מחפש</h3>
  <label data-sec="buy">תקציב עד (₪)<input name="budget" inputmode="numeric" value="${esc(c.budget || '')}"></label><label data-sec="buy">חדרים לפחות<input name="rooms" inputmode="decimal" value="${esc(c.rooms || '')}"></label>
  <label data-sec="buy">סוג נכס<select name="type"><option value="">הכל</option>${TYPES.map(x => `<option ${c.type === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
  <div class="full" data-sec="buy">${hoodPicker(c.hoods || [])}</div>
  <fieldset class="full pfx" data-sec="buy"><legend>חשוב ללקוח</legend><div style="display:flex;gap:4px 14px;flex-wrap:wrap">${MUSTS.map(x => `<label class="chk"><input type="checkbox" name="must" value="${x}" ${(c.prefs?.must || []).includes(x) ? 'checked' : ''}>${x}</label>`).join('')}</div></fieldset>
  <label class="full" data-sec="buy">מה לא מתאים לו<input name="avoid" value="${esc(c.prefs?.avoid || '')}" placeholder="למשל: רחוב סואן, קומה ראשונה, בלי מעלית"></label>
  <label data-sec="buy">מתי צריך להיכנס<input name="when" value="${esc(c.prefs?.when || '')}" placeholder="מיידי / עד הקיץ / גמיש"></label>
  <label data-sec="buy">מימון<input name="finance" value="${esc(c.prefs?.finance || '')}" placeholder="משכנתא מאושרת / הון עצמי / מוכר דירה"></label>
  <h3 class="full csec" data-sec="sell">הנכס שלו</h3>
  <label data-sec="sell">שכונה<input name="s_hood" list="hoodlist" value="${esc(sp.hood || '')}"></label><label data-sec="sell">כתובת<input name="s_addr" value="${esc(sp.addr || '')}"></label>
  <label data-sec="sell">סוג<select name="s_type"><option value=""></option>${TYPES.map(x => `<option ${sp.type === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
  <label data-sec="sell">חדרים<input name="s_rooms" inputmode="decimal" value="${esc(sp.rooms || '')}"></label>
  <label data-sec="sell">מ״ר<input name="s_sqm" inputmode="numeric" value="${esc(sp.sqm || '')}"></label><label data-sec="sell">קומה<input name="s_floor" inputmode="numeric" value="${esc(sp.floor ?? '')}"></label>
  <label data-sec="sell">מחיר מבוקש (₪)<input name="s_price" inputmode="numeric" value="${esc(sp.price || '')}"></label>
  <label class="full" data-sec="sell">פרטים על הנכס<textarea name="s_desc" rows="2" placeholder="מצב, מרפסות, חניה, מתי מתפנה, בלעדיות…">${esc(sp.desc || '')}</textarea></label>
  <label class="full">הערות<textarea name="notes">${esc(c.notes || '')}</textarea></label>
  <datalist id="hoodlist">${HOODS.map(h => `<option value="${esc(h)}">`).join('')}</datalist>`; };
/* form → crm_clients row (+ the "last talked" date, returned separately) */
function cliRow(f, id, old, source) {
  const fd = new FormData(f), d = Object.fromEntries(fd);
  const roles = fd.getAll('roles'), num = v => +String(v || '').replace(/[^\d.]/g, '') || null;
  const deal = roles.includes('לקנות') && !roles.includes('לשכור') ? 'מכירה' : roles.includes('לשכור') && !roles.includes('לקנות') ? 'השכרה' : roles.length ? null : 'מכירה';
  const sellOn = roles.includes('למכור') || roles.includes('להשכיר');
  const sell = sellOn ? Object.fromEntries(Object.entries({ hood: (d.s_hood || '').trim(), addr: (d.s_addr || '').trim(), type: d.s_type || '', rooms: num(d.s_rooms), sqm: num(d.s_sqm), floor: d.s_floor === '' || d.s_floor == null ? null : +d.s_floor, price: num(d.s_price), desc: (d.s_desc || '').trim() }).filter(([, v]) => v !== '' && v != null)) : (old?.prefs?.sell || null);
  const row = { id, agent_key: isAdmin() ? (d.agent || old?.agent || me) : (old?.agent || me), name: d.name.trim(), phone: d.phone || null, deal, budget: +String(d.budget).replace(/\D/g, '') || null, rooms: d.rooms ? +String(d.rooms).replace(',', '.') : null, type: d.type || null, hoods: fd.getAll('hoods'), notes: d.notes || null, prefs: { ...(old?.prefs || {}), must: fd.getAll('must'), avoid: (d.avoid || '').trim(), when: (d.when || '').trim(), finance: (d.finance || '').trim(), roles: roles.length ? roles : ['לקנות'], sell }, source: old?.source || source || 'CRM', updated_at: new Date().toISOString() };
  return { row, lastc: d.lastc || '' };
}
/* a date typed by hand ("last talked") → contact log entry + last_contact_at, only when it changed */
async function setLastContact(cid, day, kind = 'contact', note = '') {
  const c = clients[cid]; if (!c || !day || day === isoDay(c.lastContact)) return;
  const at = day === isoDay(new Date()) ? new Date().toISOString() : new Date(day + 'T12:00:00+02:00').toISOString();
  await logActivity(cid, kind, note, [], null, at);
}
function clientSheet(id, pre) {
  const c = id ? clients[id] : { agent: me, deal: 'מכירה', hoods: [], ...(pre || {}) };
  sheet(`<div class="sh"><h2>${id ? 'עריכת לקוח' : 'לקוח חדש'}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  ${voiceBox('client')}
  <form class="form" id="cform">${cliFields(c)}
  ${id ? '' : '<label class="chk full"><input type="checkbox" name="plan" checked>להפעיל תוכנית מעקב "לקוח חדש" (הודעת היכרות היום, נכסים ביום 2, שיחה ביום 7, בדיקה ביום 21)</label>'}
  <div class="full"><button class="btn pri" type="submit">שמירה</button></div></form></div>`);
  const s = $('#sheet'); s.dataset.cid = id || ''; s.dataset.csrc = pre?.source || ''; rolesSync($('#cform'));
}

/* ---------- market ---------- */
const DAY = 864e5;
const inRange = (v, lo, hi) => (lo === '' || (v != null && +v >= +lo)) && (hi === '' || (v != null && +v <= +hi));
const ageDays = m => (Date.now() - new Date(m.first).getTime()) / DAY;
// x: {hood,type,src,rooms,price,sqm,first,prev_price?,onSite?}
function applyF(S, list, market = false) {
  return list.filter(m => (!S.hoods.length || S.hoods.includes(m.hood)) && (!S.srcs.length || S.srcs.includes(m.src)) && (!S.types.length || S.types.includes(m.type))
    && inRange(m.rooms, S.rMin, S.rMax) && inRange(m.price, S.pMin, S.pMax) && inRange(m.sqm, S.sMin, S.sMax)
    && (S.ppmMax === '' || (m.price && m.sqm && m.price / m.sqm <= +S.ppmMax))
    && (S.age === '' || ((!market || !m.baseline) && ageDays(m) < +S.age))
    && (!S.drop || (m.prev_price && m.price < m.prev_price)) && (S.site !== 'on' || m.onSite) && (S.site !== 'off' || !m.onSite))
    .sort({ new: (a, b) => (a.baseline ? 1 : 0) - (b.baseline ? 1 : 0) || String(b.first || '').localeCompare(String(a.first || '')), low: (a, b) => (a.price || 9e12) - (b.price || 9e12), high: (a, b) => (b.price || 0) - (a.price || 0), sqm: (a, b) => (b.sqm || 0) - (a.sqm || 0), ppm: (a, b) => (a.price && a.sqm ? a.price / a.sqm : 9e12) - (b.price && b.sqm ? b.price / b.sqm : 9e12) }[S.sort] || (() => 0));
}
const mFiltered = () => applyF(MF, MF.q ? MKT.filter(m => [m.title, m.hood, m.addr, m.src].join(' ').includes(MF.q)) : MKT, true);
const countBy = (list, k) => { const o = {}; for (const m of list) if (m[k]) o[m[k]] = (o[m[k]] || 0) + 1; return Object.entries(o).sort((a, b) => b[1] - a[1]); };
const nf = n => Number(n).toLocaleString('he-IL');
function fSummary(S) {
  const r = (lo, hi, u) => lo !== '' && hi !== '' ? (+lo === +hi ? `${nf(lo)}${u}` : `${nf(lo)}–${nf(hi)}${u}`) : lo !== '' ? `מ-${nf(lo)}${u}` : `עד ${nf(hi)}${u}`;
  return [S.hoods.join(', '), S.types.join(', '), S.srcs.join(', '), (S.rMin !== '' || S.rMax !== '') && r(S.rMin, S.rMax, ' חד׳'), (S.pMin !== '' || S.pMax !== '') && r(S.pMin, S.pMax, ' ₪'), (S.sMin !== '' || S.sMax !== '') && r(S.sMin, S.sMax, ' מ״ר'), S.ppmMax !== '' && `עד ₪${nf(S.ppmMax)} למ״ר`, S.age && `עלו ב-${S.age} הימים האחרונים`, S.drop && 'ירד מחיר', S.site && (S.site === 'on' ? 'מוצגים באתר' : 'לא באתר')].filter(Boolean).map(esc).join(' · ');
}
function filterSheet(kind) {
  const office = kind === 'props', S = office ? F : MF, list = office ? all().map(normP) : MKT;
  const chips = (name, list, sel) => `<div style="display:flex;flex-wrap:wrap;gap:6px">${list.map(([v, n]) => `<label class="chip ${sel.includes(v) ? 'on' : ''}" style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="${name}" value="${esc(v)}" ${sel.includes(v) ? 'checked' : ''} hidden>${esc(v)} <small style="opacity:.6">${n}</small></label>`).join('')}</div>`;
  const pair = (label, a, b, ph1, ph2, mode = 'numeric') => `<fieldset class="full" style="border:0;padding:0;margin:0"><legend style="font-size:13px;color:var(--mute);margin-bottom:4px">${label}</legend><div style="display:flex;gap:8px;align-items:center"><input name="${a}" inputmode="${mode}" placeholder="${ph1}" value="${esc(S[a])}" style="flex:1"><span>–</span><input name="${b}" inputmode="${mode}" placeholder="${ph2}" value="${esc(S[b])}" style="flex:1"></div></fieldset>`;
  const grp = (label, body) => `<fieldset class="full" style="border:0;padding:0"><legend style="font-size:13px;color:var(--mute);margin-bottom:6px">${label}</legend>${body}</fieldset>`;
  const drops = MKT.filter(m => m.prev_price && m.price < m.prev_price).length;
  const opt = (v, l, cur) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${l}</option>`;
  sheet(`<div class="sh"><h2>סינון ומיון · ${office ? 'נכסי המשרד' : 'שוק'}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  <form id="mfform" class="form" data-kind="${office ? 'props' : 'market'}">
   ${pair('חדרים', 'rMin', 'rMax', 'מ-', 'עד', 'decimal')}
   ${pair('מחיר (₪)', 'pMin', 'pMax', 'מ-', 'עד')}
   ${pair('שטח (מ״ר)', 'sMin', 'sMax', 'מ-', 'עד')}
   <label>מחיר למ״ר עד (₪)<input name="ppmMax" inputmode="numeric" value="${esc(S.ppmMax)}" placeholder="לדוגמה 45,000"></label>
   <label>${office ? 'נוספו לאחרונה' : 'עלו לאחרונה'}<select name="age">${opt('', 'הכל', S.age)}${opt('3', '3 ימים', S.age)}${opt('7', 'שבוע', S.age)}${opt('30', 'חודש', S.age)}</select></label>
   <label class="full">מיון<select name="sort">${[['new', 'חדשים קודם'], ['low', 'מחיר – מהזול'], ['high', 'מחיר – מהיקר'], ['ppm', '₪ למ״ר – מהזול'], ['sqm', 'מ״ר – מהגדול']].map(([v, l]) => opt(v, l, S.sort)).join('')}</select></label>
   ${office ? `<label class="full">באתר<select name="site">${opt('', 'הכל', S.site)}${opt('on', 'רק נכסים שמוצגים באתר', S.site)}${opt('off', 'רק נכסים שלא באתר', S.site)}</select></label>`
    : `<label class="chk full"><input type="checkbox" name="drop" ${S.drop ? 'checked' : ''}>רק מודעות שהמחיר שלהן ירד${drops ? ` (${drops})` : ' – יופיעו מהסריקה הבאה'}</label>`}
   ${grp('שכונות', chips('hoods', countBy(list, 'hood'), S.hoods))}
   ${grp('סוג נכס', chips('types', countBy(list, 'type'), S.types))}
   ${grp(office ? 'סוכן אחראי' : 'משרד מפרסם', chips('srcs', countBy(list, 'src'), S.srcs))}
   <div class="full" style="display:flex;gap:8px;position:sticky;bottom:0;background:var(--card);padding:10px 0"><button class="btn pri" type="submit">הצגת תוצאות</button><button class="btn" type="button" data-a="mclear" data-kind="${office ? 'props' : 'market'}">ניקוי</button></div>
  </form></div>`);
}
function viewMarket() {
  const srcs = new Set(MKT.map(m => m.src)).size; const r = mFiltered(); const nd = findDup().length;
  return `<div class="tools"><label class="search">${ic('search')}<input id="mq" type="search" placeholder="רחוב, שכונה, מילה…" value="${esc(MF.q)}"></label>
   <button class="btn fbtn ${fCount(MF) ? 'pri' : ''}" data-a="mfilter" data-kind="market" aria-label="סינון ומיון">${ic('filter')}<span>סינון${fCount(MF) ? ` (${fCount(MF)})` : ''}</span></button></div>
  ${fCount(MF) ? `<p class="count">${fSummary(MF)} · <button class="lnk" data-a="mclear" data-kind="market">ניקוי</button></p>` : ''}
  <p class="count">${r.length} מודעות מ-${srcs} משרדים${msel.size ? ` · ${msel.size} מסומנות` : ''}${nd ? ` · <button class="lnk" data-tab="recruit">${nd} הזדמנויות גיוס</button>` : ''}</p>
  <div class="list">${r.slice(0, MF.shown).map(m => `<div class="lc ${msel.has(m.id) ? 'picked' : ''}"><input type="checkbox" class="mchk" data-mpick="${esc(m.id)}" ${msel.has(m.id) ? 'checked' : ''} aria-label="בחירה"><div class="ph">${m.thumb ? `<img src="${esc(m.thumb)}" alt="" loading="lazy">` : ''}</div><div class="grow"><b>${money(m.price)}</b>${isNew(m) ? ' <span class="new">חדש</span>' : ''}${m.prev_price && m.price < m.prev_price ? ` <span class="late">ירד מ-${money(m.prev_price)}</span>` : ''}<div class="ttl" style="margin-top:2px">${esc(m.title)}</div><div class="meta">${[m.hood, m.rooms && m.rooms + ' חד׳', m.sqm && m.sqm + ' מ״ר', ppm(m.price, m.sqm)].filter(Boolean).map(esc).join(' · ')}</div><div class="meta">${esc(m.src)} · מ-${esc(dmy(m.first))} · <a href="${esc(m.url)}" target="_blank" rel="noopener">למודעה</a></div></div></div>`).join('') || '<div class="empty">אין מודעות בסינון הזה.</div>'}</div>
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
  const s = $('#sheet'); const ids = s.dataset.ids.split(','); const text = $('#msg').value; const l = s.dataset.lang || 'he';
  try { await navigator.clipboard.writeText(text); } catch (_) { } /* some WhatsApp versions drop the text next to images – then it's ready to paste */
  const urls = s.dataset.kind === 'mixed' ? mixedItems().map(x => x.k === 'm' ? x.p.thumb : purl(photosFor(x.p, l)[0])).filter(Boolean) : s.dataset.kind === 'market' ? ids.map(id => MKT.find(m => m.id === id)?.thumb).filter(Boolean)
    : ids.length === 1 ? photosFor(props[ids[0]], l).map(purl).filter(Boolean) : ids.map(id => purl(photosFor(props[id], l)[0])).filter(Boolean);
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
  return `${back('market', 'שוק')}<h2 class="vt">גיוס נכסים</h2><p class="note" style="margin:-6px 0 12px">בעלי נכסים שכדאי לפנות אליהם – נכס שמשווק אצל כמה מתווכים במקביל הוא נכס בלי בלעדיות.</p>
  <div class="box"><h3>1. אותה כתובת אצל כמה מתווכים · ${dup.length}</h3><p class="note" style="margin-top:0">השוואה לפי רחוב ומספר בית בין ${new Set(MKT.map(m => m.src)).size} אתרי המשרדים, קבוצת הוואטסאפ ונכסי KINGS. רוב האתרים לא מפרסמים מספר בית, ולכן הרשימה חלקית – ראו גם סעיף 2.</p>
   ${dup.map(([k, v]) => `<div class="mrow"><div class="grow"><b>${esc(k)}</b><div class="meta">${v.map(x => x.p.url ? `<a href="${esc(x.p.url)}" target="_blank" rel="noopener">${esc(x.src)}</a>` : esc(x.src)).join(' · ')}</div></div></div>`).join('') || '<p class="note">אין כרגע התאמה ודאית.</p>'}</div>
  <div class="box"><h3>2. כנראה אותו נכס – אותה שכונה, אותם חדרים, מ״ר ומחיר כמעט זהים · ${sim.length}</h3><p class="note" style="margin-top:0">שתי מודעות ממשרדים שונים עם אותו מספר חדרים, הפרש של עד 3 מ״ר ועד 5% במחיר. כדאי לפתוח את שתיהן ולהשוות תמונות.</p>
   ${sim.slice(0, 40).map(([a, b]) => `<div class="mrow"><div class="grow"><b>${esc(a.hood)} · ${esc(a.rooms)} חד׳ · ${esc(a.sqm)} מ״ר</b><div class="meta"><a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.src)} – ${money(a.price)}</a> · <a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.src)} – ${money(b.price)}</a></div></div></div>`).join('') || '<p class="note">אין כרגע.</p>'}</div>
  <div class="box"><h3>3. מוכרים פרטיים שפרסמו לאחרונה</h3><p class="note" style="margin:0">מקורות פתוחים שנבדקו: komo.co.il ו-homeless.co.il – קובץ ה-robots שלהם מתיר כניסה, ותנאי השימוש עוד בבדיקה. ביד2 אסור איסוף אוטומטי. אחרי אישור יופיעו כאן מודעות "ללא תיווך" מ-7 הימים האחרונים.</p></div>`;
}

/* ---------- inbox ---------- */
function viewInbox() {
  return `${back('props', 'נכסים')}<h2 class="vt">נכנסים מוואטסאפ</h2><p class="note" style="margin:-6px 0 12px">מודעות שזוהו בקבוצה. ייבוא פותח טופס נכס ממולא.</p>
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
  return `${back('today', 'היום')}<h2 class="vt">הצוות</h2>${puSection()}${gapsSection()}${teamTable()}
  <section class="sec"><h3>כניסה לסוכנים</h3><p class="note" style="margin:-4px 0 8px">קישור כניסה אישי בוואטסאפ: הסוכן לוחץ מהטלפון ונכנס, בלי סיסמה. קישור חדש מבטל את הקודם – שולחים אחד בכל פעם.</p>
  <p class="note" style="margin:0 0 8px">קישור כניסה בוואטסאפ מחבר את הסוכן ל-CRM ולאפליקציית ההחתמות, בלי סיסמה.</p>
  <div class="rows">${A.map(a => `<div class="mrow">${av(a.id)}<div class="grow"><b>${esc(a.name)}</b> ${a.admin ? '<span class="b b-ex">מנהל</span>' : ''}<div class="meta">${a.activated ? 'חשבון פעיל' : 'עוד לא הופעל'}</div></div>
   ${a.id !== me ? `<button class="btn sm ${a.activated ? 'q' : 'wa'}" data-invite="${esc(a.id)}">${ic('wa')}${a.activated ? 'קישור כניסה' : 'הזמנה'}</button>` : '<span class="meta">זה את/ה</span>'}</div>`).join('')}</div></section>`;
}
const back = (t, l) => `<button class="lnk backl" data-tab="${t}">‹ ${l}</button>`;
async function invite(key) {
  const a = ag(key); toast('יוצר קישור…');
  /* new links (#join=) last 3 days and a newer link does not cancel an older one; older server: one-hour link that a newer one cancels */
  let link, valid, data, error;
  ({ data, error } = await sb.functions.invoke('crm-admin', { body: { action: 'link', key } }));
  if (!error && data?.token) { link = `${location.origin}${location.pathname}#join=${encodeURIComponent(data.token)}`; valid = 'בתוקף ל-3 ימים'; }
  else {
    ({ data, error } = await sb.functions.invoke('crm-admin', { body: { action: 'invite', key } }));
    if (error || !data?.token_hash) return fail(error || data, 'יצירת הקישור נכשלה');
    link = `${location.origin}${location.pathname}#invite=${encodeURIComponent(data.token_hash)}`; valid = 'בתוקף כשעה';
  }
  const old = valid.includes('שעה');
  const text = `שלום ${a.name.split(' ')[0]}, זה קישור הכניסה האישי שלך למערכת של KINGS – ה-CRM ואפליקציית ההחתמות.\nלוחצים פעם אחת מהטלפון שלך ונכנסים, בלי סיסמה. הטלפון נשאר מחובר.\n(הקישור אישי, ${valid} – לא להעביר הלאה)\n${link}`;
  sheet(`<div class="sh"><h2>קישור הזמנה – ${esc(a.name)}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <div class="crumb"><span>${old ? `<b>שימו לב:</b> הקישור הזה מבטל כל קישור קודם ששלחתם ל${esc(a.name.split(' ')[0])}, ובתוקף שעה. ` : ''}לא לפתוח אותו בטלפון שלכם – הוא מחבר את המכשיר שפותח אותו בתור ${esc(a.name.split(' ')[0])}.</span></div>
   <div class="form"><label class="full">ההודעה<textarea id="msg" style="min-height:150px">${esc(text)}</textarea></label></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${a.phone ? `<a class="btn wa" href="${wa(a.phone, text)}" target="_blank" rel="noopener">${ic('wa')}שליחה ל${esc(a.name.split(' ')[0])}</a>` : '<p class="note">אין מספר טלפון לסוכן – העתיקו ושלחו ידנית.</p>'}<button class="btn" data-a="copyMsg">${ic('copy')}העתקה</button></div></div>`);
}

/* ---------- auth screens ---------- */
let NAMES = [];
const MANAGER_WA = '972527334884'; // Ran – agents ask him for a new login link
async function loginSheet(msg, linkHelp) {
  $('#afBtn').style.display = 'none'; /* feedback only after signing in */
  if (!NAMES.length) { const { data, error } = await sb.rpc('crm_login_names'); if (error) { $('#app').innerHTML = '<div class="empty">אין חיבור לשרת. נסו לרענן.</div>'; return; } NAMES = data; }
  const last = localStorage.getItem('kcrm-last') || '';
  const askLink = `https://wa.me/${MANAGER_WA}?text=${encodeURIComponent('היי רן, קישור הכניסה ל-CRM לא עבד לי. אפשר קישור חדש? 🙏')}`;
  sheet(`<div class="sh"><h2>כניסה ל-KINGS CRM</h2></div><div class="sb">${msg ? `<div class="banner">${esc(msg)}${linkHelp ? `<div style="margin-top:10px"><a class="btn wa" href="${askLink}" target="_blank" rel="noopener">${ic('wa')}בקשת קישור חדש מרן</a></div>` : ''}</div>` : ''}
   ${linkHelp ? '<p class="note" style="margin:4px 0 10px">מי שכבר קבע סיסמה יכול גם להיכנס כאן:</p>' : ''}
   <form id="lform" class="form"><label class="full">מי את/ה?<select name="key" required><option value="">— בחירת שם —</option>${NAMES.map(n => `<option value="${esc(n.key)}" ${n.key === last ? 'selected' : ''}>${esc(n.full_name)}${n.activated ? '' : ' (עוד לא הופעל)'}</option>`).join('')}</select></label>
   <input class="pmuser" name="username" autocomplete="username" dir="ltr" tabindex="-1" aria-hidden="true" value="${esc(last ? emailOf(last) : '')}">
   <label class="full">סיסמה<input name="pw" type="password" required autocomplete="current-password" dir="ltr"></label>
   <div class="full"><button class="btn pri" type="submit">כניסה</button></div></form>
   <p class="note">אחרי כניסה אחת המכשיר נשאר מחובר – לא צריך להקליד סיסמה כל פעם. כשהטלפון מציע לשמור את הסיסמה, כדאי לאשר: אז גם אם תתנתקו, Face ID / טביעת אצבע ימלאו אותה לבד.</p>
   <p class="note">פעם ראשונה? רן שולח לך בוואטסאפ קישור כניסה אישי – לוחצים עליו מהטלפון ונכנסים, בלי סיסמה. המכשיר נשאר מחובר. <a href="${askLink}" target="_blank" rel="noopener">לבקש קישור</a></p>
   ${NAMES.some(n => n.role === 'admin' && !n.activated) ? '<p class="note"><a href="#" data-a="boot">הפעלה ראשונה של חשבון מנהל</a></p>' : ''}</div>`);
}
function bootSheet() {
  sheet(`<div class="sh"><h2>הפעלה ראשונה – מנהל</h2></div><div class="sb"><p class="note" style="margin-top:0">קוד ההפעלה הוא הקוד שהוזן בלוח הבקרה של Supabase (CRM_BOOTSTRAP_CODE). משתמשים בו פעם אחת לכל מנהל.</p>
   <form id="bform" class="form"><label class="full">מנהל<select name="key">${NAMES.filter(n => n.role === 'admin' && !n.activated).map(n => `<option value="${esc(n.key)}">${esc(n.full_name)}</option>`).join('')}</select></label>
   <label class="full">קוד הפעלה<input name="code" type="password" required dir="ltr" autocomplete="off"></label>
   <label>סיסמה חדשה (8 תווים לפחות)<input name="pw" type="password" minlength="8" required dir="ltr" autocomplete="new-password"></label><label>שוב<input name="pw2" type="password" minlength="8" required dir="ltr" autocomplete="new-password"></label>
   <div class="full" style="display:flex;gap:8px"><button class="btn pri" type="submit">הפעלה</button><button class="btn" type="button" data-a="toLogin">חזרה</button></div></form></div>`);
}
const VER = { tag: null, pending: false, at: 0 }; /* app version seen at start (auto-update, bottom of file) */
let PWLOCK = false; /* signed in from a WhatsApp link: a password must be set before using the app */
function pwSheet(first, required) {
  /* first = right after signing in (link) or the first time on this device; required = from a link: no way around it */
  PWLOCK = !!required; $('#afBtn').style.display = required ? 'none' : '';
  sheet(`<div class="sh"><h2>${first ? 'נכנסת בהצלחה ✓' : 'סיסמה לכניסה'}</h2>${required ? '' : '<button class="x" data-a="close" aria-label="סגירה">×</button>'}</div><div class="sb">
   ${required ? '<p style="margin-top:0"><b>שלב אחרון: קובעים סיסמה.</b> מעכשיו נכנסים עם השם והסיסמה – מכל מכשיר, בלי לבקש קישור. שכחת סיסמה? רן ישלח קישור חדש.</p>' : first ? '<p style="margin-top:0"><b>כדאי לקבוע עכשיו סיסמה.</b> ככה, אם האפליקציה תתנתק או תיכנס/י ממכשיר אחר, בוחרים את השם ומקלידים את הסיסמה – בלי לבקש קישור חדש.</p>' : '<p class="note" style="margin-top:0">עם סיסמה נכנסים מכל מכשיר: בוחרים את השם ומקלידים את הסיסמה, בלי לבקש קישור.</p>'}
   <form id="pwform" class="form"><input class="pmuser" name="username" autocomplete="username" dir="ltr" tabindex="-1" aria-hidden="true" value="${esc(emailOf(me))}"><label class="full">סיסמה חדשה (6 תווים לפחות)<input name="pw" type="password" minlength="6" required dir="ltr" autocomplete="new-password"></label><label class="full">שוב, לאימות<input name="pw2" type="password" minlength="6" required dir="ltr" autocomplete="new-password"></label>
   <div class="full" style="display:flex;gap:8px"><button class="btn pri" type="submit">שמירת הסיסמה</button>${first && !required ? '<button class="btn" type="button" data-a="close">אחר כך</button>' : ''}</div></form>
   <p class="note">את/ה נשאר/ת מחובר/ת במכשיר הזה גם בלי להקליד סיסמה בכל פעם.</p></div>`);
}
function meSheet() {
  const a = ag(me);
  sheet(`<div class="sh"><h2>${esc(a?.name || '')}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <div style="display:flex;gap:8px;flex-wrap:wrap">${isAdmin() ? '<button class="btn dark" data-a="team">הצוות</button>' : ''}${isAdmin() ? `<button class="btn" data-tab="appfb">משובים מהסוכנים</button>` : ''}${isAdmin() ? `<button class="btn" data-tab="print">אישורי הדפסה${PRN.some(r => r.status === 'pending') ? ` <i class="cnt">${PRN.filter(r => r.status === 'pending').length}</i>` : ''}</button>` : ''}<button class="btn" data-a="puOpen">עדכון הפרטים שלי</button><button class="btn" data-a="pw">סיסמה (לא חובה)</button><button class="btn" data-a="reload">רענון נתונים</button><button class="btn" data-a="logout">התנתקות</button></div>
   <p class="note" style="margin-top:22px;text-align:center"><button class="lnk" data-a="print" style="color:var(--mute);font-size:13px">הזמנת שמשוניות / כרטיסי ביקור</button></p></div>`);
}


/* ---------- print requests: window signs (שמשוניות) and business cards → admin approves → order email to the printer ----------
   Pilot: an admin who is not the final approver (PRINT_FINAL on the server, default Ran) gives a first approval or rejection;
   the email goes out only when the final approver approves. */
let PRN = [];
const PR = { mod: null, G: null, kind: 'sign', variant: '', for: '', cfg: null, sending: false };
const PR_ST = { pending: ['ממתין לאישור', 'b-st'], approved: ['אושר – לשליחה ידנית', 'b-ex'], sent: ['נשלח לדפוס', 'b-site'], rejected: ['לא אושר', 'b-off'], cancelled: ['בוטל', 'b-off'] };
const PR_LBL = { name_he: 'שם בעברית', title: 'תפקיד (בעברית)', name_en: 'שם באנגלית', phone: 'טלפון', email: 'מייל', license: 'מספר רישיון תיווך', hood: 'שכונה', price: 'מחיר כפי שיודפס', facts: 'פרטים בשורה אחת', desc: 'תיאור קצר (עד 3 שורות)' };
const PR_KINDS = [['sign', 'שמשונית'], ['card', 'כרטיסים'], ['flyer', 'פלייר'], ['rollup', 'רול-אפ']];
const PR_QTY = { card: [250, 500, 1000], flyer: [100, 250, 500, 1000], rollup: [1, 2] };
/* flyer: text and photos taken from an office property */
function prFromProp(p) {
  if (!p) return {};
  const facts = [p.rooms && p.rooms + ' חדרים', sqmHe(p), p.floor != null && p.floor !== '' && 'קומה ' + p.floor, p.deal === 'השכרה' ? 'להשכרה' : 'למכירה'].filter(Boolean).join(' · ');
  return { hood: p.hood || '', title: p.title || '', price: p.price ? '₪' + Number(p.price).toLocaleString('en-US') : '', facts,
    desc: String(p.desc || '').split(/\n+/).map(x => x.trim()).filter(Boolean).join(' · ').slice(0, 420), photos: (p.photos || []).slice(0, 3).map(purl) };
}
const prFlyerProps = k => all().filter(p => p.status !== 'נמכר' && (p.photos || []).length).sort((a, b) => (b.owner === k) - (a.owner === k) || String(b.created).localeCompare(String(a.created)));
const prThumb = u => 'https://wsrv.nl/?url=' + encodeURIComponent(u) + '&w=700&output=jpg&q=70';
async function prLoad() { const { data, error } = await sb.from('crm_print_requests').select('*').order('created_at', { ascending: false }).limit(300); PRN = error ? [] : data; }
async function prAssets() {
  if (!PR.mod) { PR.mod = await import('./print-layout.js'); PR.G = await (await fetch(new URL('print/glyphs.json', import.meta.url))).json(); }
  if (!PR.cfg) { try { const r = await fetch('/api/print?config=1', { headers: await authHdr() }); PR.cfg = r.ok ? await r.json() : { final: ['ran'] }; } catch (_) { PR.cfg = { final: ['ran'] }; } }
  return PR.mod;
}
const prFinal = () => (PR.cfg?.final || ['ran']).includes(me);
const prBg = n => new URL(`print/${n}.jpg`, import.meta.url).href;
async function authHdr() { const { data: { session } } = await sb.auth.getSession(); return { Authorization: 'Bearer ' + session.access_token }; }
function prDefaults(k, kind, variant) {
  const a = ag(k) || {}; const last = PRN.find(r => r.agent_key === k && r.kind === kind);
  const base = { phone: PR.mod.fmtPhone(a.phone), name_en: a.nameEn || '', name_he: a.name || '', title: 'מומחה ויועץ נדל״ן', email: '', license: a.license || '' };
  const d = { ...base, ...(last?.details || {}) };
  if (kind === 'sign') return { ...d, variant: variant || 'sale', size: '120x80', qty: 5, rings: true };
  if (kind === 'card') return { ...d, variant: variant || 'classic', size: '90x50', qty: 500 };
  if (kind === 'rollup') return { ...d, variant: 'openhouse', size: '85x200', qty: 1 };
  const prop = props[PR.prop] || prFlyerProps(k)[0]; PR.prop = prop?.id || '';
  const fp = prFromProp(prop); if (!PR.photos || PR.photosFor !== PR.prop) { PR.photos = fp.photos || []; PR.photosFor = PR.prop; }
  return { ...d, ...fp, photos: PR.photos, variant: 'a5', size: 'A5', qty: 250 };
}
function prDesc(r) {
  if (r.kind === 'flyer') return `${r.qty} פליירים A5 – ${r.details?.title || ''}`;
  if (r.kind === 'rollup') return `רול-אפ בית פתוח${r.qty > 1 ? ' ×' + r.qty : ''}`;
  return r.kind === 'sign' ? `${r.qty} שמשוניות ${r.size.replace('x', '×')}${r.details?.rings === false ? '' : ' עם טבעות'} · ${r.variant === 'rent' ? 'להשכרה' : 'למכירה'}` : `${r.qty} כרטיסי ביקור${r.variant === 'modern' ? ' (עיצוב חדש)' : ''}`;
}
function prSvg(kind, variant, vals) { const M = PR.mod; if (!M) return ''; const p = M.previewSvgs(PR.G, kind, variant, { ...vals, photos: (vals.photos || []).map(prThumb) }, n => new URL('print/' + M.BG(n), import.meta.url).href); return p.length > 1 ? `<div class="prcards">${p.join('')}</div>` : p[0]; }
const prLastDays = (k, kind) => { const r = PRN.find(x => x.agent_key === k && x.kind === kind && x.status === 'sent'); return r ? daysSince(r.sent_at || r.decided_at) : null; };
async function printSheet(kind = PR.kind, forKey = PR.for || me, variant) {
  await prAssets(); PR.kind = kind; PR.for = forKey;
  const d = prDefaults(forKey, kind, variant); PR.variant = d.variant;
  const open = PRN.find(r => r.agent_key === forKey && r.kind === kind && r.status === 'pending');
  const mine = PRN.filter(r => r.agent_key === me).slice(0, 8); const ago = prLastDays(forKey, kind);
  const inp = n => `<label${n === 'title' ? '' : ''}>${PR_LBL[n]}<input name="${n}" value="${esc(d[n] || '')}"${['phone', 'name_en', 'email', 'license'].includes(n) ? ' dir="ltr"' : ''}${n === 'email' ? ' type="email"' : n === 'license' ? ' inputmode="numeric"' : ''}></label>`;
  const vseg = Object.entries(PR.mod.PRINT[kind].variants).map(([v, o]) => `<label class="segr"><input type="radio" name="variant" value="${v}" ${d.variant === v ? 'checked' : ''}><span>${o.label}</span></label>`).join('');
  sheet(`<div class="sh"><h2>הזמנת דפוס</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <div class="seg">${PR_KINDS.map(([k, l]) => `<button type="button" class="${kind === k ? 'on' : ''}" data-prkind="${k}">${l}</button>`).join('')}</div>
   ${open ? `<div class="crumb"><span>כבר יש ${forKey === me ? 'לך' : 'לסוכן'} בקשה שממתינה: ${esc(prDesc(open))}. אפשר לבטל אותה ולשלוח חדשה.</span></div>` : ''}
   ${ago !== null ? `<p class="note" style="margin:0 0 8px">הזמנה אחרונה נשלחה לפני ${ago} ימים.</p>` : ''}
   <div id="prprev" class="prprev ${kind}">${prSvg(kind, d.variant, d)}</div><p id="prwarn" class="note" style="color:#9b1c1c"></p>
   <form id="prform" class="form" data-kind="${kind}">
    ${isAdmin() ? `<label class="full">עבור<select name="for">${A.map(a => `<option value="${a.id}" ${a.id === forKey ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : ''}
    ${Object.keys(PR.mod.PRINT[kind].variants).length > 1 ? `<div class="full"><div class="seg" style="margin:0">${vseg}</div></div>` : `<input type="hidden" name="variant" value="${d.variant}">`}
    ${kind === 'flyer' ? `<label class="full">נכס<select name="prop">${prFlyerProps(forKey).map(p => `<option value="${esc(p.id)}" ${p.id === PR.prop ? 'selected' : ''}>${esc(p.title)}${p.owner !== forKey ? ' · ' + esc(ag(p.owner)?.name || '') : ''}</option>`).join('')}</select></label>
     <div class="full prphotos"><span class="meta">תמונות (לחיצה בוחרת ומסדרת – עד 3, הראשונה גדולה):</span><div>${(props[PR.prop]?.photos || []).map(x => { const u = purl(x); const i = PR.photos.indexOf(u); return `<button type="button" class="prph ${i >= 0 ? 'on' : ''}" data-prph="${esc(u)}"><img src="${esc(thumb(x, 160))}" alt="">${i >= 0 ? `<i>${i + 1}</i>` : ''}</button>`; }).join('')}</div></div>
     ${PR.mod.INPUTS['flyer/a5'].map(n => n === 'desc' ? `<label class="full">${PR_LBL.desc}<textarea name="desc" rows="3">${esc(d.desc || '')}</textarea></label>` : inp(n)).join('')}
     <label>כמות<select name="qty">${PR_QTY.flyer.map(n => `<option ${n === d.qty ? 'selected' : ''}>${n}</option>`).join('')}</select></label><input type="hidden" name="size" value="A5">`
    : kind === 'rollup' ? `${PR.mod.INPUTS['rollup/openhouse'].map(inp).join('')}<label>כמות<select name="qty">${PR_QTY.rollup.map(n => `<option ${n === d.qty ? 'selected' : ''}>${n}</option>`).join('')}</select></label><input type="hidden" name="size" value="85x200"><p class="note full" style="margin:0">רול-אפ 85×200 ס״מ כולל מתקן ותיק נשיאה.</p>`
    : kind === 'sign' ? `
     <label>גודל<select name="size">${Object.entries(PR.mod.PRINT.sign.sizes).map(([v, o]) => `<option value="${v}">${o.label}</option>`).join('')}</select></label>
     <label>כמות<input name="qty" type="number" min="1" max="30" value="${d.qty}" inputmode="numeric"></label>
     <div id="prin" class="form full" style="margin:0">${PR.mod.INPUTS['sign/' + d.variant].map(inp).join('')}</div>
     <label class="full chk"><input type="checkbox" name="rings" ${d.rings === false ? '' : 'checked'}> עם טבעות לתלייה</label>`
    : `<div id="prin" class="form full" style="margin:0">${['name_he', 'title', 'name_en', 'phone', 'email', 'license'].map(n => `<div data-in="${n}" ${PR.mod.INPUTS['card/' + d.variant].includes(n) ? '' : 'hidden'}>${inp(n)}</div>`).join('')}</div>
     <label>כמות<select name="qty">${PR_QTY.card.map(n => `<option ${n === d.qty ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`}
    <label class="full">הערה למנהל (לא חובה)<input name="note" placeholder="למשל: למה צריך עכשיו"></label>
    <div class="full"><button class="btn pri" type="submit" ${open ? 'disabled' : ''}>שליחה לאישור</button></div></form>
   <p class="note">אחרי אישור ההזמנה נשלחת לשלטי המעצב עם קובץ PDF מוכן להדפסה.</p>
   ${mine.length ? `<h3 class="vt" style="font-size:16px;margin-top:18px">הבקשות שלי</h3><div class="rows">${mine.map(prRow).join('')}</div>` : ''}</div>`);
  prPreview();
}
function prVals(f) {
  const d = Object.fromEntries(new FormData(f)); const kind = f.dataset.kind; const variant = d.variant;
  const keys = PR.mod.INPUTS[kind + '/' + variant]; const details = {};
  for (const k of keys) details[k] = (d[k] || '').trim();
  if (kind === 'sign') details.rings = !!f.elements.rings?.checked;
  if (kind === 'flyer') details.photos = [...(PR.photos || [])];
  return { kind, variant, size: d.size || '90x50', qty: Math.max(1, +d.qty || 1), details, note: d.note?.trim() || null, agent_key: d.for || me, property_id: kind === 'flyer' ? (d.prop || null) : null };
}
function prPreview() {
  const f = $('#prform'); if (!f || !PR.mod) return; const v = prVals(f);
  if (v.kind === 'card') f.querySelectorAll('[data-in]').forEach(el => { el.hidden = !PR.mod.INPUTS['card/' + v.variant].includes(el.dataset.in); });
  $('#prprev').innerHTML = prSvg(v.kind, v.variant, v.details);
  const miss = PR.mod.missing(PR.G, v.kind, v.variant, v.details);
  $('#prwarn').textContent = miss.length ? `התווים ${miss.join(' ')} לא יודפסו – כדאי לכתוב בלעדיהם` : '';
}
const prFirst = r => r.first_by ? `${esc(firstName(ag(r.first_by)?.name || r.first_by))} ${r.first_decision === 'rejected' ? 'לא אישר' + (r.first_reason ? ': ' + esc(r.first_reason) : '') : 'אישר ✓'}` : '';
function prRow(r) {
  const [st, cls] = PR_ST[r.status] || [r.status, 'b-off']; const a = ag(r.agent_key);
  return `<div class="mrow"><div class="grow"><b>${esc(prDesc(r))}</b> <span class="b ${cls}">${st}</span>
   <div class="meta">${esc(r.details?.name_he || a?.name || '')} · ${esc(dmy(r.created_at))}${r.reject_reason ? ' · ' + esc(r.reject_reason) : ''}${r.status === 'sent' ? ' · נשלח ' + esc(dmy(r.sent_at)) : ''}${isAdmin() && r.first_by ? ' · ' + prFirst(r) : ''}</div></div>
   ${r.status === 'pending' && r.agent_key === me && !r.first_by ? `<button class="btn sm q" data-prcancel="${r.id}">ביטול</button>` : ''}</div>`;
}
function viewPrint() {
  if (!PR.mod || !PR.cfg) { prAssets().then(() => tab === 'print' && render()); return `${back('today', 'היום')}<div class="empty">טוען…</div>`; }
  const fin = prFinal();
  const pend = PRN.filter(r => r.status === 'pending'), appr = PRN.filter(r => r.status === 'approved'), done = PRN.filter(r => ['sent', 'rejected', 'cancelled'].includes(r.status)).slice(0, 25);
  const card = r => {
    const acts = fin ? `<button class="btn sm pri" data-prok="${r.id}">אישור ושליחה לדפוס</button><button class="btn sm q" data-prno="${r.id}">לא לאשר</button>`
      : r.first_by ? `<span class="meta">${r.first_by === me ? (r.first_decision === 'rejected' ? 'סימנת: לא לאשר' : 'אישרת') + ' – מחכה לאישור של רן' : prFirst(r)}</span><button class="btn sm q" data-prundo="${r.id}">שינוי</button>`
      : `<button class="btn sm pri" data-pr1="${r.id}">אישור</button><button class="btn sm q" data-prno="${r.id}">לא לאשר</button>`;
    return `<div class="prq"><div class="prth ${r.kind}">${prSvg(r.kind, r.variant, r.details)}</div><div class="grow"><b>${esc(prDesc(r))}</b>
    <div class="meta">${esc(ag(r.agent_key)?.name || r.agent_key)} · ${esc(dmy(r.created_at))}${r.kind === 'sign' ? ' · ' + esc(PR.mod.fmtPhone(r.details?.phone)) : ''}</div>${r.note ? `<div class="meta">הערה: ${esc(r.note)}</div>` : ''}
    ${fin && r.first_by ? `<div class="first ${r.first_decision}">${prFirst(r)}</div>` : ''}
    ${r.send_error ? `<div class="meta" style="color:#9b1c1c">השליחה נכשלה: ${esc(r.send_error.slice(0, 140))}</div>` : ''}
    <div class="acts">${acts}<button class="btn sm q" data-prpdf="${r.id}">PDF</button></div></div></div>`;
  };
  const head = fin ? (PR.cfg.mail ? `באישור שלך נשלח מייל אוטומטית אל <b dir="ltr">${esc(PR.cfg.to)}</b> (שלטי המעצב) עם קבצי ה-PDF.` : `שליחה אוטומטית עוד לא הוגדרה: באישור שלך ייפתח מייל מוכן אל <b dir="ltr">${esc(PR.cfg.to || '')}</b> וקבצי ה-PDF לצירוף.`)
    : 'האישור שלך עובר לרן, והמייל לדפוס יוצא אחרי האישור שלו.';
  return `${back('today', 'היום')}<h2 class="vt">אישורי הדפסה</h2>
  <div class="crumb"><span>${head}</span></div>
  <section class="sec"><h3>ממתינות לאישור${pend.length ? ` <i>${pend.length}</i>` : ''}${fin && pend.length > 1 ? `<button class="btn sm pri" style="margin-inline-start:auto" data-prokall="1">אישור הכל במייל אחד</button>` : ''}</h3>
   ${pend.length ? pend.map(card).join('') : '<div class="rows"><div class="mrow"><span class="meta">אין בקשות שמחכות.</span></div></div>'}</section>
  ${fin && appr.length ? `<section class="sec"><h3>אושרו – לשליחה ידנית <i>${appr.length}</i><button class="btn sm" style="margin-inline-start:auto" data-prmanual="1">פתיחת מייל + קבצים</button></h3><div class="rows">${appr.map(prRow).join('')}</div></section>` : ''}
  <section class="sec"><h3>היסטוריה</h3><div class="rows">${done.length ? done.map(prRow).join('') : '<div class="mrow"><span class="meta">עוד אין.</span></div>'}</div></section>
  <section class="sec"><h3>הזמנה חדשה</h3><div class="rows"><div class="mrow"><span class="grow meta">אפשר להזמין גם עבור סוכן אחר.</span><button class="btn sm" data-a="print">${ic('plus')}הזמנה</button></div></div></section>`;
}
async function prApprove(ids) {
  if (PR.sending) return; PR.sending = true; toast('שולח…');
  try {
    const r = await fetch('/api/print', { method: 'POST', headers: { ...(await authHdr()), 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'approve', ids }) });
    const o = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(o.error === 'send_failed' ? 'המייל לא נשלח – ' + (o.detail || '') : o.error === 'final_only' ? 'רק רן שולח לדפוס בשלב הזה' : (o.error || r.status));
    await prLoad(); render();
    if (o.mode === 'sent') toast(`נשלח לדפוס ✓ (${o.n === 1 ? 'פריט אחד' : o.n + ' פריטים'})`);
    else prManualSheet(o);
  } finally { PR.sending = false; }
}
async function prFirstDecide(id, decision, reason = null) {
  const { error } = await sb.from('crm_print_requests').update({ first_by: decision ? me : null, first_at: decision ? new Date().toISOString() : null, first_decision: decision, first_reason: reason }).eq('id', id).eq('status', 'pending');
  if (error) throw error; await prLoad(); render();
}
async function prPdf(id) {
  const r = await fetch('/api/print?id=' + id, { headers: await authHdr() }); if (!r.ok) throw new Error('PDF ' + r.status);
  const name = (r.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'print.pdf';
  return new File([await r.blob()], name, { type: 'application/pdf' });
}
async function prManualSheet(o) {
  if (!o) { const rows = PRN.filter(r => r.status === 'approved'); if (!rows.length) return; const r = await fetch('/api/print', { method: 'POST', headers: { ...(await authHdr()), 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'approve', ids: rows.map(x => x.id) }) }); o = await r.json(); if (!r.ok) throw new Error(o.error || r.status); }
  PR.manual = o;
  const mailto = `mailto:${o.to}?${o.cc?.length ? 'cc=' + encodeURIComponent(o.cc.join(',')) + '&' : ''}subject=${encodeURIComponent(o.subject)}&body=${encodeURIComponent(o.body)}`;
  sheet(`<div class="sh"><h2>שליחה לדפוס</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <p class="note" style="margin-top:0">השליחה האוטומטית עוד לא הוגדרה, אז זה בשני צעדים:</p>
   <div class="rows">
    <div class="mrow"><div class="grow"><b>1. שיתוף הקבצים והמייל</b><div class="meta">בטלפון: נפתח מסך שיתוף – בוחרים Gmail, הקבצים כבר מצורפים</div></div><button class="btn sm pri" data-a="prShare">שיתוף</button></div>
    <div class="mrow"><div class="grow"><b>או: מייל + הורדת קבצים</b><div class="meta">${o.files.map(esc).join(' · ')}</div></div><button class="btn sm" data-a="prDl">הורדה</button><a class="btn sm" href="${esc(mailto)}">מייל</a></div>
    <div class="mrow"><div class="grow"><b>2. אחרי השליחה</b></div><button class="btn sm" data-a="prMarkSent">סימון כנשלח</button></div></div>
   <label class="full" style="display:block;margin-top:12px;font-size:13px;color:var(--mute)">תוכן המייל<textarea readonly rows="9" style="width:100%">${esc(o.body)}</textarea></label></div>`);
}

/* ---------- Yad2 / Madlan: the agent fills the details and asks; only Ran publishes (the office account) ----------
   Filters before a request reaches Ran (also enforced in the database): exclusive and not expired, every detail
   Yad2/Madlan ask for is filled, one open request per property, at most PORT_MAX open requests per agent. */
/* OFF until Ran opens accounts on the boards (Dec 4 2026: only Madlan so far). Everything stays in the code and the
   database; turning it on = set PORTALS_ON to true. While off: no button, badge, strip, tab or edit fields, and saving
   a property keeps its existing listing details / floors untouched. */
const PORTALS_ON = false;
/* property details (lift, safe room, parking, balcony…) are on regardless: they feed matching against a client's must-haves */
const FEATURES_ON = true;
let PORT = [], PC = [];
const PORTALS = { yad2: 'יד2', madlan: 'מדלן', komo: 'קומו', homeless: 'הומלס', onmap: 'onmap', janglo: 'Janglo' };
const PORTAL_URL = { yad2: 'https://www.yad2.co.il/', madlan: 'https://www.madlan.co.il/', komo: 'https://www.komo.co.il/', homeless: 'https://www.homeless.co.il/', onmap: 'https://www.onmap.co.il/', janglo: 'https://www.janglo.net/' };
const PORT_DEFAULT = ['yad2', 'madlan']; /* pre-ticked in an agent's request */
const bIn = k => /^[a-z]/i.test(PORTALS[k]) ? 'ב-' + PORTALS[k] : 'ב' + PORTALS[k];
const PORT_MAX = 2;
const portAdmin = () => me === 'ran';
const COND = ['חדש מקבלן', 'חדש (עד 10 שנים)', 'משופץ', 'שמור', 'דרוש שיפוץ'];
const POTENTIAL = ['אין', 'תמ״א 38', 'פינוי-בינוי', 'זכויות בנייה', 'אחר'];
const YN = v => v === true ? 'יש' : v === false ? 'אין' : '';
const ynOf = v => v === 'יש' || v === 'כן' ? true : v === 'אין' || v === 'לא' ? false : null;
async function portLoad() { if (!PORTALS_ON) { PORT = []; return; } const { data, error } = await sb.from('crm_portal_requests').select('*').order('created_at', { ascending: false }).limit(300); PORT = error ? [] : data; }
const portOn = p => Object.keys(PORTALS).filter(k => p.portals?.[k]);
const portLabel = p => { const o = portOn(p); return o.length > 3 ? o.slice(0, 2).map(k => PORTALS[k]).join(' + ') + ` +${o.length - 2}` : o.map(k => PORTALS[k]).join(' + '); };
const portWhere = ks => { const w = ks.map(bIn); return w.length > 1 ? w.slice(0, -1).join(', ') + ' ו' + w[w.length - 1] : w[0] || ''; };
const portBadge = p => PORTALS_ON && portOn(p).length ? `<span class="b b-pt">${portLabel(p)}</span>` : '';
const portOpen = id => PORT.find(r => r.property_id === id && r.status === 'pending');
const exclValid = p => !!p.exclusive && (!p.exclUntil || String(p.exclUntil) >= todayISO());
function portMissing(p) {
  const L = p.listing || {}; const m = []; const need = (ok, label) => { if (!ok) m.push(label); };
  const yn = v => typeof v === 'boolean';
  need(p.title, 'כותרת'); need(p.hood, 'שכונה'); need(/\d/.test(p.address || ''), 'כתובת עם מספר בית');
  need(p.price, 'מחיר'); need(p.rooms, 'חדרים'); need(p.sqm, 'גודל במ״ר');
  need(p.floor != null && p.floor !== '', 'קומה'); need(p.total, 'קומות בבניין');
  need(L.condition, 'מצב הנכס'); need(L.entry, 'תאריך כניסה');
  need(yn(L.elevator), 'מעלית'); need(yn(L.mamad), 'ממ״ד'); need(yn(L.storage), 'מחסן');
  need(L.parking != null && L.parking !== '', 'חניה'); need(yn(L.balcony), 'מרפסת');
  if (L.balcony) { need(L.balconySqm, 'גודל המרפסת'); need(yn(L.sukkah), 'מרפסת סוכה כן/לא'); }
  need(L.potential, 'פוטנציאל בנייה (או "אין")');
  if (L.potential && L.potential !== 'אין') need(String(L.potentialNote || '').trim(), 'פירוט הפוטנציאל');
  need(String(p.desc || '').trim().length >= 60, 'תיאור של 2–3 שורות לפחות');
  need((p.photos || []).length >= 4, 'לפחות 4 תמונות');
  return m;
}
function portFeatures(p) {
  const L = p.listing || {}; const f = [];
  if (L.balcony) f.push(`${L.sukkah ? 'מרפסת סוכה' : 'מרפסת'}${L.balconySqm ? ' ' + L.balconySqm + ' מ״ר' : ''}`);
  if (L.elevator) f.push('מעלית'); if (L.mamad) f.push('ממ״ד'); if (L.storage) f.push('מחסן');
  if (L.parking && L.parking !== '0') f.push(L.parking === '1' ? 'חניה' : `${L.parking} חניות`);
  return f;
}
/* everything the Yad2 / Madlan form asks, in its order; the description also carries balcony and building potential */
function portText(p) {
  const L = p.listing || {}; const a = ag(p.owner) || {};
  const m = String(p.address || '').trim().match(/^(.*?)\s*(\d+[א-ת]?)\s*$/); const street = m ? m[1] : p.address || '', num = m ? m[2] : '';
  const feats = portFeatures(p); const pot = L.potential && L.potential !== 'אין' ? `פוטנציאל: ${L.potential}${L.potentialNote ? ' – ' + L.potentialNote : ''}` : '';
  const desc = [String(p.desc || '').trim(), feats.length ? 'בנכס: ' + feats.join(', ') + '.' : '', pot].filter(Boolean).join('\n');
  const rows = [['עסקה', p.deal || 'מכירה'], ['סוג נכס', p.type], ['עיר', 'ירושלים'], ['שכונה', p.hood], ['רחוב', street], ['מספר בית', num],
    ['קומה', p.floor != null && p.floor !== '' ? p.floor : ''], ['קומות בבניין', p.total], ['חדרים', p.rooms], ['גודל (מ״ר)', p.sqm], ['מצב הנכס', L.condition],
    ['מעלית', YN(L.elevator)], ['ממ״ד', YN(L.mamad)], ['מחסן', YN(L.storage)], ['חניה', L.parking === '0' ? 'אין' : L.parking || ''],
    ['מרפסת', L.balcony ? [L.sukkah ? 'סוכה' : '', L.balconySqm ? L.balconySqm + ' מ״ר' : ''].filter(Boolean).join(', ') || 'יש' : L.balcony === false ? 'אין' : ''],
    ['כניסה', L.entry], ['מחיר (₪)', p.price || ''], ['איש קשר', [a.name, a.phone].filter(Boolean).join(' · ')], ['רישיון תיווך', a.license || '']];
  return { rows: rows.map(([k, v]) => [k, v == null ? '' : String(v)]), desc };
}
function portFields(p) {
  if (!PORTALS_ON && !FEATURES_ON) return '';
  const L = p.listing || {}; const ynSel = (n, v, o = ['יש', 'אין']) => `<select name="${n}"><option value="">—</option>${o.map(x => `<option ${YN(v) === x || (v === true && x === 'כן') || (v === false && x === 'לא') ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
  return `<details class="full pfx" ${p.exclusive || !PORTALS_ON ? 'open' : ''}><summary>${PORTALS_ON ? 'פרטים לפרסום ביד2 ובמדלן' : 'פרטי הנכס – מעלית, ממ״ד, חניה, מרפסת…'}</summary><div class="form" style="margin-top:8px">
   <label>קומות בבניין<input name="total" inputmode="numeric" value="${esc(p.total ?? '')}"></label>
   <label>מצב הנכס<select name="L_condition"><option value="">—</option>${COND.map(x => `<option ${L.condition === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
   <label>כניסה<input name="L_entry" value="${esc(L.entry || '')}" placeholder="מיידית / גמיש / 1.3.2027"></label>
   <label>חניה<select name="L_parking"><option value="">—</option>${[['0', 'אין'], ['1', '1'], ['2', '2'], ['3', '3 ומעלה']].map(([v, l]) => `<option value="${v}" ${L.parking === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
   <label>מעלית${ynSel('L_elevator', L.elevator)}</label><label>ממ״ד${ynSel('L_mamad', L.mamad)}</label><label>מחסן${ynSel('L_storage', L.storage)}</label>
   <label>מרפסת${ynSel('L_balcony', L.balcony)}</label>
   <label>גודל המרפסת (מ״ר)<input name="L_balconySqm" inputmode="numeric" value="${esc(L.balconySqm || '')}"></label>
   <label>מרפסת סוכה${ynSel('L_sukkah', L.sukkah, ['כן', 'לא'])}</label>
   <label>פוטנציאל בנייה<select name="L_potential"><option value="">—</option>${POTENTIAL.map(x => `<option ${L.potential === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
   <label>פירוט הפוטנציאל<input name="L_potentialNote" value="${esc(L.potentialNote || '')}" placeholder="שלב, יזם, היתר…"></label>
   <p class="note full" style="margin:0">${PORTALS_ON ? 'הפרטים האלה נדרשים כדי לבקש פרסום. המרפסת והפוטנציאל ייכנסו גם לטקסט של המודעה.' : 'לפי הפרטים האלה הנכס מותאם ללקוחות: לקוח שחייב מעלית לא יקבל הצעה לנכס שסומן "אין מעלית".'}</p></div></details>`;
}
function portRead(d, old = {}) {
  if (!PORTALS_ON && !FEATURES_ON) return { total: old.total ?? null, listing: old.listing || {} };
  const L0 = old.listing || {};
  return { total: d.total ? +String(d.total).replace(/\D/g, '') || null : null,
    listing: { ...(old.listing || {}), condition: d.L_condition || '', entry: (d.L_entry || '').trim(), parking: d.L_parking || '', elevator: ynOf(d.L_elevator), mamad: ynOf(d.L_mamad), storage: ynOf(d.L_storage),
      balcony: ynOf(d.L_balcony), balconySqm: (d.L_balconySqm || '').replace(/[^\d.]/g, ''), sukkah: ynOf(d.L_sukkah), potential: d.L_potential || '', potentialNote: (d.L_potentialNote || '').trim(), descEn: d.desc === old.desc && d.L_potentialNote === L0.potentialNote ? L0.descEn || '' : '' } };
}
function portBox(p) {
  if (!PORTALS_ON) return '';
  const on = portOn(p), open = portOpen(p.id), ed = canEdit(p);
  if (!on.length && !open && !ed && !portAdmin()) return '';
  const miss = portMissing(p);
  const st = on.length ? `מפורסם ${portWhere(on)}` : open ? `ממתין להעלאה ${portWhere(open.portals)} – רן יעלה` : 'עוד לא מפורסם בלוחות';
  const links = on.filter(k => p.portals[k]?.url).map(k => `<a class="btn sm" href="${esc(p.portals[k].url)}" target="_blank" rel="noopener">למודעה ב${PORTALS[k]}</a>`).join('');
  const act = portAdmin() ? `<button class="btn sm pri" data-portpub="${esc(p.id)}">${on.length ? 'עדכון / הורדה' : 'העלאה'}</button>`
    : open ? (open.agent_key === me ? `<button class="btn sm q" data-portcancel="${open.id}">ביטול הבקשה</button>` : '')
    : ed && on.length < Object.keys(PORTALS).length ? `<button class="btn sm" data-portreq="${esc(p.id)}">בקשה לפרסום</button>` : '';
  const hint = !portAdmin() && ed && !open && on.length < Object.keys(PORTALS).length ? (!exclValid(p) ? 'בקשה אפשרית רק לנכס בבלעדיות בתוקף.' : miss.length ? `חסרים ${miss.length} פרטים לבקשה.` : '') : '';
  return `<div class="box"><div class="row"><div class="grow"><b>פרסום בלוחות</b><div class="note">${esc(st)}${hint ? ' · ' + esc(hint) : ''}</div></div>${act}</div>${links ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${links}</div>` : ''}</div>`;
}
function portReqSheet(id) {
  const p = props[id]; const miss = portMissing(p); const open = portOpen(id);
  const mineOpen = PORT.filter(r => r.agent_key === me && r.status === 'pending');
  const rules = [[exclValid(p), p.exclusive ? 'הבלעדיות הסתיימה – צריך לחדש אותה (ולעדכן את התאריך בנכס)' : 'אפשר לבקש רק לנכס בבלעדיות של המשרד'],
    [!open, 'כבר יש בקשה פתוחה לנכס הזה'], [mineOpen.length < PORT_MAX, `יש לך כבר ${PORT_MAX} בקשות פתוחות – אפשר לשלוח חדשה אחרי שרן יטפל באחת`],
    [!miss.length, 'חסר: ' + miss.join(', ')]];
  const bad = rules.filter(r => !r[0]);
  sheet(`<div class="sh"><h2>בקשה לפרסום בלוחות</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <p class="note" style="margin-top:0">רן מעלה את המודעות בחשבון של המשרד. הבקשה נשלחת רק כשהנכס בבלעדיות וכל הפרטים מלאים.</p>
   <div class="rows">${bad.length ? bad.map(([, t]) => `<div class="mrow"><span class="grow" style="color:#9b1c1c">✗ ${esc(t)}</span></div>`).join('') : '<div class="mrow"><span class="grow">✓ הכל מוכן</span></div>'}</div>
   ${miss.length && canEdit(p) ? `<p><button class="btn" data-a="edit" data-id="${esc(id)}">${ic('edit')}השלמת הפרטים</button></p>` : ''}
   <form id="portform" class="form" style="margin-top:12px">
    <div class="full" style="display:flex;gap:4px 16px;flex-wrap:wrap">${Object.entries(PORTALS).map(([k, l]) => `<label class="chk"><input type="checkbox" name="portals" value="${k}" ${p.portals?.[k] ? 'disabled' : PORT_DEFAULT.includes(k) ? 'checked' : ''}>${l}${p.portals?.[k] ? ' (כבר שם)' : ''}</label>`).join('')}</div>
    <p class="note full" style="margin:0">Janglo מיועד לקהל דובר אנגלית – הנוסח באנגלית נוצר אוטומטית.</p>
    <label class="full">הערה לרן (לא חובה)<input name="note" placeholder="למשל: הבעלים מבקש להעלות עד יום ראשון"></label>
    <div class="full"><button class="btn pri" type="submit" ${bad.length ? 'disabled' : ''}>שליחת בקשה</button></div></form></div>`);
  $('#sheet').dataset.portid = id;
}
function portPubSheet(id, rid) {
  const p = props[id]; const r = rid ? PORT.find(x => x.id === rid) : portOpen(id); const miss = portMissing(p); const t = portText(p);
  PC = [...t.rows.map(x => x[1]), t.desc, t.rows.filter(x => x[1]).map(x => x[0] + ': ' + x[1]).join('\n') + '\n\n' + t.desc];
  const want = k => !!(p.portals?.[k] || (r ? r.portals.includes(k) : PORT_DEFAULT.includes(k)));
  sheet(`<div class="sh"><h2>${esc(p.title)}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <p class="note" style="margin-top:0">${esc(ag(p.owner)?.name || '')}${r ? ` · ביקש ${portWhere(r.portals)} ב-${esc(dmy(r.created_at))}${r.note ? ' · ' + esc(r.note) : ''}` : ''}</p>
   ${miss.length ? `<div class="crumb"><span>חסר: ${esc(miss.join(', '))}</span></div>` : ''}
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px"><button class="btn pri" data-copyk="${PC.length - 1}">${ic('copy')}העתקת הכל</button><button class="btn" data-portzip="${esc(id)}">${ic('cam')}הורדת ${(p.photos || []).length} תמונות</button>
    ${Object.keys(PORTALS).filter(k => want(k) || !r).map(k => `<a class="btn sm" href="${PORTAL_URL[k]}" target="_blank" rel="noopener">${PORTALS[k]}</a>`).join('')}</div>
   <div class="box"><div class="rows">${t.rows.map(([k, v], i) => `<div class="mrow"><span class="meta" style="min-width:96px">${esc(k)}</span><b class="grow">${esc(v) || '<span style="color:#9b1c1c">חסר</span>'}</b>${v ? `<button class="btn sm q" data-copyk="${i}" aria-label="העתקת ${esc(k)}">${ic('copy')}</button>` : ''}</div>`).join('')}</div>
    <h3 style="margin-top:12px">תיאור למודעה</h3><p class="desc">${esc(t.desc)}</p><button class="btn sm" data-copyk="${t.rows.length}">${ic('copy')}העתקת התיאור</button></div>
   ${want('janglo') || p.listing?.descEn ? `<div class="box" dir="ltr"><h3 dir="rtl">Janglo – באנגלית</h3><div id="enBox">${p.listing?.descEn ? `<p class="desc" style="white-space:pre-line">${esc(portEnglish(p))}</p><button class="btn sm" data-copyen="1">${ic('copy')}Copy</button> <button class="btn sm q" data-porten="${esc(id)}">תרגום מחדש</button>` : `<button class="btn" data-porten="${esc(id)}">יצירת נוסח באנגלית</button>`}</div></div>` : ''}
   <form id="pubform" class="form">
    ${Object.entries(PORTALS).map(([k, l]) => `<label class="chk"><input type="checkbox" name="on_${k}" ${want(k) ? 'checked' : ''}>עלה ל${l}</label><label>קישור למודעה ב${l} (לא חובה)<input name="url_${k}" dir="ltr" inputmode="url" value="${esc(p.portals?.[k]?.url || '')}"></label>`).join('')}
    <div class="full" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" type="submit">שמירה</button>${r ? `<button class="btn q" type="button" data-portno="${r.id}">לא להעלות</button>` : ''}</div></form>
   <p class="note">אחרי השמירה הסוכן רואה שהנכס עלה, ובכרטיס הנכס מופיעה התווית.</p></div>`);
  const s = $('#sheet'); s.dataset.portid = id; s.dataset.rid = r?.id || '';
}
/* Janglo: English listing – facts from the CRM, description translated by /api/translate (Workers AI), cached on the property */
function portEnglish(p) {
  const L = p.listing || {}; const a = ag(p.owner) || {};
  const head = p.site?.title_en || factsEn(p).replace(/^./, c => c.toUpperCase());
  const facts = [hoodEn(p.hood) ? hoodEn(p.hood).replace(/^the /, '') + ', Jerusalem' : 'Jerusalem', p.rooms && p.rooms + ' rooms', sqmEn(p), p.floor != null && p.floor !== '' ? `floor ${p.floor}${p.total ? ' of ' + p.total : ''}` : ''].filter(Boolean).join(' · ');
  return `${head}\n${facts}\nPrice: ${priceEn(p.price)}${p.exclusive ? ' · exclusive to KINGS' : ''}\n\n${L.descEn || ''}\n\n${[a.nameEn || a.name, a.phone].filter(Boolean).join(' · ')}\nKINGS Jerusalem Luxury Real Estate${p.onSite ? '\n' + SITE + p.id + '?lang=en' : ''}`;
}
async function portTranslate(id) {
  const p = props[id]; const box = $('#enBox'); if (box) box.innerHTML = '<p class="note">מתרגם…</p>';
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch('/api/translate', { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: portText(p).desc }) });
  const j = await res.json().catch(() => ({})); if (!res.ok || !j.en) { if (box) box.innerHTML = `<button class="btn" data-porten="${esc(id)}">יצירת נוסח באנגלית</button>`; return toast('התרגום נכשל' + (j.message ? ': ' + j.message : '')); }
  const listing = { ...(p.listing || {}), descEn: j.en };
  const { data, error } = await sb.from('crm_properties').update({ listing }).eq('id', id).select().single(); if (error) throw error;
  props[id] = { ...fromProp(data), priv: p.priv };
  const s = $('#sheet'); portPubSheet(id, s.dataset.rid || undefined); toast('נוצר נוסח באנגלית – כדאי לעבור עליו');
}
async function portZip(id) {
  const p = props[id]; if (!(p.photos || []).length) return toast('אין תמונות'); toast('מכין את התמונות…');
  const { default: JSZip } = await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm');
  const z = new JSZip();
  for (const [i, s] of p.photos.entries()) {
    const r = await fetch('https://wsrv.nl/?url=' + encodeURIComponent(purl(s)) + '&w=1920&h=1920&fit=inside&we&output=jpg&q=86');
    if (r.ok) z.file(String(i + 1).padStart(2, '0') + '.jpg', await r.blob());
  }
  const b = await z.generateAsync({ type: 'blob' }); const l = document.createElement('a');
  l.href = URL.createObjectURL(b); l.download = (String(p.title || 'נכס').replace(/[^\p{L}\d ]+/gu, '').trim().slice(0, 40) || 'נכס') + '.zip';
  document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 30000);
}
function portStrip() {
  if (!PORTALS_ON || TV.as) return '';
  if (portAdmin()) { const n = PORT.filter(r => r.status === 'pending' && props[r.property_id]).length; return n ? `<button class="strip gold" data-tab="portals"><span><b>פרסום בלוחות:</b> ${n === 1 ? 'בקשה אחת מחכה' : n + ' בקשות מחכות'} להעלאה</span><span>›</span></button>` : ''; }
  return PORT.filter(r => r.agent_key === me && ['published', 'rejected'].includes(r.status) && daysSince(r.decided_at) <= 3 && props[r.property_id])
    .map(r => `<button class="strip" data-open="${esc(r.property_id)}"><span>${r.status === 'published' ? '✓ ' : ''}${esc(props[r.property_id].title)} – <b>${r.status === 'published' ? 'עלה ' + portWhere(r.portals) : 'לא יעלה'}</b>${r.reject_reason ? ': ' + esc(r.reject_reason) : ''}</span><span>›</span></button>`).join('');
}
function viewPortals() {
  if (!PORTALS_ON) return `${back('today', 'היום')}<p class="note">פרסום בלוחות עוד לא פעיל.</p>`;
  const pend = PORT.filter(r => r.status === 'pending' && props[r.property_id]);
  const live = all().filter(p => portOn(p).length).sort((a, b) => String(b.created).localeCompare(String(a.created)));
  const done = PORT.filter(r => r.status !== 'pending' && props[r.property_id]).slice(0, 20);
  const ST = { published: 'עלה', rejected: 'לא אושר', cancelled: 'בוטל' };
  const th = p => p.photos?.[0] ? `<img class="pt-th" src="${esc(thumb(p.photos[0], 160))}" alt="">` : '';
  return `${back('today', 'היום')}<h2 class="vt">פרסום בלוחות</h2>
  <div class="crumb"><span>סוכנים יכולים לבקש רק לנכס בבלעדיות שכל הפרטים שלו מלאים, ועד ${PORT_MAX} בקשות פתוחות לכל סוכן. מסמנים "עלה" אחרי ההעלאה, והסוכן רואה את זה.</span></div>
  <section class="sec"><h3>ממתינות להעלאה${pend.length ? ` <i>${pend.length}</i>` : ''}</h3><div class="rows">${pend.length ? pend.map(r => { const p = props[r.property_id]; return `<div class="mrow">${th(p)}<div class="grow"><b>${esc(p.title)}</b><div class="meta">${esc(ag(r.agent_key)?.name || r.agent_key)} · ${esc(dmy(r.created_at))} · ${r.portals.map(k => PORTALS[k]).join(' + ')}</div>${r.note ? `<div class="meta">הערה: ${esc(r.note)}</div>` : ''}</div><button class="btn sm pri" data-portpub="${esc(p.id)}" data-rid="${r.id}">להעלאה</button></div>`; }).join('') : '<div class="mrow"><span class="meta">אין בקשות שמחכות.</span></div>'}</div></section>
  <section class="sec"><h3>מפורסמים עכשיו${live.length ? ` <i>${live.length}</i>` : ''}</h3><div class="rows">${live.length ? live.map(p => `<div class="mrow" data-portpub="${esc(p.id)}">${th(p)}<div class="grow"><b>${esc(p.title)}</b><div class="meta">${portLabel(p)} · ${esc(ag(p.owner)?.name || '')}</div></div><span class="chev">›</span></div>`).join('') : '<div class="mrow"><span class="meta">עוד אין.</span></div>'}</div></section>
  ${done.length ? `<section class="sec"><h3>היסטוריה</h3><div class="rows">${done.map(r => `<div class="mrow" data-open="${esc(r.property_id)}"><div class="grow"><b>${esc(props[r.property_id].title)}</b><div class="meta">${esc(ag(r.agent_key)?.name || '')} · ${ST[r.status] || r.status}${r.reject_reason ? ': ' + esc(r.reject_reason) : ''} · ${esc(dmy(r.decided_at || r.created_at))}</div></div></div>`).join('')}</div></section>` : ''}`;
}

/* ---------- feedback (pilot): any agent, any screen – record what's wrong or what to improve ----------
   Saved with the screen's context (+ screenshot) and a transcript, for Ran (and Claude) to go through. */
const AF = { rec: null, chunks: [], stream: null, t0: 0, timer: null, blob: null, shot: null, ctx: null, page: '', sending: false, dur: 0 };
const AF_MAX = 180;
function afContext() {
  const S = $('#sheet'); const open = $('#ov').classList.contains('on');
  const tabName = { today: 'היום', props: 'נכסים', clients: 'לקוחות', market: 'שוק', inbox: 'נכסים שהתקבלו', recruit: 'הזדמנויות', team: 'הצוות', print: 'אישורי הדפסה', portals: 'פרסום בלוחות', appfb: 'משובים מהסוכנים' }[tab] || tab;
  const sheetTitle = open ? (S.querySelector('.sh h2')?.textContent || '').trim() : '';
  const page = tabName + (sheetTitle ? ' › ' + sheetTitle : '');
  const ctx = { tab, tabName, sheet: open ? { title: sheetTitle, data: { ...S.dataset }, form: S.querySelector('form')?.id || null } : null,
    scrollY: Math.round(open ? (S.querySelector('.sbody')?.scrollTop || 0) : scrollY), viewport: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
    ua: navigator.userAgent, standalone: matchMedia('(display-mode: standalone)').matches, url: location.href, viewAs: (typeof TV !== 'undefined' && TV.as) || null,
    filters: { props: typeof F !== 'undefined' ? F : null, market: typeof MF !== 'undefined' ? MF : null }, at: new Date().toISOString() };
  return { page, ctx };
}
async function afShot() {
  try {
    if (!window.html2canvas) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'; sc.onload = ok; sc.onerror = no; document.head.append(sc); });
    const c = await Promise.race([
      window.html2canvas(document.body, { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight, windowWidth: innerWidth, windowHeight: innerHeight, scale: Math.min(1.5, devicePixelRatio || 1), useCORS: true, logging: false, backgroundColor: '#f4f1ea', ignoreElements: el => el.id === 'afBtn' || el.id === 'afPanel' }),
      new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 6000))]);
    let q = 0.6, url = c.toDataURL('image/jpeg', q);
    while (url.length > 1400000 && q > 0.2) { q -= 0.15; url = c.toDataURL('image/jpeg', q); }
    return url.length < 1400000 ? url : null;
  } catch (_) { return null; }
}
async function afOpen() {
  const btn = $('#afBtn'); if (btn.classList.contains('busy')) return;
  if (!me) return toast('צריך להתחבר קודם');
  btn.classList.add('busy');
  const { page, ctx } = afContext(); AF.page = page; AF.ctx = ctx; AF.blob = null; AF.shot = await afShot();
  btn.classList.remove('busy');
  $('#afPanel').innerHTML = `<div class="box"><div class="hd"><h2>משוב על המסך</h2><button class="x" data-af="close" aria-label="סגירה">×</button></div>
   <div class="where">המסך: <b>${esc(page)}</b></div>
   <div class="afrec"><button class="mic" data-af="rec" aria-label="התחלת הקלטה">הקלטה</button><div><div class="t" id="afT">0:00</div><div class="s" id="afS">לוחצים "הקלטה", מסבירים מה לא עובד או מה לשפר, ולוחצים "שליחה" (עד 3 דקות)</div></div></div>
   <div id="afPlay"></div>
   <textarea id="afNote" placeholder="אפשר גם (או רק) לכתוב כאן"></textarea>
   ${AF.shot ? `<label class="afshot"><input type="checkbox" id="afWithShot" checked><img src="${AF.shot}" alt="">לצרף צילום של המסך</label>` : ''}
   <div class="acts"><button class="btn pri" data-af="send">שליחה</button><button class="btn q" data-af="close">ביטול</button></div></div>`;
  $('#afPanel').classList.add('on');
}
function afStopTracks() { AF.stream?.getTracks().forEach(t => t.stop()); AF.stream = null; clearInterval(AF.timer); }
function afClose() { if (AF.rec?.state === 'recording') { AF.rec.onstop = null; AF.rec.stop(); } afStopTracks(); $('#afPanel').classList.remove('on'); $('#afPanel').innerHTML = ''; }
async function afToggle() {
  const b = $('#afPanel [data-af=rec]');
  if (AF.rec?.state === 'recording') { AF.rec.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return toast('הדפדפן לא תומך בהקלטה – אפשר לכתוב');
  try { AF.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); }
  catch (_) { return toast('אין גישה למיקרופון – אפשר לאשר בהגדרות או לכתוב'); }
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
  AF.rec = new MediaRecorder(AF.stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
  AF.chunks = []; AF.blob = null; $('#afPlay').innerHTML = '';
  AF.rec.ondataavailable = e => e.data.size && AF.chunks.push(e.data);
  AF.rec.onstop = () => {
    AF.dur = Math.round((Date.now() - AF.t0) / 1000);
    afStopTracks(); AF.blob = new Blob(AF.chunks, { type: AF.rec.mimeType || 'audio/webm' });
    b.classList.remove('on'); b.textContent = 'מחדש'; b.setAttribute('aria-label', 'הקלטה מחדש');
    $('#afS').textContent = 'ההקלטה מוכנה – אפשר לשמוע ולשלוח';
    $('#afPlay').innerHTML = `<audio controls src="${URL.createObjectURL(AF.blob)}"></audio>`;
  };
  AF.rec.start(1000); AF.t0 = Date.now(); b.classList.add('on'); b.textContent = 'עצירה'; b.setAttribute('aria-label', 'עצירת ההקלטה'); $('#afS').textContent = 'מקליט… כשמסיימים לוחצים "שליחה"';
  AF.timer = setInterval(() => { const t = Math.floor((Date.now() - AF.t0) / 1000); const el = $('#afT'); if (el) el.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; if (t >= AF_MAX && AF.rec?.state === 'recording') AF.rec.stop(); }, 250);
}
async function afSend() {
  if (AF.sending) return;
  /* pressing send while recording: stop, keep what was recorded, and send it */
  if (AF.rec?.state === 'recording') await new Promise(ok => { const done = AF.rec.onstop; AF.rec.onstop = () => { done?.(); ok(); }; AF.rec.stop(); });
  const note = ($('#afNote')?.value || '').trim();
  if (!AF.blob && !note) return toast('צריך להקליט או לכתוב משהו');
  AF.sending = true; const sb_ = $('#afPanel [data-af=send]'); sb_.disabled = true; sb_.textContent = 'שומר…';
  try {
    let audio = null, transcript = null;
    if (AF.blob) {
      audio = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(AF.blob); });
      try {
        const r = await fetch('/api/voice?kind=feedback', { method: 'POST', headers: { ...(await authHdr()), 'Content-Type': AF.blob.type }, body: AF.blob });
        if (r.ok) transcript = (await r.json()).text || null;
      } catch (_) { }
    }
    const withShot = $('#afWithShot') ? $('#afWithShot').checked : false;
    const { error } = await sb.from('crm_feedback').insert({ agent_key: me, page: AF.page, context: AF.ctx, note: note || null, transcript, audio, audio_type: AF.blob?.type || null, duration_s: AF.blob ? AF.dur : null, shot: withShot ? AF.shot : null });
    if (error) throw error;
    afClose(); toast('תודה! המשוב נשמר ✓');
    if (isAdmin()) { AFL.list = null; if (tab === 'appfb') render(); }
  } catch (e) { toast('השמירה נכשלה: ' + (e.message || e)); sb_.disabled = false; sb_.textContent = 'שליחה'; }
  finally { AF.sending = false; }
}
document.addEventListener('click', e => {
  if (e.target.closest('#afBtn')) { afOpen(); return; }
  const t = e.target.closest('#afPanel [data-af]'); if (t) { const a = t.dataset.af; if (a === 'close') afClose(); if (a === 'rec') afToggle(); if (a === 'send') afSend(); return; }
  if (e.target.id === 'afPanel') afClose();
});

/* admin: the feedback list */
const AFL = { list: null, show: 'new', loading: false };
async function afLoad() {
  if (AFL.loading) return; AFL.loading = true;
  const { data, error } = await sb.from('crm_feedback').select('id,created_at,agent_key,page,context,note,transcript,audio_type,duration_s,status,admin_note,resolved_at').order('created_at', { ascending: false }).limit(300);
  AFL.loading = false; AFL.list = error ? [] : data; if (tab === 'appfb') render();
}
function viewAppFeedback() {
  if (!AFL.list) { afLoad(); return `${back('today', 'היום')}<div class="empty">טוען…</div>`; }
  const rows = AFL.list.filter(f => AFL.show === 'all' || f.status === 'new');
  const n = AFL.list.filter(f => f.status === 'new').length;
  return `${back('today', 'היום')}<h2 class="vt">משובים מהסוכנים</h2>
   ${n ? `<div class="crumb"><span>כל המשובים החדשים בטקסט אחד, מוכן להדבקה בשיחה עם Claude.</span><button class="btn sm pri" data-a="afCopy" style="margin-inline-start:auto">העתקה ל-Claude (${n})</button></div>` : ''}
   <div class="seg">${[['new', `חדשים${n ? ` (${n})` : ''}`], ['all', 'הכל']].map(([k, l]) => `<button class="${AFL.show === k ? 'on' : ''}" data-afshow="${k}">${l}</button>`).join('')}</div>
   ${rows.length ? rows.map(f => `<div class="prq afitem"><div class="grow">
     <b>${esc(ag(f.agent_key)?.name || f.agent_key)}</b> <span class="meta">· ${esc(dmy(f.created_at))} ${esc(new Date(f.created_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }))}</span>${f.status !== 'new' ? ` <span class="b b-site">${f.status === 'done' ? 'טופל' : 'לא לטיפול'}</span>` : ''}
     <div class="ctx">מסך: ${esc(f.page || '')}${f.duration_s ? ` · הקלטה ${f.duration_s} שנ׳` : ''}</div>
     ${f.transcript ? `<div class="tr">🎙 ${esc(f.transcript)}</div>` : f.audio_type ? '<div class="ctx">(בלי תמלול – אפשר להאזין)</div>' : ''}
     ${f.note ? `<div class="tr">✍️ ${esc(f.note)}</div>` : ''}
     <div id="afx-${f.id}"></div>
     <div class="acts">${f.audio_type ? `<button class="btn sm" data-afplay="${f.id}">▶ האזנה</button>` : ''}<button class="btn sm q" data-afshot="${f.id}">צילום מסך</button>
      ${f.status === 'new' ? `<button class="btn sm pri" data-afdone="${f.id}">טופל ✓</button>` : `<button class="btn sm q" data-afreopen="${f.id}">החזרה לחדשים</button>`}</div></div></div>`).join('')
     : `<div class="rows"><div class="mrow"><span class="meta">${AFL.show === 'new' ? 'אין משובים חדשים.' : 'עוד אין משובים.'}</span></div></div>`}`;
}
/* everything new, as one text to paste into a chat with Claude (screenshots/audio stay in crm_feedback, by id) */
function afBundle() {
  const rows = (AFL.list || []).filter(f => f.status === 'new').slice().reverse();
  const t = d => new Date(d).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return [`משובים מהסוכנים ב-CRM (${rows.length}) – תעבור עליהם, תסביר מה הבעיה בכל אחד ותציע תיקונים.`,
    'צילומי מסך והקלטות נמצאים בטבלה crm_feedback לפי ה-id.', '',
    ...rows.map((f, i) => { const c = f.context || {}; const sh = c.sheet ? ` · חלון: ${c.sheet.title || ''}${c.sheet.data && Object.keys(c.sheet.data).length ? ' ' + JSON.stringify(c.sheet.data) : ''}` : '';
      return [`${i + 1}. ${ag(f.agent_key)?.name || f.agent_key} · ${t(f.created_at)} · מסך: ${f.page || c.tabName || ''}${sh}`,
        f.transcript ? `   הקלטה (${f.duration_s || '?'} שנ׳): ${f.transcript}` : f.audio_type ? '   הקלטה בלי תמלול' : '',
        f.note ? `   כתב: ${f.note}` : '', `   מכשיר: ${c.viewport || ''}${/iPhone|iPad/.test(c.ua || '') ? ' · iPhone' : /Android/.test(c.ua || '') ? ' · Android' : ''}${c.standalone ? ' · אפליקציה מהמסך הראשי' : ''} · id: ${f.id}`].filter(Boolean).join('\n'); })].join('\n');
}
async function afFetch(id, col) { const { data, error } = await sb.from('crm_feedback').select(col).eq('id', id).single(); if (error) throw error; return data[col]; }

/* ---------- agents update their own details (email, phone, license, ID, photo) in the CRM ----------
   The details are saved at once (crm_update_my_details: CRM + signing app; the site reads email/phone/English name live)
   and management sees them under הצוות with an undo. A photo (and a free note) waits in crm_profile_updates for management,
   who passes it to Claude in one tap to be prepared for the team page. */
let PU = null;
const PU_F = [['email', 'מייל', 'email', 'ltr'], ['phone', 'טלפון נייד', 'tel', 'ltr'], ['license', 'מספר רישיון תיווך', 'text', 'ltr'], ['id_number', 'מספר ת״ז (להסכמי התיווך)', 'text', 'ltr'], ['name_en', 'השם באנגלית (לאתר ולשלטים)', 'text', 'ltr']];
async function puLoad() { const { data, error } = await sb.from('crm_profile_updates').select('id,created_at,agent_key,fields,note,status,has_photo,seen_at').order('created_at', { ascending: false }).limit(200); PU = error ? [] : data; }
function puSheet() {
  const a = ag(me) || {}; const g = gapsOf(a, true).map(x => x.k);
  const want = new Set([...(g.includes('email') || g.includes('site') ? ['email'] : []), ...(g.includes('phone') ? ['phone'] : []), ...(g.includes('license') || g.includes('sign') ? ['license'] : []), ...(g.includes('id') || g.includes('sign') ? ['id_number'] : [])]);
  const photo = g.includes('photo') || g.includes('site');
  sheet(`<div class="sh"><h2>עדכון הפרטים שלי</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <p class="note" style="margin-top:0">ממלאים רק מה שצריך לעדכן. הפרטים נשמרים מיד – באתר, ב-CRM ובאפליקציית ההחתמות. תמונה עוברת קודם לרן, לסידור לפני שהיא עולה לאתר.</p>
   <form id="puform" class="form">${PU_F.map(([k, l, type, dir]) => `<label class="full">${l}${want.has(k) ? ' <span class="late">חסר</span>' : ''}<input name="${k}" type="${type}" dir="${dir}" placeholder="${esc(({ email: a.email, phone: a.phone, license: a.license, name_en: a.nameEn })[k] || '')}" ${type === 'tel' ? 'inputmode="tel"' : k === 'license' || k === 'id_number' ? 'inputmode="numeric"' : ''} autocomplete="off"></label>`).join('')}
    <div class="full">תמונה לעמוד הצוות באתר${photo ? ' <span class="late">חסר</span>' : ''}<label class="btn" style="display:flex;justify-content:center;margin-top:6px">📷 בחירת תמונה<input name="photo" type="file" accept="image/*" style="display:none"></label></div>
    <div class="full meta" style="margin-top:-4px">עדיף פורטרט בגובה העיניים, באור יום, על רקע נקי. את התמונה מסדרים ומייפים לפני שהיא עולה.</div>
    <div id="puprev" class="full"></div>
    <label class="full">הערה (לא חובה)<input name="note" placeholder="משהו נוסף שצריך לתקן"></label>
    <div class="full"><button class="btn pri" type="submit">שמירה</button></div></form></div>`);
}
async function puResize(file, max = 1400) {
  const url = URL.createObjectURL(file); const img = new Image(); img.src = url; await img.decode();
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  return c.toDataURL('image/jpeg', 0.86);
}
async function puSubmit(f) {
  const d = Object.fromEntries(new FormData(f)); const fields = {};
  for (const [k] of PU_F) if ((d[k] || '').trim()) fields[k] = d[k].trim();
  if (fields.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fields.email)) return toast('המייל לא נראה תקין');
  const file = f.elements.photo.files[0]; const photo = file ? await puResize(file) : null;
  const note = (d.note || '').trim() || null;
  if (!Object.keys(fields).length && !photo && !note) return toast('לא מולא שום דבר');
  if (Object.keys(fields).length) {
    const { error } = await sb.rpc('crm_update_my_details', { p_fields: fields });
    if (error) return toast(/[א-ת]/.test(error.message) ? error.message : 'השמירה נכשלה: ' + error.message);
    const a = ag(me); if (a) { if (fields.email) a.email = fields.email.toLowerCase(); if (fields.license) a.license = fields.license.replace(/\D/g, ''); if (fields.name_en) a.nameEn = fields.name_en; if (fields.phone) a.phone = '+972' + fields.phone.replace(/\D/g, '').replace(/^972/, '').replace(/^0+/, ''); }
  }
  if (photo || note) { const { error } = await sb.from('crm_profile_updates').insert({ agent_key: me, fields: {}, photo, note }); if (error) throw error; }
  closeSheet(); toast(photo ? 'נשמר ✓ – התמונה עברה לרן' : 'נשמר ✓');
  await loadToday().catch(() => { }); if (isAdmin()) await puLoad(); render();
}
function puBundle() {
  const rows = (PU || []).filter(u => u.status === 'new').slice().reverse();
  const lbl = Object.fromEntries(PU_F.map(([k, l]) => [k, l]));
  return [`תמונות והערות מהסוכנים (${rows.length}) – תמונות: לסדר ולייפות לפורטרט ולהעלות לעמוד הצוות באתר (data/agents.json). הערות: לטפל לפי מה שכתוב.`,
    'התמונות נמצאות בטבלה crm_profile_updates (עמודת photo) לפי ה-id.', '',
    ...rows.map((u, i) => [`${i + 1}. ${ag(u.agent_key)?.name || u.agent_key} (${u.agent_key}) · ${dmy(u.created_at)} · id: ${u.id}`,
      ...Object.entries(u.fields || {}).map(([k, v]) => `   ${lbl[k] || k}: ${v}`), u.has_photo ? '   + תמונה לעמוד הצוות' : '', u.note ? `   הערה: ${u.note}` : ''].filter(Boolean).join('\n'))].join('\n');
}
function puSection() {
  if (!PU) { puLoad().then(() => tab === 'team' && render()); return ''; }
  const lbl = Object.fromEntries(PU_F.map(([k, l]) => [k, l]));
  const seen = PU.filter(u => u.status === 'applied' && !u.seen_at && Object.keys(u.fields || {}).length);
  const rows = PU.filter(u => u.status === 'new');
  const fl = u => Object.entries(u.fields || {}).map(([k, v]) => `${esc(lbl[k] || k)}: <span dir="ltr">${esc(v)}</span>`).join(' · ');
  return (seen.length ? `<section class="sec"><h3>פרטים שהסוכנים עדכנו <i>${seen.length}</i>${seen.length > 1 ? '<button class="btn sm" style="margin-inline-start:auto" data-puseen="all">ראיתי הכול</button>' : ''}</h3>
   <p class="note" style="margin:-4px 0 8px">כבר נשמר באתר, ב-CRM ובאפליקציית ההחתמות. "ביטול" מחזיר את מה שהיה לפני.</p>
   <div class="rows">${seen.map(u => `<div class="mrow">${av(u.agent_key)}<div class="grow"><b>${esc(ag(u.agent_key)?.name || u.agent_key)}</b> <span class="meta">· ${esc(dmy(u.created_at))}</span><div class="meta">${fl(u)}</div></div>
     <button class="btn sm q" data-puundo="${u.id}">ביטול</button><button class="btn sm" data-puseen="${u.id}">ראיתי ✓</button></div>`).join('')}</div></section>` : '')
  + (rows.length ? `<section class="sec"><h3>תמונות והערות מהסוכנים <i>${rows.length}</i><button class="btn sm pri" style="margin-inline-start:auto" data-a="puCopy">העתקה ל-Claude</button></h3>
   <p class="note" style="margin:-4px 0 8px">תמונות לעמוד הצוות עוברות דרכך. "העתקה ל-Claude" ומדביקים בשיחה, או פשוט כותבים לו "תעדכן את התמונות מהסוכנים".</p>
   <div class="rows">${rows.map(u => `<div class="mrow">${av(u.agent_key)}<div class="grow"><b>${esc(ag(u.agent_key)?.name || u.agent_key)}</b> <span class="meta">· ${esc(dmy(u.created_at))}</span>
     <div class="meta">${[fl(u), u.has_photo ? '📷 תמונה' : '', u.note ? esc(u.note) : ''].filter(Boolean).join(' · ')}</div><div id="pux-${u.id}"></div></div>
     ${u.has_photo ? `<button class="btn sm q" data-puphoto="${u.id}">תמונה</button>` : ''}<button class="btn sm" data-pudone="${u.id}">עודכן ✓</button></div>`).join('')}</div></section>` : '');
}

/* ---------- "היום": daily work for each agent ---------- */
// Follow-up plans: a sequence of tasks that starts when a client is added, after a viewing, or to revive a quiet client.
const PLANS = {
  new: { name: 'לקוח חדש', steps: [
    { d: 0, title: 'הודעת היכרות', action: 'whatsapp', tpl: 'שלום {first}, כאן {agent} מ-KINGS Jerusalem. שמחתי להכיר! כדי שאשלח לך רק נכסים שבאמת מתאימים – מה הכי חשוב לך בבית הבא?' },
    { d: 2, title: 'לשלוח נכסים מתאימים', action: 'send' },
    { d: 7, title: 'שיחת בירור – תקציב, שכונות, לוח זמנים', action: 'call' },
    { d: 21, title: 'בדיקת מצב', action: 'whatsapp', tpl: 'היי {first}, רציתי לבדוק איך מתקדם החיפוש. נכנסו כמה נכסים חדשים – לשלוח לך?' }] },
  viewing: { name: 'אחרי ביקור', steps: [
    { d: 1, title: 'לשאול איך היה הביקור', action: 'whatsapp', tpl: 'היי {first}, איך היה הביקור{prop}? אשמח לשמוע מה אהבת ומה פחות – זה יעזור לי לדייק את הנכסים הבאים.' },
    { d: 3, title: 'לשלוח נכסים דומים', action: 'send' },
    { d: 14, title: 'שיחת החלטה – להתקדם להצעה או להמשיך לחפש', action: 'call' }] },
  revive: { name: 'חידוש קשר', steps: [
    { d: 0, title: 'הודעת חידוש קשר', action: 'whatsapp', tpl: 'היי {first}, כאן {agent} מ-KINGS. עדיין מחפשים? נכנסו לאחרונה נכסים שיכולים להתאים לך – לשלוח?' },
    { d: 2, title: 'לשלוח נכסים מתאימים', action: 'send' },
    { d: 10, title: 'שיחת טלפון', action: 'call' }] },
};
const ACT_LABEL = { call: 'שיחה', whatsapp: 'הודעה', meeting: 'פגישה', viewing: 'ביקור בנכס', sent: 'נשלחו נכסים', note: 'הערה', wachat: 'שיחה בוואטסאפ', contact: 'היה קשר' };
let TASKS = [], ACTS = [], SENT = new Map(), TV = { as: '' };
const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const daysSince = t => t ? Math.floor((Date.now() - new Date(t).getTime()) / 864e5) : 999;
const firstName = n => String(n || '').trim().split(/\s+/)[0] || '';
const fillTpl = (tpl, c, extra = {}) => tpl.replace('{first}', firstName(c?.name)).replace('{agent}', ag(me)?.name || '').replace('{prop}', extra.prop ? ' ב' + extra.prop : '');
const agentOf = () => (isAdmin() && TV.as) ? TV.as : me;
const myClients = k => Object.values(clients).filter(c => c.agent === k);
const sentSet = cid => SENT.get(cid) || new Map();

async function loadToday() {
  const since = new Date(Date.now() - 45 * 864e5).toISOString();
  const [t, a, s, g, w] = await Promise.all([
    sb.from('crm_tasks').select('*').or(`status.eq.open,done_at.gte.${since}`).order('due', { ascending: true }).limit(3000),
    sb.from('crm_activities').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(5000),
    sb.from('crm_client_sent').select('*'),
    sb.rpc('crm_agent_gaps'),
    fetch('/data/agents.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null),
  ]);
  GAPS = new Map((g.error ? [] : g.data || []).map(r => [r.key, r])); WEB = Array.isArray(w) ? w : null;
  TASKS = t.error ? [] : t.data; ACTS = a.error ? [] : a.data;
  SENT = new Map(); for (const r of (s.error ? [] : s.data)) { if (!SENT.has(r.client_id)) SENT.set(r.client_id, new Map()); SENT.get(r.client_id).set(r.item_id, r.status); }
}
async function startPlan(cid, plan, extra = {}) {
  const c = clients[cid]; if (!c) return;
  const open = TASKS.filter(t => t.client_id === cid && t.status === 'open' && t.plan === plan);
  if (open.length) { await sb.from('crm_tasks').update({ status: 'skipped', done_at: new Date().toISOString() }).in('id', open.map(t => t.id)); open.forEach(t => { t.status = 'skipped'; }); }
  const base = todayISO();
  const rows = PLANS[plan].steps.map((st, i) => ({ client_id: cid, property_id: extra.propId || null, agent_key: c.agent, plan, step: i, title: st.title, action: st.action, due: addDays(base, st.d) }));
  const { data, error } = await sb.from('crm_tasks').insert(rows).select();
  if (error) throw error; TASKS.push(...(data || []));
}
async function logActivity(cid, kind, note = '', items = [], propId = null, at = null) {
  const c = clients[cid]; if (!c) return;
  const row = { client_id: cid, agent_key: c.agent, kind, note: note || null, items, property_id: propId, ...(at ? { created_at: at } : {}) };
  const { data, error } = await sb.from('crm_activities').insert(row).select().single(); if (error) throw error;
  const rec = data || { ...row, created_at: at || new Date().toISOString() }, byDate = (a, b) => String(b.created_at).localeCompare(String(a.created_at));
  ACTS.unshift(rec); ACTS.sort(byDate);
  if (CLOG.has(cid)) { CLOG.get(cid).unshift(rec); CLOG.get(cid).sort(byDate); }
  const when = rec.created_at;
  if (!c.lastContact || when > c.lastContact) { c.lastContact = when; await sb.from('crm_clients').update({ last_contact_at: when }).eq('id', cid); }
}
async function closeTasks(ids, status = 'done') {
  if (!ids.length) return;
  const now = new Date().toISOString();
  const { error } = await sb.from('crm_tasks').update({ status, done_at: now }).in('id', ids); if (error) throw error;
  for (const t of TASKS) if (ids.includes(t.id)) { t.status = status; t.done_at = now; }
}
async function markSent(cid, ids, status = 'sent') {
  if (!cid || !ids.length) return;
  const rows = ids.map(item_id => ({ client_id: cid, item_id, status, by_key: me, at: new Date().toISOString() }));
  const { error } = await sb.from('crm_client_sent').upsert(rows); if (error) throw error;
  if (!SENT.has(cid)) SENT.set(cid, new Map()); for (const i of ids) SENT.get(cid).set(i, status);
}
// Ready matches: strong matches (60%+) the client has not been sent or dismissed. Office listings first, then new market listings.
function readyFor(c, max = 6) {
  const done = sentSet(c.id);
  const office = ranked(c, officeOpen()).filter(([s, p]) => s >= 60 && !done.has(p.id)).map(([s, p]) => ({ k: 'o', s, p, fresh: daysSince(p.created) <= 14 }));
  const mk = ranked(c, MKT).filter(([s, m]) => s >= 60 && !done.has(m.id)).map(([s, m]) => ({ k: 'm', s, p: m, fresh: isNew(m, 14) }));
  return [...office, ...mk].sort((a, b) => (b.k === 'o') - (a.k === 'o') || (b.fresh - a.fresh) || b.s - a.s).slice(0, max);
}
function staleClients(k) {
  return myClients(k).filter(c => daysSince(c.lastContact || c.created) >= 14 && !TASKS.some(t => t.client_id === c.id && t.status === 'open'))
    .sort((a, b) => daysSince(b.lastContact || b.created) - daysSince(a.lastContact || a.created));
}
function dueTasks(k) { const t = todayISO(); return TASKS.filter(x => x.agent_key === k && x.status === 'open' && x.due <= t).sort((a, b) => a.due.localeCompare(b.due)); }
function signNotIn(k) {
  const phones = new Set(Object.values(clients).map(c => String(c.phone || '').replace(/\D/g, '').slice(-9)));
  const names = A.find(a => a.id === k);
  return SIGN.filter(s => !phones.has(String(s.client_phone || '').replace(/\D/g, '').slice(-9)) && (!isAdmin() || !TV.as || (names && (s.agent === names.name || (names.signNames || []).includes(s.agent)))));
}

/* ---------- what each agent still owes the office ---------- */
let GAPS = new Map(), WEB = null;
const digits9 = x => String(x || '').replace(/\D/g, '').slice(-9);
const webOf = a => WEB && WEB.find(w => w.crm === a.id || w.name_he === a.name || (a.phone && digits9(w.phone) === digits9(a.phone)));
// k: id · l: label for management · ask: what the agent is asked to send · self: what the agent can do alone · mgmt: only management can act
function gapsOf(a, withSkipped) {
  const g = GAPS.get(a.id); const w = webOf(a); const out = [];
  if (!a.activated) out.push({ k: 'login', l: 'עוד לא נכנס ל-CRM', mgmt: true });
  if (!a.phone) out.push({ k: 'phone', l: 'חסר טלפון', ask: 'מספר הטלפון הנייד שלך', w: 'הטלפון שלי' });
  if (g && !g.in_sign) out.push({ k: 'sign', l: 'לא רשום באפליקציית ההחתמות', ask: 'מספר רישיון תיווך ומספר ת״ז – כדי לרשום אותך באפליקציית ההחתמות', w: 'מספר רישיון ות״ז לאפליקציית ההחתמות' });
  if (g && g.in_sign && !g.has_license) out.push({ k: 'license', l: 'חסר מספר רישיון', ask: 'מספר רישיון התיווך שלך (או צילום של הרישיון)', w: 'מספר רישיון תיווך' });
  if (g && g.in_sign && !g.has_id) out.push({ k: 'id', l: 'חסרה ת״ז', ask: 'מספר תעודת הזהות שלך (מופיע בהסכמי התיווך)', w: 'מספר ת״ז' });
  if (g && g.in_sign && !g.has_sig) out.push({ k: 'sig', l: 'אין חתימה שמורה בהחתמות', self: 'לשמור חתימה באפליקציית ההחתמות: "החתימה שלי" במסך הראשי', link: 'https://sign.kings-jerusalem.com/' });
  if (WEB && !w) out.push({ k: 'site', l: 'לא מופיע בעמוד הצוות באתר', ask: 'תמונה שלך לעמוד הצוות באתר (פורטרט, רקע נקי) וכתובת מייל', w: 'תמונה לאתר (מצורפת) ומייל' });
  if (w && !w.photo) out.push({ k: 'photo', l: 'חסרה תמונה באתר', ask: 'תמונה שלך לעמוד הצוות באתר (פורטרט, רקע נקי)', w: 'תמונה לאתר (מצורפת)' });
  if (w && !w.email && !a.email) out.push({ k: 'email', l: 'חסר מייל באתר', ask: 'כתובת המייל שלך', w: 'המייל שלי' });
  return withSkipped ? out : out.filter(x => !(a.gapsSkip || []).includes(x.k));
}
const gapAdmin = () => A.find(a => a.id === 'ran' && a.phone) || A.find(a => a.admin && a.phone);
function gapAskMsg(a, gs) {
  const asks = gs.filter(x => x.ask).map(x => '• ' + x.ask); const selfs = gs.filter(x => x.self).map(x => '• ' + x.self + (x.link ? ' – ' + x.link : ''));
  return `שלום ${firstName(a.name)}, כדי שהפרטים שלך יהיו מלאים במערכת של KINGS (האתר, ה-CRM והסכמי התיווך) ${asks.length ? 'חסר לי:\n' + asks.join('\n') : ''}${selfs.length ? `${asks.length ? '\n\nוגם' : 'נשאר'} לעשות אצלך:\n` + selfs.join('\n') : ''}\n\n${asks.length ? 'אפשר לשלוח כאן בתשובה. ' : ''}תודה!\n${firstName(ag(me)?.name)}`;
}
function gapsSection() {
  const rows = A.map(a => [a, gapsOf(a)]).filter(([, g]) => g.length);
  const skipped = A.filter(a => (a.gapsSkip || []).length);
  return `<section class="sec"><h3>מה חסר מהסוכנים ${rows.length ? `<i>${rows.length}</i>` : ''}</h3><p class="note" style="margin:-4px 0 8px">מהאתר, מאפליקציית ההחתמות ומה-CRM. "בקשה" שולחת לסוכן בוואטסאפ את כל מה שחסר ממנו, וזה מופיע לו גם במסך היום. × מסמן פריט כלא רלוונטי לסוכן.</p>
   <div class="rows">${rows.length ? rows.map(([a, g]) => { const asks = g.filter(x => x.ask || x.self); return `<div class="mrow">${av(a.id)}<div class="grow"><b>${esc(a.name)}</b><div class="gchips">${g.map(x => `<span class="gchip${x.mgmt ? ' m' : ''}">${esc(x.l)}<button class="gx" data-gskip="${esc(a.id)}|${x.k}" aria-label="לא רלוונטי – ${esc(x.l)}">×</button></span>`).join('')}</div>
     <div class="gacts">${g.some(x => x.k === 'login') && a.id !== me ? `<button class="btn sm" data-invite="${esc(a.id)}">${ic('wa')}הזמנה</button>` : ''}${asks.length && a.phone && a.id !== me ? `<a class="btn sm wa" href="${wa(a.phone, gapAskMsg(a, asks))}" target="_blank" rel="noopener">${ic('wa')}בקשה בוואטסאפ</a>` : ''}</div></div></div>`; }).join('') : '<div class="empty" style="padding:14px">כל הפרטים של כל הסוכנים מלאים ✓</div>'}</div>
   ${skipped.length ? `<p class="note" style="margin:6px 2px 0">סומנו כלא רלוונטי: ${skipped.map(a => `${esc(a.name)} (${a.gapsSkip.length}) <button class="lnk" data-gunskip="${esc(a.id)}">החזרה</button>`).join(' · ')}</p>` : ''}</section>`;
}
// The agent's own list on the Today screen: what to send to management and what to do alone.
function myNeeds(k) {
  const a = ag(k); if (!a) return ''; const g = gapsOf(a).filter(x => x.ask || x.self); if (!g.length) return '';
  const boss = gapAdmin(); const asks = g.filter(x => x.ask);
  const text = `היי ${firstName(boss?.name)}, אלה הפרטים שחסרו לי במערכת:\n${asks.map(x => '• ' + x.w + ': ').join('\n')}\n${firstName(a.name)}`;
  return `<section class="sec"><h3>נדרש ממך <i>${g.length}</i></h3><div class="rows">${g.map(x => `<div class="mrow"><div class="grow"><b>${esc(x.l)}</b><div class="meta">${esc(x.ask ? 'לשלוח: ' + x.ask : x.self)}</div></div>${x.link ? `<a class="btn sm" href="${x.link}" target="_blank" rel="noopener">לאפליקציה</a>` : ''}</div>`).join('')}
   ${asks.length && k === me ? `<div class="mrow"><div class="grow meta">ממלאים כאן את ${asks.some(x => /תמונה/.test(x.w)) ? 'הפרטים ומעלים תמונה' : 'הפרטים'}, וזה מגיע ל${esc(firstName(boss?.name || 'רן'))}.</div><button class="btn sm pri" data-a="puOpen">עדכון הפרטים</button></div>` : ''}</div></section>`;
}

function taskRow(t) {
  if (t.property_id && !t.client_id) {
    const p = props[t.property_id]; const late = daysSince(t.due + 'T00:00:00');
    return `<div class="mrow task"><div class="grow"><b>${esc(t.title)}</b>${t.due < todayISO() ? ` <span class="late">באיחור ${late === 1 ? 'יום' : late + ' ימים'}</span>` : ''}
     <div class="meta">${p ? `<a href="#" data-open="${esc(p.id)}">${esc(p.title)}</a>${p.address ? ' · ' + esc(p.address) : ''}${p.exclUntil ? ' · בלעדיות עד ' + dmy(p.exclUntil) : ''}` : 'נכס שנמחק'}${isAdmin() && t.agent_key !== me ? ' · ' + esc(ag(t.agent_key)?.name || '') : ''}</div>
     ${t.plan === 'excl' ? '<div class="meta">נחתם באפליקציית ההחתמות. להשלים חדרים, מ״ר, קומה ותמונות – ואז אפשר לשלוח ללקוחות ולפרסם באתר.</div>' : ''}
     <div class="acts">${p ? `<button class="btn sm pri" data-pedit="${esc(p.id)}">${ic('edit')}להשלמת הנכס</button>` : ''}<button class="btn sm" data-tdo="done" data-tid="${t.id}">בוצע</button><button class="btn sm q" data-tdo="later" data-tid="${t.id}">מחר</button>${p && (canEdit(p) || isAdmin()) ? `<button class="btn sm q" data-premove="${esc(p.id)}">לא רלוונטי</button>` : ''}</div></div></div>`;
  }
  const c = clients[t.client_id]; const late = daysSince(t.due + 'T00:00:00');
  const act = t.action === 'whatsapp' ? `<button class="btn sm wa" data-tdo="wa" data-tid="${t.id}">${ic('wa')}הודעה</button>`
    : t.action === 'send' ? `<button class="btn sm wa" data-tdo="send" data-tid="${t.id}">${ic('wa')}שליחה</button>`
    : t.action === 'call' ? `${c?.phone ? `<a class="btn sm" href="tel:${esc(c.phone)}" aria-label="חיוג">${ic('phone')}</a>` : ''}<button class="btn sm pri" data-tdo="talked" data-tid="${t.id}">דיברנו</button>` : `<button class="btn sm" data-tdo="done" data-tid="${t.id}">בוצע</button>`;
  return `<div class="mrow task"><div class="grow"><b>${esc(t.title)}</b>${t.due < todayISO() ? ` <span class="late">באיחור ${late === 1 ? 'יום' : late + ' ימים'}</span>` : ''}
   <div class="meta">${c ? `<a href="#" data-cli="${esc(c.id)}">${esc(c.name)}</a>` : 'לקוח שנמחק'}${isAdmin() && t.agent_key !== me ? ' · ' + esc(ag(t.agent_key)?.name || '') : ''}</div>
   <div class="acts">${act}<button class="btn sm q" data-tdo="later" data-tid="${t.id}">מחר</button><button class="btn sm q" data-tdo="skip" data-tid="${t.id}">דילוג</button></div></div></div>`;
}
function readyRow(c, items) {
  const fresh = items.filter(x => x.fresh).length;
  return `<div class="mrow" data-cli="${esc(c.id)}"><span class="av" style="background:${avColor(c.id)}">${esc(initials(c.name))}</span><div class="grow"><b>${esc(c.name)}</b>
   <div class="meta">${items.length} נכסים · התאמה עד ${items[0].s}%${fresh ? ` · <span class="new">${fresh} חדשים</span>` : ''}</div></div><button class="btn sm wa" data-rsend="${esc(c.id)}">${ic('wa')}שליחה</button></div>`;
}
function teamTable() {
  const wk = Date.now() - 7 * 864e5, t = todayISO();
  const rows = A.filter(a => a.activated || myClients(a.id).length).map(a => {
    const cl = myClients(a.id); const open = TASKS.filter(x => x.agent_key === a.id && x.status === 'open');
    const acts = ACTS.filter(x => x.agent_key === a.id); const week = acts.filter(x => new Date(x.created_at) > wk).length;
    const last = acts[0]?.created_at; const ready = cl.filter(c => readyFor(c, 1).length).length;
    return { a, cl: cl.length, due: open.filter(x => x.due <= t).length, late: open.filter(x => x.due < t).length, week, last, ready };
  }).sort((x, y) => x.week - y.week || y.late - x.late);
  return `<section class="sec"><h3>פעילות – 7 ימים אחרונים</h3><p class="note" style="margin:-4px 0 8px">לחיצה על שם מציגה את היום של הסוכן. "לעורר" שולח לו בוואטסאפ מה מחכה לו.</p><div class="rows" style="padding:4px 6px">
   <div style="overflow-x:auto"><table class="tt"><thead><tr><th>סוכן</th><th>לקוחות</th><th>משימות היום</th><th>באיחור</th><th>מוכנים לשליחה</th><th>פעולות השבוע</th><th>פעילות אחרונה</th><th></th></tr></thead><tbody>
   ${rows.map(r => `<tr class="${r.week ? '' : 'idle'}"><td><button class="lnk" data-tvas="${r.a.id}">${esc(r.a.name)}</button>${r.a.activated ? '' : ' <small style="color:var(--mute)">(לא הופעל)</small>'}</td><td>${r.cl}</td><td>${r.due}</td><td>${r.late ? `<b style="color:#9b1c1c">${r.late}</b>` : 0}</td><td>${r.ready}</td><td>${r.week}</td><td>${r.last ? dmy(r.last) : '—'}</td><td>${r.a.id !== me && r.a.phone ? `<button class="btn sm wa" data-nudge="${r.a.id}" data-n="${r.due}|${r.ready}">${ic('wa')}לעורר</button>` : ''}</td></tr>`).join('')}
   </tbody></table></div></div></section>`;
}
function prStrip() {
  if (!isAdmin() || TV.as) return '';
  const fin = (PR.cfg?.final || ['ran']).includes(me);
  const wait = PRN.filter(r => r.status === 'pending' && (fin || !r.first_by)); const firsts = wait.filter(r => r.first_by).length;
  const manual = fin && PRN.some(r => r.status === 'approved');
  if (!wait.length && !manual) return '';
  return `<button class="strip" data-tab="print"><span><b>הדפסה:</b> ${wait.length ? `${wait.length} ${wait.length === 1 ? 'בקשה מחכה' : 'בקשות מחכות'} לאישורך` : ''}${firsts ? ` (${firsts === 1 ? 'אחת כבר נבדקה' : firsts + ' כבר נבדקו'} ע״י ${esc(firstName(ag(wait.find(r => r.first_by).first_by)?.name || ''))})` : ''}${manual ? (wait.length ? ' · ' : '') + 'יש מאושרות שעוד לא נשלחו' : ''}</span><span>›</span></button>`;
}
function gapStrip() {
  if (!isAdmin() || TV.as) return '';
  const n = A.filter(a => gapsOf(a).length).length;
  return n ? `<button class="strip" data-tab="team"><span><b>צוות:</b> ל-${n} ${n === 1 ? 'סוכן חסרים פרטים' : 'סוכנים חסרים פרטים'} (תמונה, רישיון, כניסה…)</span><span>›</span></button>` : '';
}
function viewToday() {
  const k = agentOf(); const who = ag(k); const due = dueTasks(k);
  const cl = myClients(k); const ready = cl.map(c => [c, readyFor(c)]).filter(([, x]) => x.length).sort((a, b) => b[1].length - a[1].length || b[1][0].s - a[1][0].s);
  const stale = staleClients(k); const sign = signNotIn(k);
  const excl = all().filter(p => p.owner === k && p.exclUntil && daysSince(p.exclUntil) >= -30 && p.status !== 'נמכר').sort((a, b) => String(a.exclUntil).localeCompare(String(b.exclUntil)));
  const doneToday = TASKS.filter(t => t.agent_key === k && t.status === 'done' && t.done_at && new Date(t.done_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) === todayISO()).length;
  const hour = +new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Jerusalem' });
  const hi = hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב';
  const quiet = !due.length && !ready.length && !stale.length && !excl.length && !(ag(k) && gapsOf(ag(k)).some(x => x.ask || x.self));
  const sec = (title, n, body, more = '') => `<section class="sec"><h3>${title}${n ? ` <i>${n}</i>` : ''}${more}</h3><div class="rows">${body}</div></section>`;
  const idle = isAdmin() && !TV.as ? A.filter(a => a.activated && a.id !== me && !ACTS.some(x => x.agent_key === a.id && new Date(x.created_at) > Date.now() - 7 * 864e5)).length : 0;
  return `${TV.as ? `<div class="crumb"><span>מציג את היום של <b>${esc(who?.name || '')}</b></span><button class="lnk" data-tvas="">חזרה אליי</button></div>` : ''}
  <div class="hello"><h2>${k === me ? `${hi}, ${esc(firstName(who?.name))}` : `היום של ${esc(who?.name || '')}`}</h2><p>${new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Jerusalem' })}${doneToday ? ` · ${doneToday} בוצעו היום ✓` : ''}</p></div>
  ${prStrip()}
  ${isAdmin() && !TV.as ? (n => n ? `<button class="strip" data-tab="team"><span><b>עדכוני פרטים:</b> ${n === 1 ? 'עדכון אחד חדש' : n + ' עדכונים חדשים'} מהסוכנים</span><span>›</span></button>` : '')((PU || []).filter(u => u.status === 'new' || (u.status === 'applied' && !u.seen_at && Object.keys(u.fields || {}).length)).length) : ''}
  ${isAdmin() && !TV.as && AFL.list?.some(f => f.status === 'new') ? `<button class="strip" data-tab="appfb"><span><b>משובים:</b> ${(n => n === 1 ? 'משוב חדש אחד' : n + ' משובים חדשים')(AFL.list.filter(f => f.status === 'new').length)} מהסוכנים</span><span>›</span></button>` : ''}
  ${portStrip()}
  ${k === me ? PRN.filter(r => r.agent_key === me && ['sent', 'rejected'].includes(r.status) && daysSince(r.decided_at) <= 3).map(r => `<button class="strip" data-a="print"><span>${r.status === 'sent' ? '✓ ' : ''}${esc(prDesc(r))} – <b>${r.status === 'sent' ? 'אושר ונשלח לדפוס' : 'לא אושר'}</b>${r.reject_reason ? ': ' + esc(r.reject_reason) : ''}</span><span>›</span></button>`).join('') : ''}
  ${idle ? `<button class="strip" data-tab="team"><span><b>צוות:</b> ${idle} ${idle === 1 ? 'סוכן בלי פעילות' : 'סוכנים בלי פעילות'} השבוע</span><span>›</span></button>` : ''}
  ${gapStrip()}
  ${due.length ? sec('משימות להיום', due.length, due.map(taskRow).join('')) : ''}
  ${myNeeds(k)}
  ${ready.length ? sec('נכסים מוכנים לשליחה', ready.length, ready.slice(0, 5).map(([c, x]) => readyRow(c, x)).join(''), ready.length > 5 ? '<button class="lnk more" data-tab="clients">כל הלקוחות</button>' : '') : ''}
  ${stale.length ? sec('מחכים לקשר', stale.length, stale.slice(0, 5).map(c => { const d = daysSince(c.lastContact || c.created); return `<div class="mrow" data-cli="${esc(c.id)}"><div class="grow"><b>${esc(c.name)}</b><div class="meta">${c.lastContact ? `קשר אחרון לפני ${d} ימים` : `נוסף לפני ${d} ימים`}</div></div><button class="btn sm q" data-log="call" data-lc="${esc(c.id)}">דיברנו</button><button class="btn sm wa" data-revive="${esc(c.id)}">${ic('wa')}חידוש קשר</button></div>`; }).join('')) : ''}
  ${excl.length ? sec('בלעדיות שמסתיימת', excl.length, excl.map(p => `<div class="mrow" data-open="${esc(p.id)}"><div class="grow"><b>${esc(p.title)}</b><div class="meta">${daysSince(p.exclUntil) > 0 ? `הסתיימה לפני ${daysSince(p.exclUntil)} ימים` : `מסתיימת ב-${dmy(p.exclUntil)}`} · לשיחת הארכה</div></div><span class="chev">›</span></div>`).join('')) : ''}
  ${quiet ? `<div class="empty" style="text-align:start"><b style="color:var(--ink)">הכל מטופל ✓</b><br>${cl.length ? 'אין משימות או לקוחות שמחכים. זה זמן טוב להוסיף לקוח או לעבור על השוק.' : 'עוד אין לך לקוחות. כל לקוח חדש מקבל תוכנית מעקב ומשימות אוטומטיות.'}<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn sm pri" data-a="addClient">${ic('plus')}לקוח חדש</button><button class="btn sm" data-tab="market">לשוק</button></div></div>` : ''}
  ${sign.length && k === me ? `<button class="strip" data-tab="clients"><span><b>${sign.length}</b> מתעניינים מאפליקציית ההחתמות עוד לא ב-CRM</span><span>›</span></button>` : ''}`;
}

// Combined message: office listings (with site link) and market listings (facts only) in one numbered list.
function mixedMsg(items, c, lang = 'he') {
  const en = lang === 'en';
  const line = (x, i) => { const p = x.p; const n = items.length > 1 ? (i + 1) + '. ' : '';
    if (x.k === 'o') return en ? `${n}${p.site?.title_en || factsEn(p)}\n${[sqmEn(p), priceEn(p.price)].filter(Boolean).join(' · ')}${p.onSite ? '\n' + SITE + p.id + '?lang=en' : ''}`
      : `${n}${p.title}\n${[p.hood, p.rooms && p.rooms + ' חדרים', sqmHe(p), money(p.price)].filter(Boolean).join(' · ')}${p.exclusive ? ' · בבלעדיות KINGS' : ''}${p.onSite ? '\n' + SITE + p.id : ''}`;
    return en ? `${n}${factsEn(p)}\n${[p.sqm && p.sqm + ' sqm', priceEn(p.price)].filter(Boolean).join(' · ')}`
      : `${n}${[p.type || 'דירה', p.rooms && p.rooms + ' חדרים', p.hood && 'ב' + p.hood].filter(Boolean).join(' ')}\n${[p.sqm && p.sqm + ' מ״ר', money(p.price)].filter(Boolean).join(' · ')}`; };
  const hi = en ? (c?.name && !hasHeb(c.name) ? `Hello ${firstName(c.name)},` : 'Hello,') : (c?.name ? `שלום ${firstName(c.name)},` : 'שלום,');
  const lead = en ? (items.length > 1 ? 'I have put together a few properties that may suit you:' : 'I have a property that may suit you:') : (items.length > 1 ? 'ריכזתי עבורך כמה נכסים שיכולים להתאים:' : 'יש לי נכס שיכול להתאים לך:');
  return `${hi}\n${lead}\n\n${items.map(line).join('\n\n')}\n\n${en ? 'I would be happy to arrange a viewing.' : 'אשמח לתאם ביקור.'}\n${signOff(lang)}`;
}
function readySheet(cid, taskId) {
  const c = clients[cid]; const items = readyFor(c); if (!items.length) return toast('אין כרגע נכסים מוכנים ללקוח הזה');
  const srcs = [...new Set(items.filter(x => x.k === 'm').map(x => x.p.src))];
  sheet(`<div class="sh"><h2>שליחה ל${esc(c.name)} · ${items.length} נכסים</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
  <div class="list" style="margin-bottom:12px">${items.map(x => `<div class="mrow"><input type="checkbox" class="mchk" data-rpick="${esc(x.p.id)}" checked aria-label="לכלול"><div class="grow"><b>${money(x.p.price)}</b> <span class="ttl">${esc(x.p.title)}</span><div class="meta">${x.k === 'o' ? 'KINGS · ' + esc(ag(x.p.owner)?.name || '') : esc(x.p.src)} · ${x.s}%${x.fresh ? ' · <span class="b b-new">חדש</span>' : ''}</div></div>${x.k === 'm' ? `<a class="btn sm" href="${esc(x.p.url)}" target="_blank" rel="noopener">למודעה</a>` : ''}</div>`).join('')}</div>
  ${srcs.length ? `<p class="note">נכסים מהשוק משווקים על ידי ${srcs.map(esc).join(', ')} – כדאי לתאם שיתוף פעולה לפני ביקור. ההודעה כוללת רק עובדות, בלי שם המשרד.</p>` : ''}
  <div class="form"><input type="hidden" id="cliSel" value="${esc(cid)}"><label class="full">טלפון הלקוח<input id="cliPhone" type="tel" dir="ltr" value="${esc(c.phone || '')}"></label>
  <div class="full">${langBar('he')}<label>ההודעה (אפשר לערוך)<textarea id="msg" dir="rtl" style="min-height:240px">${esc(mixedMsg(items, c))}</textarea></label></div></div>
  <p class="note">אחרי השליחה הנכסים יסומנו כנשלחו ללקוח, הקשר יתועד, ומשימת "שליחת נכסים" הפתוחה תיסגר.</p>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${navigator.share ? `<button class="btn wa" data-a="shareImgs">${ic('cam')}שיתוף עם תמונות</button>` : ''}<button class="btn ${navigator.share ? '' : 'wa'}" data-a="openWa">${ic('wa')}פתיחה בוואטסאפ</button><button class="btn" data-a="copyMsg">${ic('copy')}העתקה</button><button class="btn q" data-rdismiss="${esc(cid)}">לא רלוונטי ללקוח</button></div></div>`);
  const s = $('#sheet'); s.dataset.kind = 'mixed'; s.dataset.ids = items.map(x => x.p.id).join(','); s.dataset.lang = 'he'; s.dataset.cid = cid; if (taskId) s.dataset.tid = taskId;
}
async function afterSendSafe() { const s = $('#sheet'); if (s.dataset.sentDone) return; try { await afterSend(); const tk = TASKS.find(x => x.id === +s.dataset.tid); if (tk && tk.status === 'open') await closeTasks([tk.id]); s.dataset.sentDone = '1'; if ($('#sheet').dataset.cid || $('#cliSel')?.value) toast('נרשם בכרטיס הלקוח'); } catch (e) { fail(e, 'השליחה לא נרשמה'); } }
const mixedItems = () => { const s = $('#sheet'); const c = clients[s.dataset.cid]; const keep = new Set([...s.querySelectorAll('[data-rpick]')].filter(x => x.checked).map(x => x.dataset.rpick)); return readyFor(c).filter(x => keep.has(x.p.id)); };
// After any send with a known client: mark items sent, log the contact, close open "send" tasks for that client.
async function afterSend() {
  const s = $('#sheet'); const cid = s.dataset.kind === 'mixed' ? s.dataset.cid : $('#cliSel')?.value; if (!cid || !clients[cid]) return;
  const ids = s.dataset.kind === 'mixed' ? mixedItems().map(x => x.p.id) : s.dataset.ids.split(',').filter(Boolean);
  await markSent(cid, ids); await logActivity(cid, 'sent', '', ids);
  const t = todayISO(); await closeTasks(TASKS.filter(x => x.client_id === cid && x.status === 'open' && x.action === 'send' && x.due <= addDays(t, 3)).map(x => x.id));
}
/* ---------- client page: preferences, full contact log, what the client was already shown ---------- */
const MUSTS = ['מעלית', 'חניה', 'ממ״ד', 'מרפסת', 'מרפסת סוכה', 'מחסן', 'דירת גן / קרקע', 'קומה גבוהה', 'נגישות', 'משופצת', 'שקט', 'נוף'];
const CLOG = new Map(), SHOWN = new Map(); /* per client, loaded in full when the client page opens */
const REACT = { like: '👍 מעניין', maybe: '🤔 אולי', no: '👎 לא מתאים' };
const itemOf = id => props[id] ? { p: props[id], own: true } : (MKT.find(m => m.id === id) ? { p: MKT.find(m => m.id === id), own: false } : null);
async function cliHistory(cid) {
  const [a, s] = await Promise.all([
    sb.from('crm_activities').select('*').eq('client_id', cid).order('created_at', { ascending: false }).limit(1000),
    sb.from('crm_client_sent').select('*').eq('client_id', cid)]);
  if (!a.error) CLOG.set(cid, a.data); if (!s.error) SHOWN.set(cid, s.data);
  if ($('#sheet').dataset.openCli !== cid) return;
  const l = $('#cliLog'); if (l) l.innerHTML = logList(cid, CLOG.get(cid) || []);
  const b = $('#cliShown'); if (b) b.outerHTML = shownBox(cid);
}
function prefsBox(c) {
  const P = c.prefs || {}; const row = (k, v) => v ? `<div class="mrow"><span class="meta" style="min-width:92px">${k}</span><span class="grow">${esc(v)}</span></div>` : '';
  const body = [row('רוצה', rolesOf(c).join(' + ')), row('הנכס שלו', sellTxt(P.sell)), row('תקציב', c.budget ? 'עד ' + money(c.budget) : ''), row('חדרים', c.rooms ? c.rooms + ' ומעלה' : ''), row('סוג נכס', c.type), row('שכונות', (c.hoods || []).join(', ')),
    P.must?.length ? `<div class="mrow"><span class="meta" style="min-width:92px">חשוב לו</span><span class="grow">${P.must.map(x => `<span class="b b-site">${esc(x)}</span>`).join(' ')}</span></div>` : '',
    row('לא מתאים', P.avoid), row('כניסה', P.when), row('מימון', P.finance)].join('');
  return `<div class="box"><div class="row"><h3 class="grow" style="margin:0">העדפות</h3><button class="btn sm q" data-editcli="${esc(c.id)}">${ic('edit')}עדכון</button></div>
   <div class="rows" style="margin-top:6px">${body || '<p class="note">עוד לא הוגדרו העדפות.</p>'}</div>${c.notes ? `<p class="desc" style="margin:8px 0 0">${esc(c.notes)}</p>` : ''}</div>`;
}
function logList(cid, acts) {
  if (!acts.length) return '<p class="note" style="margin-bottom:0">עוד לא תועד קשר עם הלקוח.</p>';
  const c = clients[cid]; const t = d => new Date(d).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const names = ids => ids.map(i => itemOf(i)?.p.title).filter(Boolean);
  return `<div class="rows" style="margin-top:10px">${acts.map(a => { const it = names([...(a.items || []), a.property_id].filter(Boolean)); return `<div class="mrow"><div class="grow"><b>${esc(ACT_LABEL[a.kind] || a.kind)}</b> <span class="meta">${dmy(a.created_at)} ${t(a.created_at)}${a.agent_key && a.agent_key !== c?.agent ? ' · ' + esc(ag(a.agent_key)?.name || '') : ''}</span>${a.note ? `<div style="white-space:pre-line">${esc(a.note)}</div>` : ''}${it.length ? `<div class="meta">${it.map(esc).join(' · ')}</div>` : a.items?.length ? `<div class="meta">${a.items.length} נכסים</div>` : ''}</div></div>`; }).join('')}</div>`;
}
function shownBox(cid) {
  const rows = (SHOWN.get(cid) || []).filter(r => r.status !== 'dismissed');
  const seen = new Map(rows.map(r => [r.item_id, { ...r }]));
  for (const a of CLOG.get(cid) || []) if (a.kind === 'viewing' && a.property_id) { const x = seen.get(a.property_id) || { item_id: a.property_id }; x.viewed = x.viewed || a.created_at; seen.set(a.property_id, x); }
  const list = [...seen.values()].sort((a, b) => String(b.viewed || b.at || '').localeCompare(String(a.viewed || a.at || '')));
  const loading = !SHOWN.has(cid);
  return `<div class="box" id="cliShown"><h3>נכסים שהוצגו ללקוח${list.length ? ` · ${list.length}` : ''}</h3>${loading ? '<p class="note">טוען…</p>' : list.length ? `<div class="rows">${list.map(r => { const it = itemOf(r.item_id); const p = it?.p;
    return `<div class="mrow"><div class="grow"><b ${it?.own ? `data-open="${esc(r.item_id)}" style="cursor:pointer;text-decoration:underline;text-decoration-color:var(--line)"` : ''}>${esc(p?.title || 'נכס שכבר לא ברשימות')}</b><div class="meta">${[p && money(p.price), p?.hood, it && !it.own ? (p.src || 'מהשוק') : '', r.status === 'sent' && r.at ? 'נשלח ' + dmy(r.at) : '', r.viewed ? 'ביקר ' + dmy(r.viewed) : ''].filter(Boolean).map(esc).join(' · ')}</div>${r.reaction_note ? `<div class="meta">${esc(r.reaction_note)}</div>` : ''}
     <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${Object.entries(REACT).map(([k, l]) => `<button class="chip ${r.reaction === k ? 'on' : ''}" data-react="${k}" data-ri="${esc(r.item_id)}" data-rc="${esc(cid)}" aria-pressed="${r.reaction === k}">${l}</button>`).join('')}</div></div></div>`; }).join('')}</div><p class="note" style="margin-bottom:0">סמנו מה הלקוח חשב על כל נכס. נכסים שנשלחו או שביקר בהם לא יוצעו לו שוב כ"מוכנים לשליחה".</p>` : '<p class="note" style="margin-bottom:0">עוד לא נשלחו לו נכסים ולא תועד ביקור.</p>'}</div>`;
}
async function setReaction(cid, item, reaction) {
  const cur = (SHOWN.get(cid) || []).find(r => r.item_id === item);
  const next = cur?.reaction === reaction ? null : reaction;
  let note = cur?.reaction_note || null;
  if (next === 'no') { const w = prompt('מה לא התאים? (לא חובה – עוזר להתאמות הבאות)', note || ''); if (w === null) return; note = w.trim() || null; }
  const row = { client_id: cid, item_id: item, status: cur?.status || 'viewed', by_key: me, reaction: next, reaction_note: next ? note : null };
  if (!cur) row.at = new Date().toISOString();
  const { data, error } = await sb.from('crm_client_sent').upsert(row).select().single(); if (error) throw error;
  SHOWN.set(cid, [...(SHOWN.get(cid) || []).filter(r => r.item_id !== item), data]);
  if (!SENT.has(cid)) SENT.set(cid, new Map()); SENT.get(cid).set(item, data.status);
  const b = $('#cliShown'); if (b) b.outerHTML = shownBox(cid);
}
function activityBox(cid) {
  const acts = CLOG.get(cid) || ACTS.filter(a => a.client_id === cid); const open = TASKS.filter(t => t.client_id === cid && t.status === 'open').sort((a, b) => a.due.localeCompare(b.due));
  return `<div class="box"><h3>שיחות וקשר</h3>
   <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px"><button class="btn sm" data-log="call" data-lc="${esc(cid)}">${ic('phone')}דיברנו בטלפון</button><button class="btn sm" data-log="whatsapp" data-lc="${esc(cid)}">${ic('wa')}שלחתי הודעה</button><button class="btn sm" data-log="meeting" data-lc="${esc(cid)}">היתה פגישה</button><button class="btn sm" data-log="viewing" data-lc="${esc(cid)}">היה ביקור בנכס</button><button class="btn sm" data-log="note" data-lc="${esc(cid)}">${ic('edit')}הערה</button></div>
   ${open.length ? `<div class="meta" style="margin-bottom:6px"><b>משימות פתוחות:</b> ${open.map(t => `${esc(t.title)} (${dmy(t.due)})`).join(' · ')}</div><button class="btn sm" data-stopplan="${esc(cid)}">הלקוח ענה – לעצור את התוכנית</button>` : `<div style="display:flex;gap:6px;flex-wrap:wrap"><span class="meta">אין תוכנית פעילה.</span><button class="btn sm" data-plan="new" data-pc="${esc(cid)}">תוכנית "לקוח חדש"</button><button class="btn sm" data-plan="revive" data-pc="${esc(cid)}">תוכנית "חידוש קשר"</button></div>`}
   <div id="cliLog">${logList(cid, acts)}</div></div>`;
}
function logSheet(cid, kind) {
  const c = clients[cid];
  sheet(`<div class="sh"><h2>${esc(ACT_LABEL[kind])} · ${esc(c.name)}</h2><button class="x" data-a="close" aria-label="סגירה">×</button></div><div class="sb">
   <form id="logform" class="form">${kind === 'viewing' ? `<label class="full">באיזה נכס?<select name="prop"><option value="">נכס מחוץ למשרד / לא ברשימה</option>${officeOpen().map(p => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('')}</select></label>` : ''}
   <label class="full">${kind === 'note' ? 'הערה' : 'מה עלה? (לא חובה)'}<textarea name="note" ${kind === 'note' ? 'required' : ''}></textarea></label>
   ${kind === 'note' ? '' : `<label>מתי<input name="at" type="date" max="${isoDay(new Date())}" value="${isoDay(new Date())}"></label>`}
   ${kind === 'viewing' ? '<p class="note full" style="margin:0">ייפתחו משימות: מחר – לשאול איך היה, ביום 3 – נכסים דומים, ביום 14 – שיחת החלטה.</p>' : ''}
   <div class="full"><button class="btn pri" type="submit">שמירה</button></div></form></div>`);
  const s = $('#sheet'); s.dataset.lc = cid; s.dataset.lk = kind;
}

async function taskDo(kind, tid) {
  const t = TASKS.find(x => x.id === tid); if (!t) return; const c = clients[t.client_id];
  if (kind === 'wa') {
    const st = PLANS[t.plan]?.steps[t.step]; const pr = props[t.property_id];
    const text = fillTpl(st?.tpl || 'שלום {first},', c, { prop: pr ? 'נכס ב' + (pr.hood || '') : '' });
    window.open(c?.phone ? wa(c.phone, text) : 'https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
    await closeTasks([tid]); await logActivity(c.id, 'whatsapp', t.title); toast('נשלח ונרשם'); render(); return;
  }
  if (kind === 'send') return readySheet(c.id, tid);
  if (kind === 'talked') { await closeTasks([tid]); await logActivity(c.id, 'call', t.title); toast('נרשם'); return render(); }
  if (kind === 'done') { await closeTasks([tid]); return render(); }
  if (kind === 'skip') { await closeTasks([tid], 'skipped'); return render(); }
  if (kind === 'later') { const due = addDays(todayISO(), 1); const { error } = await sb.from('crm_tasks').update({ due }).eq('id', tid); if (error) throw error; t.due = due; toast('נדחה למחר'); return render(); }
}
/* ---------- shell ---------- */
function rebuildMsg() {
  const s = $('#sheet'), c = clients[$('#cliSel')?.value], ids = s.dataset.ids.split(','), l = s.dataset.lang || 'he';
  const m = $('#msg'); m.value = s.dataset.kind === 'mixed' ? mixedMsg(mixedItems(), clients[s.dataset.cid], l) : s.dataset.kind === 'market' ? marketMsg(ids.map(id => MKT.find(x => x.id === id)).filter(Boolean), c, l) : msgFor(ids, c, l); m.dir = l === 'en' ? 'ltr' : 'rtl';
  s.querySelectorAll('[data-mlang]').forEach(b => b.classList.toggle('on', b.dataset.mlang === l));
}
/* Navigation that the phone's back gesture / back button understands: an open sheet and an inner screen
   (inbox, recruit, team, print) each add a history entry, so "back" closes the sheet or returns to the main tab. */
const SUB = { inbox: 'props', recruit: 'market', team: 'today', print: 'today', portals: 'today', appfb: 'today' };
const NAV = { sheet: false, skip: 0, q: [] };
/* own history entries: pushes wait while a "back" we started is still in flight, so entries never get mixed up */
function navPush(k) { if (NAV.skip) NAV.q.push(k); else history.pushState({ k }, ''); }
function navPop(n) { while (n && NAV.q.length) { NAV.q.pop(); n--; } if (n) { NAV.skip++; history.go(-n); } }
function sheet(html) {
  if (VOICE.rec?.state === 'recording') { VOICE.rec.onstop = null; VOICE.rec.stop(); voiceStopTracks(); }
  const S = $('#sheet');
  /* moving from a client or a property to another sheet: offer "‹ חזרה" to it */
  const prev = NAV.sheet && $('#ov').classList.contains('on') ? { cli: S.dataset.openCli, pid: S.dataset.pid, title: S.querySelector('.sh h2')?.textContent } : null;
  delete S.dataset.openCli; delete S.dataset.pid;
  S.innerHTML = html;
  /* header (title + ✕) stays fixed; everything else goes into the scrolling body */
  const h = S.querySelector(':scope > .sh'); const body = document.createElement('div'); body.className = 'sbody';
  [...S.childNodes].forEach(n => { if (n !== h) body.appendChild(n); }); S.appendChild(body); body.scrollTop = 0;
  if (h && prev && (prev.cli || prev.pid) && h.querySelector('h2')?.textContent !== prev.title)
    h.insertAdjacentHTML('afterbegin', `<button class="xb" ${prev.cli ? `data-cli="${esc(prev.cli)}"` : `data-open="${esc(prev.pid)}"`} aria-label="חזרה ל${esc(prev.title || '')}">‹ חזרה</button>`);
  $('#ov').classList.add('on'); document.body.style.overflow = 'hidden';
  if (me && !NAV.sheet) { NAV.sheet = true; navPush('sheet'); }
}
/* noHist: the history entry was already used up (phone back) or is handled by the caller */
function closeSheet(noHist) {
  if (VER.pending && !PWLOCK) { location.reload(); return; }
  if (PWLOCK) { if (NAV.sheet && noHist === true) history.pushState({ k: 'sheet' }, ''); return; }
  if (VOICE.rec?.state === 'recording') { VOICE.rec.onstop = null; VOICE.rec.stop(); voiceStopTracks(); }
  if (!me) return;
  $('#ov').classList.remove('on'); document.body.style.overflow = ''; const s = $('#sheet'); for (const k of Object.keys(s.dataset)) delete s.dataset[k];
  if (NAV.sheet) { NAV.sheet = false; if (noHist !== true) navPop(1); }
}
function goTab(t) {
  const from = tab; let pops = 0, push = false;
  if (NAV.sheet) { closeSheet(true); pops++; }
  if (SUB[from] && !SUB[t]) pops++;
  if (SUB[t] && !SUB[from]) push = true;
  if (pops && push) { if (NAV.q.length) NAV.q[NAV.q.length - 1] = 'sub'; else history.replaceState({ k: 'sub' }, ''); pops--; push = false; }
  if (pops) navPop(pops); if (push) navPush('sub');
  tab = t; render(); window.scrollTo(0, 0);
}
window.addEventListener('popstate', () => {
  if (NAV.skip) {
    NAV.skip--;
    if (!NAV.skip) for (const k of NAV.q.splice(0)) if ((k === 'sheet' && NAV.sheet) || (k === 'sub' && SUB[tab])) history.pushState({ k }, '');
    return;
  }
  if (NAV.sheet) { closeSheet(true); return; }
  if (SUB[tab]) { tab = SUB[tab]; render(); window.scrollTo(0, 0); }
});
/* height of the sticky header, for the back link that sticks under it */
new ResizeObserver(() => document.documentElement.style.setProperty('--hh', document.querySelector('header').offsetHeight + 'px')).observe(document.querySelector('header'));
function render() {
  if (!me) return;
  const n = INBOX.length;
  const dn = dueTasks(me).length;
  const tabs = [['today', 'היום' + (dn ? `<i>${dn}</i>` : '')], ['props', 'נכסים' + (n ? `<i>${n}</i>` : '')], ['clients', 'לקוחות'], ['market', 'שוק']];
  const on = SUB[tab] || tab;
  $('#tabs').innerHTML = tabs.map(([k, l]) => `<button class="${on === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('');
  const a = ag(me); $('#meBtn').innerHTML = `<span>${esc(a ? a.name : '')}</span>${a ? av(me) : ''}`;
  $('#app').innerHTML = { today: viewToday, props: viewProps, clients: viewClients, market: viewMarket, recruit: viewRecruit, inbox: viewInbox, team: viewTeam, print: viewPrint, portals: viewPortals, appfb: viewAppFeedback }[tab]();
  $('#app').classList.toggle('slim', tab !== 'props');
  $('#fab').style.display = tab === 'props' ? '' : 'none'; selbar();
}
function selbar() {
  const onP = tab === 'props' && sel.size > 0, onM = tab === 'market' && msel.size > 0;
  $('#selN').textContent = onP ? `נבחרו ${sel.size} נכסים` : `נבחרו ${msel.size} מודעות מהשוק`;
  $('#selbar').classList.toggle('on', onP || onM);
}

async function boot() {
  const h = new URLSearchParams(location.hash.slice(1));
  const linkFail = 'הקישור הזה כבר לא בתוקף – כנראה נלחץ קישור ישן. אם רן שלח קישור חדש, פתחו את ההודעה האחרונה ממנו בוואטסאפ ולחצו עליו. אם קבעתם סיסמה – אפשר להיכנס כאן עם השם והסיסמה. אחרת, בקשו מרן קישור חדש:';
  let viaLink = false;
  if (h.get('join') || h.get('invite')) {
    history.replaceState(null, '', location.pathname); viaLink = true;
    let token_hash = h.get('invite'), email = null, name = '';
    if (h.get('join')) {
      const { data, error } = await sb.functions.invoke('crm-admin', { body: { action: 'redeem', token: h.get('join') } });
      if (error || !data?.token_hash) return loginSheet(linkFail, true);
      ({ token_hash, email, name } = data);
    }
    const { data: { session: cur } } = await sb.auth.getSession();
    if (cur && email && cur.user.email !== email && !confirm(`המכשיר הזה מחובר כבר כמשתמש אחר. הקישור שייך ל${name}.\nלהתנתק ולהיכנס בתור ${name}?`)) { /* keep the current user */ }
    else {
      const { error } = await sb.auth.verifyOtp({ token_hash, type: 'magiclink' });
      if (error) { const { data: { session: still } } = await sb.auth.getSession(); if (!still) return loginSheet(linkFail, true); toast('הקישור כבר לא בתוקף – נשארת מחובר/ת כרגיל'); }
    }
  }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return loginSheet();
  const { data: prof, error } = await sb.from('crm_profiles').select('*').order('full_name');
  if (error) return loginSheet('שגיאה בטעינה: ' + error.message);
  A = prof.filter(p => p.active).map(p => ({ id: p.key, name: p.full_name, nameEn: p.name_en, signNames: p.sign_names || [], phone: p.phone, email: p.email || '', license: p.license || '', admin: p.role === 'admin', activated: !!p.auth_user_id, uid: p.auth_user_id, gapsSkip: p.gaps_skip || [] }));
  meRow = A.find(a => a.uid === session.user.id);
  if (!meRow) { await sb.auth.signOut(); return loginSheet('החשבון לא מקושר לסוכן פעיל. פנו למנהל.'); }
  me = meRow.id; localStorage.setItem('kcrm-last', me);
  $('#app').innerHTML = '<div class="empty">טוען…</div>';
  try { await loadAll(); } catch (e) { return fail(e, 'טעינת הנתונים נכשלה'); }
  $('#afBtn').style.display = ''; closeSheet(); render();
  /* no password yet: offer one right after a link sign-in, and once on each device for agents already signed in */
  if (session.user.user_metadata?.pw_set) { try { localStorage.removeItem('kcrm-pwreq'); } catch (_) { } }
  else if (viaLink || localStorage.getItem('kcrm-pwreq')) { try { localStorage.setItem('kcrm-pwreq', '1'); localStorage.setItem('kcrm-pwask', '1'); } catch (_) { } pwSheet(true, true); }
  else if (!localStorage.getItem('kcrm-pwask')) { try { localStorage.setItem('kcrm-pwask', '1'); } catch (_) { } pwSheet(true); }
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  /* the sheet element itself carries data-* state (pid, ids…) – never treat it as a clicked control */
  const q = s => { const el = e.target.closest(s); return el && el.id !== 'sheet' ? el : null; }; let t;
  try {
    if ((t = q('[data-pick]'))) { e.stopPropagation(); const id = t.dataset.pick; sel.has(id) ? sel.delete(id) : sel.add(id); const c = t.closest('.card'); c.classList.toggle('picked', sel.has(id)); t.innerHTML = sel.has(id) ? ic('check') : ''; t.setAttribute('aria-pressed', sel.has(id)); selbar(); return; }
    if ((t = q('[data-mpick]'))) { e.stopPropagation(); const id = t.dataset.mpick; t.checked ? msel.add(id) : msel.delete(id); t.closest('.lc')?.classList.toggle('picked', t.checked); const c = $('.count'); selbar(); return; }
    if ((t = q('[data-munpick]'))) { msel.delete(t.dataset.munpick); const l = $('#sheet').dataset.lang; const ids = $('#sheet').dataset.ids.split(',').filter(x => x !== t.dataset.munpick); if (ids.length) { marketSendSheet(ids, $('#cliSel')?.value); if (l === 'en') { $('#sheet').dataset.lang = 'en'; rebuildMsg(); } } else { closeSheet(); render(); } selbar(); return; }
    if ((t = q('[data-pedit]'))) { if (props[t.dataset.pedit]) editSheet(t.dataset.pedit); return; }
    if ((t = q('[data-gskip]'))) { const [k, g] = t.dataset.gskip.split('|'); const a = ag(k); const next = [...new Set([...(a.gapsSkip || []), g])]; const { error } = await sb.from('crm_profiles').update({ gaps_skip: next }).eq('key', k); if (error) throw error; a.gapsSkip = next; toast('סומן כלא רלוונטי'); render(); return; }
    if ((t = q('[data-gunskip]'))) { const a = ag(t.dataset.gunskip); const { error } = await sb.from('crm_profiles').update({ gaps_skip: [] }).eq('key', a.id); if (error) throw error; a.gapsSkip = []; render(); return; }
    if ((t = q('[data-portreq]'))) { portReqSheet(t.dataset.portreq); return; }
    if ((t = q('[data-portpub]'))) { if (portAdmin()) portPubSheet(t.dataset.portpub, t.dataset.rid); return; }
    if ((t = q('[data-copyk]'))) { const v = PC[+t.dataset.copyk] ?? ''; navigator.clipboard?.writeText(v).then(() => toast('הועתק')).catch(() => toast('ההעתקה נחסמה')); return; }
    if ((t = q('[data-porten]'))) { await portTranslate(t.dataset.porten); return; }
    if ((t = q('[data-copyen]'))) { const v = portEnglish(props[$('#sheet').dataset.portid]); navigator.clipboard?.writeText(v).then(() => toast('Copied')).catch(() => toast('ההעתקה נחסמה')); return; }
    if ((t = q('[data-portzip]'))) { await portZip(t.dataset.portzip); return; }
    if ((t = q('[data-portno]'))) { const why = prompt('למה לא? (הסוכן יראה את זה, לא חובה)', ''); if (why === null) return; const { error } = await sb.from('crm_portal_requests').update({ status: 'rejected', reject_reason: why || null, decided_by: me, decided_at: new Date().toISOString() }).eq('id', t.dataset.portno); if (error) throw error; await portLoad(); closeSheet(); render(); toast('נרשם'); return; }
    if ((t = q('[data-portcancel]'))) { const r = PORT.find(x => x.id === t.dataset.portcancel); const { error } = await sb.from('crm_portal_requests').update({ status: 'cancelled' }).eq('id', r.id); if (error) throw error; await portLoad(); detail(r.property_id); render(); toast('הבקשה בוטלה'); return; }
    if ((t = q('[data-open]'))) { detail(t.dataset.open); return; }
    if ((t = q('[data-view]'))) { F.view = t.dataset.view; render(); return; }
    if ((t = q('[data-tab]'))) { goTab(t.dataset.tab); return; }
    if ((t = q('[data-mlang]'))) { $('#sheet').dataset.lang = t.dataset.mlang; rebuildMsg(); return; }
    if ((t = q('[data-premove]'))) {
      const p = props[t.dataset.premove]; if (!p) return;
      if (!confirm(`להסיר את "${p.title}"?\nהנכס ייעלם מהרשימות, מהמשימות ומהאתר. אפשר להחזיר אותו בכל רגע (נכסים ← "נכסים שהוסרו").`)) return;
      const { error } = await sb.from('crm_properties').update({ status: 'הוסר', on_site: false }).eq('id', p.id); if (error) throw error;
      p.status = 'הוסר'; p.onSite = false;
      const open = TASKS.filter(x => x.property_id === p.id && x.status === 'open');
      if (open.length) { await sb.from('crm_tasks').update({ status: 'skipped', done_at: new Date().toISOString() }).in('id', open.map(x => x.id)); open.forEach(x => { x.status = 'skipped'; }); }
      closeSheet(); render(); toast('הנכס הוסר'); return;
    }
    if ((t = q('[data-copylink]'))) { navigator.clipboard?.writeText(t.dataset.copylink).then(() => toast('הקישור הועתק – בוואטסאפ יופיע עם תמונה')).catch(() => toast(t.dataset.copylink)); return; }
    if ((t = q('[data-cover]'))) { draft.unshift(draft.splice(+t.dataset.cover, 1)[0]); renderThumbs(); return; }
    if ((t = q('[data-rmph]'))) { draft.splice(+t.dataset.rmph, 1); renderThumbs(); return; }
    if ((t = q('[data-import]'))) { const x = INBOX.find(i => i.id === t.dataset.import); const pre = { ...parseListing(x.body || ''), desc: x.body, _inbox: x.id, price: x.price || undefined, sqm: x.sqm || undefined, rooms: x.rooms || undefined, hood: x.hood || undefined, address: x.address || undefined, exclusive: !!x.exclusive, source: 'וואטסאפ' }; editSheet(null, pre); return; }
    if ((t = q('[data-ignore]'))) { await decideInbox(t.dataset.ignore, 'ignored'); render(); toast('הוסר מהרשימה'); return; }
    if ((t = q('[data-sendmatch]'))) { const c = clients[t.dataset.sendmatch]; sendSheet(matches(c).slice(0, 8).map(p => p.id), c.id); return; }
    if ((t = q('[data-ownerupd]'))) { ownerSheet(t.dataset.ownerupd); return; }
    if ((t = q('[data-react]'))) { await setReaction(t.dataset.rc, t.dataset.ri, t.dataset.react); return; }
    if ((t = q('[data-editcli]'))) { clientSheet(t.dataset.editcli); return; }
    if ((t = q('[data-signadd]'))) { const phones = new Set(Object.values(clients).map(c => String(c.phone || '').replace(/\D/g, '').slice(-9))); const s = SIGN.filter(x => !phones.has(String(x.client_phone || '').replace(/\D/g, '').slice(-9)))[+t.dataset.signadd]; clientSheet(null, { name: s.client_name, phone: s.client_phone, budget: s.prop_price || '', notes: `מאפליקציית ההחתמות (${dmy(s.created_at)}): ${s.type_name || ''}${s.addr ? ' – ' + s.addr : ''}`, source: 'החתמות' }); return; }
    if ((t = q('[data-hsug]'))) { const inp = t.closest('.hoodpick').querySelector('.hq'); hoodAdd(t.closest('form'), t.dataset.hsug); inp.value = ''; hoodSuggest(inp); return; }
    if ((t = q('[data-impone]'))) { const c = IMP.all.find(x => x.tel === t.dataset.impone); if (c && c.done !== 'add') { c.done = ''; IMP.list = [c]; IMP.i = 0; IMP.picked = false; impCard(); } return; }
    if ((t = q('[data-invite]'))) { await invite(t.dataset.invite); return; }
    if ((t = q('[data-tdo]'))) { await taskDo(t.dataset.tdo, +t.dataset.tid); return; }
    if ((t = q('[data-rsend]'))) { readySheet(t.dataset.rsend); return; }
    if ((t = q('[data-rdismiss]'))) { const c = clients[t.dataset.rdismiss]; await markSent(c.id, readyFor(c).map(x => x.p.id), 'dismissed'); closeSheet(); render(); toast('הוסר מההתאמות של ' + c.name); return; }
    if ((t = q('[data-rpick]'))) { rebuildMsg(); return; }
    if ((t = q('[data-revive]'))) { const c = clients[t.dataset.revive]; await startPlan(c.id, 'revive'); const first = TASKS.find(x => x.client_id === c.id && x.plan === 'revive' && x.step === 0 && x.status === 'open'); await taskDo('wa', first.id); return; }
    if ((t = q('[data-log]'))) { e.preventDefault(); const cid = t.dataset.lc; if (t.dataset.log === 'call' && q('#app')) { await logActivity(cid, 'call'); render(); toast('נרשם: ' + clients[cid].name); } else logSheet(cid, t.dataset.log); return; }
    if ((t = q('[data-stopplan]'))) { const cid = t.dataset.stopplan; await closeTasks(TASKS.filter(x => x.client_id === cid && x.status === 'open').map(x => x.id), 'skipped'); clientDetail(cid); render(); toast('התוכנית נעצרה'); return; }
    if ((t = q('[data-plan]'))) { await startPlan(t.dataset.pc, t.dataset.plan); clientDetail(t.dataset.pc); render(); toast('התוכנית הופעלה – המשימות בלשונית "היום"'); return; }
    if ((t = q('[data-prkind]'))) { const f = $('#prform'); await printSheet(t.dataset.prkind, f?.elements.for?.value || PR.for || me); return; }
    if ((t = q('[data-puphoto]'))) { const id = t.dataset.puphoto; t.disabled = true; const { data, error } = await sb.from('crm_profile_updates').select('photo').eq('id', id).single(); if (error) throw error; $('#pux-' + id).innerHTML = `<img src="${data.photo}" alt="" style="max-width:220px;border-radius:10px;margin-top:8px">`; t.remove(); return; }
    if ((t = q('[data-puundo]'))) { const id = t.dataset.puundo; const u = PU.find(x => x.id === id); if (!confirm(`לבטל את העדכון של ${ag(u?.agent_key)?.name || ''} ולהחזיר את הפרטים הקודמים?`)) return; const { error } = await sb.rpc('crm_undo_profile_update', { p_id: id }); if (error) throw error; await loadAll(); await puLoad(); render(); toast('בוטל – הפרטים הקודמים חזרו'); return; }
    if ((t = q('[data-puseen]'))) { const id = t.dataset.puseen; const ids = id === 'all' ? PU.filter(u => u.status === 'applied' && !u.seen_at).map(u => u.id) : [id]; const now = new Date().toISOString(); const { error } = await sb.from('crm_profile_updates').update({ seen_at: now }).in('id', ids); if (error) throw error; PU.forEach(u => ids.includes(u.id) && (u.seen_at = now)); render(); return; }
    if ((t = q('[data-pudone]'))) { const id = t.dataset.pudone; const { error } = await sb.from('crm_profile_updates').update({ status: 'applied', applied_at: new Date().toISOString() }).eq('id', id); if (error) throw error; const u = PU.find(x => x.id === id); if (u) u.status = 'applied'; render(); toast('סומן כעודכן'); return; }
    if ((t = q('[data-afshow]'))) { AFL.show = t.dataset.afshow; render(); return; }
    if ((t = q('[data-afplay]'))) { const id = t.dataset.afplay; t.disabled = true; const a = await afFetch(id, 'audio'); t.disabled = false; const box = $('#afx-' + id); box.innerHTML = `<audio controls autoplay src="${a}" style="width:100%;margin-top:8px"></audio>`; return; }
    if ((t = q('[data-afshot]'))) { const id = t.dataset.afshot; t.disabled = true; const sh = await afFetch(id, 'shot'); t.disabled = false; const box = $('#afx-' + id); if (!sh) { toast('אין צילום מסך למשוב הזה'); return; } box.insertAdjacentHTML('beforeend', `<img class="shot" src="${sh}" alt="צילום המסך">`); t.remove(); return; }
    if ((t = q('[data-afdone]')) || (t = q('[data-afreopen]'))) { const id = t.dataset.afdone || t.dataset.afreopen; const done = !!t.dataset.afdone; const { error } = await sb.from('crm_feedback').update({ status: done ? 'done' : 'new', resolved_at: done ? new Date().toISOString() : null }).eq('id', id); if (error) throw error; const f = AFL.list.find(x => x.id === id); if (f) f.status = done ? 'done' : 'new'; render(); return; }
    if ((t = q('[data-prph]'))) { const u = t.dataset.prph; const i = PR.photos.indexOf(u); if (i >= 0) PR.photos.splice(i, 1); else if (PR.photos.length < 3) PR.photos.push(u); else return toast('עד 3 תמונות'); const f = $('#prform'); const keep = Object.fromEntries(new FormData(f)); await printSheet('flyer', keep.for || PR.for); const f2 = $('#prform'); for (const [k, v] of Object.entries(keep)) if (f2.elements[k] && !['prop', 'for'].includes(k) && f2.elements[k].type !== 'radio') f2.elements[k].value = v; prPreview(); return; }
    if ((t = q('[data-pr1]'))) { await prFirstDecide(t.dataset.pr1, 'approved'); toast('אושר – עבר לרן'); return; }
    if ((t = q('[data-prundo]'))) { await prFirstDecide(t.dataset.prundo, null); return; }
    if ((t = q('[data-prok]'))) { await prApprove([t.dataset.prok]); return; }
    if ((t = q('[data-prokall]'))) { await prApprove(PRN.filter(r => r.status === 'pending').map(r => r.id)); return; }
    if ((t = q('[data-prmanual]'))) { await prManualSheet(); return; }
    if ((t = q('[data-prpdf]'))) { const w = window.open('', '_blank'); const f = await prPdf(t.dataset.prpdf); const u = URL.createObjectURL(f); if (w) w.location = u; else location.href = u; return; }
    if ((t = q('[data-prno]'))) { const why = prompt('סיבה (תוצג לסוכן, לא חובה):', ''); if (why === null) return; if (!prFinal()) { await prFirstDecide(t.dataset.prno, 'rejected', why || null); toast('נרשם – רן יראה את זה'); return; } const { error } = await sb.from('crm_print_requests').update({ status: 'rejected', reject_reason: why || null, decided_by: me, decided_at: new Date().toISOString() }).eq('id', t.dataset.prno); if (error) throw error; await prLoad(); render(); toast('הבקשה לא אושרה'); return; }
    if ((t = q('[data-prcancel]'))) { const { error } = await sb.from('crm_print_requests').update({ status: 'cancelled' }).eq('id', t.dataset.prcancel); if (error) throw error; await prLoad(); printSheet(); toast('הבקשה בוטלה'); return; }
    if ((t = q('[data-tvas]'))) { TV.as = t.dataset.tvas; goTab('today'); return; }
    if ((t = q('[data-nudge]'))) { const a2 = ag(t.dataset.nudge); const [d, r] = t.dataset.n.split('|'); window.open(wa(a2.phone, `היי ${firstName(a2.name)}, מחכים לך ב-CRM: ${d} משימות להיום ו-${r} לקוחות עם נכסים מוכנים לשליחה.\nhttps://crm.kings-jerusalem.com`), '_blank', 'noopener'); return; }
    if ((t = q('a[href="#"][data-cli]'))) { e.preventDefault(); clientDetail(t.dataset.cli); return; }
    if (q('a[href]') && !q('[data-a]')) return;
    if ((t = q('[data-cli]'))) { clientDetail(t.dataset.cli); return; }
    if (e.target === $('#ov')) { closeSheet(); return; }
    const el = q('[data-a]'); const a = el?.dataset.a; if (!a) return;
    if (a === 'boot') { e.preventDefault(); bootSheet(); }
    if (a === 'toLogin') loginSheet();
    if (a === 'close') closeSheet();
    if (a === 'team') goTab('team');
    if (a === 'clearSel') { if (tab === 'market') msel.clear(); else sel.clear(); render(); }
    if (a === 'sendSel') { if (tab === 'market') marketSendSheet([...msel]); else sendSheet([...sel]); }
    if (a === 'msendSel') { const cid = el.dataset.cid; marketSendSheet([...msel], cid); }
    if (a === 'sendOne') sendSheet([el.dataset.id]);
    if (a === 'add') editSheet(null);
    if (a === 'edit') editSheet(el.dataset.id);
    if (a === 'addClient') clientSheet(null);
    if (a === 'import') importSheet();
    if (a === 'voice') voiceToggle();
    if (a === 'impGo') { IMP.i = 0; impCard(); }
    if (a === 'impOver') importOverview();
    if (a === 'impSkip') { const c = IMP.list[IMP.i]; if (c) { c.done = 'skip'; waMark(c, 'skip'); IMP.skipped++; IMP.i++; } impCard(); }
    if (a === 'waOpen') await waOpen();
    if (a === 'waHelp') waHelp();
    if (a === 'waReview') await waReview();
    if (a === 'waRelink') { waStop(); waLinkForm(); }
    if (a === 'waCopy') { try { await navigator.clipboard.writeText((waMine()?.pairing_code || '').replace('-', '')); toast('הקוד הועתק'); } catch (_) { } }
    if (a === 'waManage') await waManage();
    if (a === 'waUnlink') { if (!confirm('לנתק את הוואטסאפ שלך מהמערכת? אנשי הקשר שנאספו יימחקו (לקוחות שכבר הוספת נשארים).')) return; const { error } = await sb.rpc('wa_request', { p_kind: 'unlink' }); if (error) throw error; closeSheet(); toast('הוואטסאפ ינותק תוך כמה שניות'); setTimeout(() => waLoad().then(render).catch(() => { }), 8000); }
    if (a === 'waAllow') { const { error } = await sb.rpc('wa_request', { p_kind: 'allow', p_allow_admin: el.checked }); if (error) throw error; toast(el.checked ? 'ההנהלה יכולה ללחוץ סנכרון בשבילך' : 'רק את/ה מסנכרנ/ת'); }
    if (a === 'waAdminSync') { const { error } = await sb.rpc('wa_request', { p_kind: 'sync', p_agent: el.dataset.agent }); if (error) throw error; toast(`הסנכרון נשלח – ${ag(el.dataset.agent)?.name || ''} יראה את אנשי הקשר לאישור`); }
    if (a === 'impBack') { let j = IMP.i - 1; while (j > 0 && IMP.list[j].done === 'add') j--; if (IMP.list[j] && IMP.list[j].done !== 'add') { if (IMP.list[j].done === 'skip') IMP.skipped--; IMP.list[j].done = ''; IMP.i = j; } impCard(); }
    if (a === 'impStop') { IMP.i = IMP.list.length; impCard(); }
    if (a === 'impPick') { try { const r = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: true }); if (r?.length) loadContacts(r.map(x => ({ name: (x.name || [])[0] || '', tels: x.tel || [], org: '', title: '', note: '', cats: '' })), true); } catch (err) { toast('הגישה לאנשי הקשר לא אושרה'); } }
    if (a === 'more') { MF.shown += 60; render(); }
    if (a === 'mfilter') filterSheet(el.dataset.kind);
    if (a === 'mclear') { Object.assign(el.dataset.kind === 'props' ? F : MF, clone(FL0)); MF.shown = 60; closeSheet(); render(); }
    if (a === 'pw') pwSheet(false);
    if (a === 'print') await printSheet(undefined, me);
    if (a === 'puOpen') puSheet();
    if (a === 'puCopy') { const txt = puBundle(); try { await navigator.clipboard.writeText(txt); toast('הועתק ✓ – מדביקים בשיחה עם Claude'); } catch (_) { if (navigator.share) await navigator.share({ text: txt }).catch(() => { }); else prompt('להעתיק:', txt); } }
    if (a === 'afCopy') { const txt = afBundle(); try { await navigator.clipboard.writeText(txt); toast('הועתק ✓ – מדביקים בשיחה עם Claude'); } catch (_) { if (navigator.share) await navigator.share({ text: txt }).catch(() => { }); else prompt('להעתיק:', txt); } }
    if (a === 'prShare') { const fs = []; for (const id of PR.manual.ids) fs.push(await prPdf(id)); const data = { files: fs, title: PR.manual.subject, text: PR.manual.body }; if (navigator.canShare?.(data)) await navigator.share(data).catch(() => { }); else toast('השיתוף לא נתמך כאן – השתמשו ב"הורדה" ו"מייל"'); }
    if (a === 'prDl') { for (const id of PR.manual.ids) { const f = await prPdf(id); const l = document.createElement('a'); l.href = URL.createObjectURL(f); l.download = f.name; document.body.append(l); l.click(); l.remove(); } }
    if (a === 'prMarkSent') { const now = new Date().toISOString(); const { error } = await sb.from('crm_print_requests').update({ status: 'sent', sent_at: now }).in('id', PR.manual.ids); if (error) throw error; await prLoad(); closeSheet(); render(); toast('סומן כנשלח ✓'); }
    if (a === 'reload') { closeSheet(); await loadAll(); render(); toast('עודכן'); }
    if (a === 'logout') { await sb.auth.signOut(); me = ''; location.reload(); }
    if (a === 'autofill') { const o = parseListing($('#pasteTxt').value); const f = $('#pform'); for (const [k, v] of Object.entries(o)) { const x = f.elements[k]; if (!x || x instanceof RadioNodeList) continue; if (x.type === 'checkbox') x.checked = !!v; else x.value = v; } if (!f.elements.desc.value) f.elements.desc.value = $('#pasteTxt').value; toast(Object.keys(o).length ? 'מולאו ' + Object.keys(o).length + ' שדות – כדאי לבדוק' : 'לא זוהו פרטים'); }
    if (a === 'ownerWa') { const ph = $('#ownPhone').value.trim(); if (!ph) return toast('חסר טלפון של בעל הנכס'); window.open(wa(ph, $('#ownMsg').value), '_blank', 'noopener'); return; }
    if (a === 'ownerCopy') { navigator.clipboard?.writeText($('#ownMsg').value).then(() => toast('ההודעה הועתקה')).catch(() => toast('ההעתקה נחסמה')); return; }
    if (a === 'openWa') { const ph = $('#cliPhone')?.value || ''; const link = ph ? wa(ph, $('#msg').value) : 'https://wa.me/?text=' + encodeURIComponent($('#msg').value); window.open(link, '_blank', 'noopener'); await afterSendSafe(); }
    if (a === 'shareImgs') { await shareWithImages(); await afterSendSafe(); }
    if (a === 'copyMsg') { navigator.clipboard?.writeText($('#msg').value).then(() => toast('ההודעה הועתקה')).catch(() => toast('ההעתקה נחסמה')); await afterSendSafe(); }
  } catch (err) { fail(err); }
});
document.addEventListener('change', async e => {
  if (e.target.name === 'photo' && e.target.closest('#puform')) { const f = e.target.files[0]; $('#puprev').innerHTML = f ? `<img src="${URL.createObjectURL(f)}" alt="" style="max-width:160px;max-height:200px;border-radius:12px;display:block">` : ''; return; }
  const t = e.target, s = $('#sheet');
  try {
    if (t.id === 'tvas') { TV.as = t.value; render(); }
    if (t.dataset?.wagroup) { const { error } = await sb.rpc('wa_group_set', { p_jid: t.dataset.wagroup, p_role: t.value }); if (error) throw error; const g = WA.groups?.find(x => x.jid === t.dataset.wagroup); if (g) g.role = t.value; toast('נשמר'); return; }
    if (t.name === 'prop' && t.closest('#prform')) { PR.prop = t.value; PR.photos = null; await printSheet('flyer', $('#prform').elements.for?.value || PR.for); return; }
    if (t.name === 'for' && t.closest('#prform')) { await printSheet($('#prform').dataset.kind, t.value, $('#prform').elements.variant.value); return; }
    if (t.closest?.('#prform')) { prPreview(); return; }
        if (t.id === 'cliSel') { $('#cliPhone').value = clients[t.value]?.phone || ''; rebuildMsg(); }
    if (t.id === 'impShot' && t.files[0]) {
      const f = t.files[0]; t.value = ''; toast('קורא את התמונה…');
      const blob = await (await fetch(await puResize(f, 1800))).blob();
      const r = await fetch('/api/scan', { method: 'POST', headers: { ...(await authHdr()), 'Content-Type': 'image/jpeg' }, body: blob });
      const o = await r.json().catch(() => ({}));
      if (!r.ok) return toast(o.message || 'הקריאה נכשלה');
      if (!o.contacts?.length) return toast('לא נמצאו מספרי טלפון בתמונה');
      loadContacts(o.contacts.map(c => ({ name: c.name || '', tels: [c.phone], org: '', title: '', note: c.note || '', cats: '' })), true);
      return;
    }
    if (t.id === 'impFile' && t.files[0]) { const f = t.files[0]; if (f.size > 30e6) return toast('הקובץ גדול מדי'); const txt = await f.text(); const list = /BEGIN:VCARD/i.test(txt) ? parseVcf(txt) : parseCsv(txt); if (!list.length) return toast('לא נמצאו אנשי קשר בקובץ'); loadContacts(list); return; }
    if (t.id === 'photoIn') { for (const f of [...t.files].slice(0, 20)) { const b = await shrink(f); if (b) draft.push({ blob: b, blobUrl: URL.createObjectURL(b) }); } renderThumbs(); t.value = ''; }
    if (t.name === 'hoods' || t.name === 'co' || t.name === 'types' || t.name === 'srcs' || t.name === 'roles') t.closest('.chip').classList.toggle('on', t.checked);
    if (t.name === 'roles') rolesSync(t.form);
    const pid = s.dataset.pid; if (!pid) return; const p = { ...props[pid] };
    if (t.dataset.toggle) { p.onSite = t.checked; await saveProp(p); detail(pid); render(); toast(t.checked ? 'פורסם באתר' : 'הוסר מהאתר'); }
    if (t.dataset.field) { p[t.dataset.field] = t.value; await saveProp(p); render(); toast('עודכן'); }
    if (t.dataset.priv !== undefined) { await savePriv(pid, { ...(p.priv || {}), [t.dataset.priv]: t.value }); toast('נשמר'); }
  } catch (err) { fail(err, 'השמירה נכשלה'); }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.closest?.('#prform')) { prPreview(); return; }
  if (el.classList?.contains('hq')) { hoodSuggest(el); return; }
  if (el.id === 'impQ') { IMP.q = el.value; $('#impRes').innerHTML = impResults(); return; }
  if (el.id === 'mq' || el.id === 'q' || el.id === 'cq') {
    clearTimeout(el._t); el._t = setTimeout(() => { if (el.id === 'mq') MF.q = el.value; else if (el.id === 'cq') CF.q = el.value; else F.q = el.value; MF.shown = 60; const id = el.id, pos = el.selectionStart; render(); const n = $('#' + id); n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) { } }, 300);
  }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, s = $('#sheet'); const btn = f.querySelector('[type=submit]'); if (btn) btn.disabled = true;
  try {
    if (f.id === 'puform') { await puSubmit(f); return; }
    if (f.id === 'prform') {
      const v = prVals(f); const d = v.details;
      if (PRN.some(r => r.agent_key === v.agent_key && r.kind === v.kind && r.status === 'pending')) return toast('כבר יש בקשה שממתינה');
      const empty = Object.keys(d).filter(k => !['rings', 'license', 'photos', 'desc', 'hood', 'facts'].includes(k) && !String(d[k]).trim());
      if (v.kind === 'flyer' && !d.photos.length) return toast('צריך לבחור לפחות תמונה אחת');
      if (empty.length) return toast('חסר: ' + empty.map(k => PR_LBL[k]).join(', '));
      const { data, error } = await sb.from('crm_print_requests').insert(v).select().single(); if (error) throw error;
      PRN.unshift(data);
      if (isAdmin()) goTab('print'); else { closeSheet(); render(); }
      toast(isAdmin() ? 'נשמר – אפשר לאשר במסך אישורי הדפסה' : 'נשלח למנהל לאישור ✓');
      return;
    }
    if (f.id === 'portform') {
      const id = s.dataset.portid; const portals = new FormData(f).getAll('portals'); if (!portals.length) return toast('צריך לבחור יד2 או מדלן');
      const { data, error } = await sb.from('crm_portal_requests').insert({ property_id: id, agent_key: me, portals, note: f.elements.note.value.trim() || null }).select().single(); if (error) throw error;
      PORT.unshift(data); detail(id); render(); toast('הבקשה נשלחה לרן ✓'); return;
    }
    if (f.id === 'pubform') {
      const id = s.dataset.portid, rid = s.dataset.rid, p = props[id], now = new Date().toISOString(); const portals = {};
      for (const k of Object.keys(PORTALS)) if (f.elements['on_' + k].checked) portals[k] = { url: f.elements['url_' + k].value.trim() || null, at: p.portals?.[k]?.at || now };
      if (rid && !Object.keys(portals).length) return toast('לסמן איפה עלה, או "לא להעלות"');
      const { data, error } = await sb.from('crm_properties').update({ portals }).eq('id', id).select().single(); if (error) throw error;
      props[id] = { ...fromProp(data), priv: p.priv };
      if (rid) { const r = await sb.from('crm_portal_requests').update({ status: 'published', decided_by: me, decided_at: now }).eq('id', rid); if (r.error) throw r.error; }
      await portLoad(); closeSheet(); render(); toast(Object.keys(portals).length ? 'נשמר – עלה ' + portWhere(Object.keys(portals)) + ' ✓' : 'סומן כלא מפורסם'); return;
    }
    if (f.id === 'logform') {
      const cid = s.dataset.lc, kind = s.dataset.lk, prop = f.elements.prop?.value || null, note = f.elements.note.value.trim();
      const day = f.elements.at?.value || '';
      await logActivity(cid, kind, note, [], prop, day && day !== isoDay(new Date()) ? new Date(day + 'T12:00:00+02:00').toISOString() : null);
      if (kind === 'viewing') { await startPlan(cid, 'viewing', { propId: prop }); if (prop && !sentSet(cid).has(prop)) await markSent(cid, [prop], 'viewed'); }
      clientDetail(cid); render(); toast(kind === 'viewing' ? 'נרשם, ותוכנית "אחרי ביקור" הופעלה' : 'נרשם'); return;
    }
    if (f.id === 'mfform') {
      const fd = new FormData(f); const num = v => String(v || '').replace(/[^\d.]/g, '');
      Object.assign(f.dataset.kind === 'props' ? F : MF, { hoods: fd.getAll('hoods'), types: fd.getAll('types'), srcs: fd.getAll('srcs'), rMin: num(fd.get('rMin')), rMax: num(fd.get('rMax')), pMin: num(fd.get('pMin')), pMax: num(fd.get('pMax')), sMin: num(fd.get('sMin')), sMax: num(fd.get('sMax')), ppmMax: num(fd.get('ppmMax')), age: fd.get('age') || '', sort: fd.get('sort') || 'new', drop: !!f.elements.drop?.checked, site: fd.get('site') || '' }); MF.shown = 60;
      closeSheet(); render(); window.scrollTo(0, 0); return;
    }
    if (f.id === 'lform') {
      if (!f.elements.key.value && /@agents\.kings-jerusalem\.com$/.test(f.elements.username.value)) f.elements.key.value = f.elements.username.value.split('@')[0];
      const key = f.elements.key.value; try { localStorage.setItem('kcrm-last', key); } catch (_) { } const n = NAMES.find(x => x.key === key);
      if (n && !n.activated) return toast('החשבון עוד לא הופעל – בקשו מהמנהל קישור כניסה בוואטסאפ');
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
      PWLOCK = false; try { localStorage.removeItem('kcrm-pwreq'); } catch (_) { } $('#afBtn').style.display = ''; closeSheet(); toast('הסיסמה נשמרה ✓ – מעכשיו נכנסים עם השם והסיסמה'); return;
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
      const p = { ...old, id, title: d.title, deal: d.deal, type: d.type, hood: d.hood, address: d.address, price: +String(d.price).replace(/\D/g, '') || null, rooms: d.rooms ? +String(d.rooms).replace(',', '.') : null, sqm: +d.sqm || null, sqmOut: +d.sqmOut || null, floor: d.floor === '' ? null : +d.floor, owner: isAdmin() ? d.owner : (old.owner || me), co: new FormData(f).getAll('co'), exclUntil: d.exclUntil || null, exclusive: !!f.elements.exclusive.checked, onSite: !!f.elements.onSite.checked, home: !!f.elements.home.checked, desc: d.desc, ...portRead(d, old), photos, status: old.status || 'פעיל', source: old.source || (s.dataset.inbox ? 'וואטסאפ' : 'CRM') };
      p.listing = { ...(p.listing || old.listing || {}), msgHe: (d.msgHe || '').trim(), msgEn: (d.msgEn || '').trim() };
      await saveProp(p);
      if (d.privNotes?.trim()) { const pv = props[id].priv || old.priv || {}; await savePriv(id, { ...pv, notes: [pv.notes, d.privNotes.trim()].filter(Boolean).join('\n') }); }
      if (s.dataset.inbox) await decideInbox(s.dataset.inbox, 'imported', id);
      F.view = 'all'; goTab('props'); toast(s.dataset.eid ? 'הנכס עודכן' : 'הנכס נוסף'); return;
    }
    if (f.id === 'impform') { await impSave(f); return; }
    if (f.id === 'waform') { await waPair(f); return; }
    if (f.id === 'cform') {
      const id = s.dataset.cid || 'c' + Date.now().toString(36); const old = clients[id];
      const { row, lastc } = cliRow(f, id, old, s.dataset.csrc);
      const { data, error } = await sb.from('crm_clients').upsert(row).select().single(); if (error) throw error;
      clients[id] = fromCli(data); await setLastContact(id, lastc); if (!old && f.elements.plan?.checked) { try { await startPlan(id, 'new'); } catch (e) { fail(e, 'התוכנית לא נפתחה'); } }
      closeSheet(); render(); toast(old ? 'הלקוח נשמר' : (f.elements.plan?.checked ? 'הלקוח נוסף, והמשימה הראשונה מחכה בלשונית "היום"' : 'הלקוח נוסף')); return;
    }
  } catch (err) { fail(err, 'השמירה נכשלה'); } finally { if (btn) btn.disabled = false; }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList?.contains('hq')) { e.preventDefault(); const b = e.target.parentElement.querySelector('[data-hsug]'); if (b) b.click(); return; } if (e.key === 'Escape' && $('#ov').classList.contains('on')) closeSheet(); });
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && me && Date.now() - loadedAt > 120000 && !$('#ov').classList.contains('on')) { try { await loadAll(); render(); } catch (_) { } } });
$('#meBtn').addEventListener('click', () => me && meSheet());
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && me) location.reload(); });
boot();

/* ---------- auto-update: an app left open on the home screen keeps running the old version, so check for a new one
   whenever the app comes back to the front (and every 10 minutes). Reload right away if nothing is open;
   if a sheet/form is open, wait until it is closed so no one loses what they typed. ---------- */
async function verTag() {
  try { const r = await fetch('app.js', { method: 'HEAD', cache: 'no-store' }); return r.ok ? (r.headers.get('etag') || r.headers.get('last-modified')) : null; } catch (_) { return null; }
}
async function verCheck() {
  if (VER.pending || Date.now() - VER.at < 60000) return; VER.at = Date.now();
  const t = await verTag(); if (!t) return;
  if (!VER.tag) { VER.tag = t; return; }
  if (t === VER.tag) return;
  VER.pending = true;
  const busy = $('#ov').classList.contains('on') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || AF?.rec;
  if (!busy) location.reload();
}
verTag().then(t => { VER.tag = t; });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') verCheck(); });
setInterval(() => { if (document.visibilityState === 'visible') verCheck(); }, 600000);

/* login form: name list ↔ hidden username field (for iCloud Keychain / Google Password Manager autofill) */
document.addEventListener('change', e => { const f = e.target.form; if (f?.id === 'lform' && e.target.name === 'key') f.elements.username.value = e.target.value ? emailOf(e.target.value) : ''; });
document.addEventListener('input', e => { const f = e.target.form; if (f?.id === 'lform' && e.target.name === 'username') { const k = e.target.value.split('@')[0]; if (NAMES.some(n => n.key === k)) f.elements.key.value = k; } });
