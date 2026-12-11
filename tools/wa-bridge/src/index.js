/* Kings CRM – WhatsApp bridge (runs on the office Mac).
   1.4: listing posts in followed groups (Kings group, big real-estate groups) go to the CRM – office inbox only for
   an office agent's explicitly exclusive post, everything else to the market.
   1.3: also keeps the last messages of each private chat (on this Mac only) and sends real-estate chats, a few at a
   time within the daily free AI budget, to /api/wa-extract, which turns them into CRM fields for the agent to approve.
   Each agent links their WhatsApp once with a pairing code (Linked devices → Link with phone number).
   The bridge keeps only contact names, phone numbers and the date of the last chat – never message content –
   and sends them to Supabase when the agent (or management, if the agent allowed it) presses "sync".
   Jobs come from the wa_jobs table through token-guarded RPCs; nothing listens on the network. */
import makeWASocket, { useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestWaWebVersion } from 'baileys';
import pino from 'pino';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TAG = 'KINGS_WA_VERSION=1.4.0'; // the self-update checks this exact text in a downloaded bundle
const VERSION = TAG.split('=')[1];
const BASE = 'https://raw.githubusercontent.com/randayan22-beep/Kings-Website/main/tools/wa-bridge';
const DIR = process.env.KINGS_WA_DIR || process.cwd();
const DATA = path.join(DIR, 'data');
const SB = 'https://fqnvnaprmoujmxlizhva.supabase.co';
const KEY = 'sb_publishable_j7O4b-RIekwYLY_FWaIx9g_BN3jLSCY';
const TOKEN = (process.env.KINGS_WA_TOKEN || fs.readFileSync(path.join(DIR, 'token.txt'), 'utf8')).trim();
const PAIR_TIMEOUT = 6 * 60e3;      // a pairing code nobody entered expires
const AUTO_PUSH_FOR = 30 * 60e3;    // right after linking, push the first history sync without waiting for a button
const silent = pino({ level: 'silent' });
const LOG = []; let logDirty = true;
const log = (...a) => { const line = new Date().toISOString() + ' ' + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); console.log(line); LOG.push(line); if (LOG.length > 120) LOG.shift(); logDirty = true; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(DATA, { recursive: true });

async function rpc(fn, args) {
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${fn} ${r.status} ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const link = (agent, fields) => rpc('wa_svc_link', { p_token: TOKEN, p_agent: agent, p_fields: fields }).catch(e => log('link', agent, e.message));
const jobDone = (id, status, result) => id && rpc('wa_svc_job', { p_token: TOKEN, p_id: id, p_status: status, p_result: result || null }).catch(e => log('job', id, e.message));

/* ---------- per-agent contact store (names, numbers, last chat) ---------- */
const S = new Map(); // agent -> session state
const dirOf = a => path.join(DATA, a.replace(/[^\w-]/g, '_'));
const pn = jid => (jid && /@s\.whatsapp\.net$/.test(jid)) ? jid.split('@')[0].split(':')[0] : null;
const skipJid = jid => !jid || /@(g\.us|broadcast|newsletter|call)$/.test(jid) || jid.startsWith('status@');
const sec = v => { if (v == null) return 0; const n = Number(typeof v === 'object' && v.toNumber ? v.toNumber() : v); return n > 1e12 ? Math.floor(n / 1000) : n || 0; };

function isPaired(dir) { try { return !!JSON.parse(fs.readFileSync(path.join(dir, 'auth', 'creds.json'), 'utf8')).account; } catch (_) { return false; } }
function state(agent) {
  let s = S.get(agent);
  if (!s) {
    const d = dirOf(agent); fs.mkdirSync(d, { recursive: true });
    let saved = {}; try { saved = JSON.parse(fs.readFileSync(path.join(d, 'contacts.json'), 'utf8')); } catch (_) {}
    let msgs = {}; try { msgs = JSON.parse(fs.readFileSync(path.join(d, 'msgs.json'), 'utf8')); } catch (_) {}
    s = { agent, dir: d, contacts: new Map(Object.entries(saved.contacts || {})), lid: new Map(Object.entries(saved.lid || {})), pendingLid: new Map(),
      msgs: new Map(Object.entries(msgs)), aiUpto: new Map(Object.entries(saved.ai || {})), msgT: null, lastPush: 0,
      sock: null, ready: false, me: null, pairPhone: null, pairJob: null, pairAt: 0, codeAsked: false, autoUntil: 0, dirty: false, saveT: null, retry: 0, stopping: false };
    S.set(agent, s);
  }
  return s;
}
function save(s) {
  clearTimeout(s.saveT);
  s.saveT = setTimeout(() => {
    try { fs.writeFileSync(path.join(s.dir, 'contacts.json'), JSON.stringify({ contacts: Object.fromEntries(s.contacts), lid: Object.fromEntries(s.lid), ai: Object.fromEntries(s.aiUpto) })); } catch (e) { log('save', s.agent, e.message); }
  }, 3000);
}
/* ---------- recent messages per private chat (kept on this Mac only, for the AI reading) ---------- */
const KEEP = 40;
function msgText(m) {
  const g = m.message || {}; const x = g.ephemeralMessage?.message || g.viewOnceMessage?.message || g.viewOnceMessageV2?.message || g.editedMessage?.message || g;
  const t = x.conversation || x.extendedTextMessage?.text || x.imageMessage?.caption || x.videoMessage?.caption || x.documentMessage?.caption || x.documentWithCaptionMessage?.message?.documentMessage?.caption || '';
  if (t) return String(t).slice(0, 700);
  if (x.audioMessage) return '[הודעה קולית]';
  if (x.imageMessage) return '[תמונה]';
  if (x.locationMessage) return '[מיקום]';
  return '';
}
function addMsg(s, phone, m) {
  const x = msgText(m); if (!x || !phone || phone === s.me) return;
  const t = sec(m.messageTimestamp); if (!t) return;
  const id = m.key?.id || String(t);
  const arr = s.msgs.get(phone) || [];
  if (arr.some(a => a.id === id)) return;
  arr.push({ id, t, me: m.key?.fromMe ? 1 : 0, x });
  arr.sort((a, b) => a.t - b.t); if (arr.length > KEEP) arr.splice(0, arr.length - KEEP);
  s.msgs.set(phone, arr);
  clearTimeout(s.msgT);
  s.msgT = setTimeout(() => { try { fs.writeFileSync(path.join(s.dir, 'msgs.json'), JSON.stringify(Object.fromEntries(s.msgs))); } catch (e) { log('msgs save', e.message); } }, 10000);
}
function put(s, phone, { name, push, last } = {}) {
  if (!phone || phone.length < 9 || phone === s.me) return;
  const c = s.contacts.get(phone) || {};
  if (name) c.name = name;
  if (push) c.push = push;
  if (last && last > (c.last || 0)) c.last = last;
  s.contacts.set(phone, c); s.dirty = true; save(s);
}
function mapLid(s, lid, phoneJid) {
  const p = pn(phoneJid); if (!lid || !p) return;
  s.lid.set(lid.split(':')[0].replace(/@.*/, '') + '@lid', p);
  const k = lid.split(':')[0].replace(/@.*/, '') + '@lid';
  const wait = s.pendingLid.get(k); if (wait) { s.pendingLid.delete(k); put(s, p, wait); }
}
async function phoneOf(s, jid, alt) {
  if (skipJid(jid)) return null;
  const direct = pn(jid) || pn(alt); if (direct) return direct;
  if (/@lid$/.test(jid || '')) {
    const k = jid.split(':')[0].replace(/@.*/, '') + '@lid';
    if (s.lid.has(k)) return s.lid.get(k);
    try { const p = pn(await s.sock?.signalRepository?.lidMapping?.getPNForLID(jid)); if (p) { s.lid.set(k, p); return p; } } catch (_) {}
  }
  return null;
}
async function addContact(s, c) {
  if (c.lid && c.phoneNumber) mapLid(s, c.lid, c.phoneNumber);
  if (/@lid$/.test(c.id || '') && c.phoneNumber) mapLid(s, c.id, c.phoneNumber);
  const info = { name: c.name, push: c.notify || c.verifiedName };
  const p = await phoneOf(s, c.id, c.phoneNumber);
  if (p) put(s, p, info);
  else if (/@lid$/.test(c.id || '')) s.pendingLid.set(c.id.split(':')[0].replace(/@.*/, '') + '@lid', info);
}
async function addChat(s, ch) {
  if (/@g\.us$/.test(ch.id || '') && 'archived' in ch) { s.archived ||= new Set(); ch.archived ? s.archived.add(ch.id) : s.archived.delete(ch.id); }
  if (skipJid(ch.id)) return;
  const p = await phoneOf(s, ch.id, ch.pnJid);
  const last = sec(ch.conversationTimestamp) || sec(ch.lastMessageRecvTimestamp);
  if (p) put(s, p, { last, name: ch.name || undefined });
  else if (ch.lidJid && ch.pnJid) mapLid(s, ch.lidJid, ch.pnJid);
}

/* ---------- WhatsApp connection ---------- */
let WAV = null;
async function waVersion() {
  if (WAV) return WAV;
  try {
    const r = await Promise.race([fetchLatestWaWebVersion({}), sleep(10e3).then(() => null)]);
    if (r?.version) { WAV = r.version; log('wa web version', r.version.join('.'), r.isLatest === false ? '(fallback)' : ''); }
    else log('wa web version: lookup failed, using built-in');
  } catch (e) { log('wa web version error', e.message); }
  return WAV;
}
let COMBO = null; // { version, browser, name } that WhatsApp accepted
function baileysLogger(tag) {
  let n = 0;
  return pino({ level: 'debug' }, { write: line => { if (n++ > 25) return; try { const o = JSON.parse(line); log('  ·', tag, (o.msg || '') + (o.err ? ' ' + (o.err.message || '') : '') + (o.attrs ? ' ' + JSON.stringify(o.attrs).slice(0, 160) : '')); } catch (_) { } } });
}
async function probeOne(c) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kwa-'));
  try {
    const { state: auth } = await useMultiFileAuthState(dir);
    const sock = makeWASocket({ auth, logger: baileysLogger(c.name), ...(c.version ? { version: c.version } : {}), browser: c.browser, markOnlineOnConnect: false, syncFullHistory: false });
    const r = await new Promise(res => {
      const t = setTimeout(() => res('timeout'), 20e3);
      sock.ev.on('connection.update', u => {
        if (u.qr) { clearTimeout(t); res('ok'); }
        if (u.connection === 'close') { clearTimeout(t); res('closed ' + (u.lastDisconnect?.error?.output?.statusCode || '') + ' ' + (u.lastDisconnect?.error?.message || '')); }
      });
    });
    try { sock.end(undefined); } catch (_) { }
    return r;
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { } }
}
async function probe() {
  if (COMBO) return COMBO;
  const fetched = await waVersion();
  const tries = [
    { name: 'chrome+latest', version: fetched, browser: Browsers.macOS('Chrome') },
    { name: 'chrome+builtin', version: null, browser: Browsers.macOS('Chrome') },
    { name: 'desktop+latest', version: fetched, browser: Browsers.macOS('Desktop') },
    { name: 'ubuntu+latest', version: fetched, browser: Browsers.ubuntu('Chrome') },
    { name: 'windows+builtin', version: null, browser: Browsers.windows('Chrome') }
  ];
  for (const c of tries) {
    const r = await probeOne(c).catch(e => 'error ' + e.message);
    log('probe', c.name, '→', r);
    if (r === 'ok') { COMBO = c; return c; }
  }
  return null;
}

async function start(agent) {
  const s = state(agent);
  if (s.sock) return s;
  s.stopping = false;
  const { state: auth, saveCreds } = await useMultiFileAuthState(path.join(s.dir, 'auth'));
  const combo = await probe();
  if (!combo) log('no working connection settings found – trying defaults');
  const version = combo ? combo.version : await waVersion();
  const sock = makeWASocket({
    auth, logger: s.debug ? baileysLogger(agent) : silent, ...(version ? { version } : {}),
    browser: combo ? combo.browser : Browsers.macOS('Chrome'),
    markOnlineOnConnect: false,           // the agent's phone keeps getting notifications
    syncFullHistory: true, shouldSyncHistoryMessage: () => true,
    generateHighQualityLinkPreview: false, emitOwnEvents: false
  });
  s.sock = sock; s.ready = false;
  const paired = () => !!auth.creds.account; // set by WhatsApp on pair-success
  sock.ev.on('creds.update', saveCreds);

  log('connecting', agent, paired() ? '(linked)' : '(new link)');
  sock.ev.on('connection.update', async u => {
    if (u.connection === 'connecting') log('ws connecting', agent);
    if (u.qr && !s.qrSeen) { s.qrSeen = true; log('qr ref received', agent); }
    if (u.qr && s.pairPhone && !paired() && !s.codeAsked) {
      s.codeAsked = true;
      try {
        log('requesting pairing code', agent);
        const code = await sock.requestPairingCode(s.pairPhone);
        const nice = code.length === 8 ? code.slice(0, 4) + '-' + code.slice(4) : code;
        log('pairing code ready', agent);
        await link(agent, { status: 'pairing', pairing_code: nice, error: null });
      } catch (e) {
        log('pairing code failed', agent, e.message);
        await link(agent, { status: 'error', pairing_code: null, error: 'וואטסאפ לא נתן קוד חיבור. בדקו שהמספר נכון ונסו שוב בעוד כמה דקות.' });
        await jobDone(s.pairJob, 'error', { msg: e.message }); s.pairJob = null; s.pairPhone = null;
        stop(s, true);
      }
    }
    if (u.connection === 'open') {
      s.ready = true; s.retry = 0; s.me = pn(sock.user?.id) || s.me; s.openAt = Date.now();
      clearTimeout(s.grT); s.grT = setTimeout(() => s.ready && groupsReport(s), 45e3);
      log('linked/open', agent);
      if (s.pairJob || s.pairPhone) { s.autoUntil = Date.now() + AUTO_PUSH_FOR; await jobDone(s.pairJob, 'done', { linked: true }); }
      s.pairJob = null; s.pairPhone = null;
      await link(agent, { status: 'linked', pairing_code: null, error: null });
    }
    if (u.connection === 'close') {
      const code = u.lastDisconnect?.error?.output?.statusCode;
      s.sock = null; s.ready = false; s.qrSeen = false;
      log('closed', agent, code, u.lastDisconnect?.error?.message || '');
      if (s.stopping) return;
      if (code === DisconnectReason.loggedOut || code === DisconnectReason.forbidden) return wipe(s, 'unlinked');
      if (!paired()) {
        if (!s.pairPhone) return wipe(s, null); // an unfinished link nobody is waiting for
        if (Date.now() - s.pairAt > PAIR_TIMEOUT) {
          await jobDone(s.pairJob, 'error', { msg: 'expired' });
          await link(agent, { status: 'error', pairing_code: null, error: 'הקוד לא הוזן בזמן ופג תוקפו. לחצו שוב על "חיבור".' });
          s.pairJob = null; s.pairPhone = null;
          return wipe(s, null);
        }
        // the code expired before it was typed (or the connection failed): start clean and show a fresh code
        try { fs.rmSync(path.join(s.dir, 'auth'), { recursive: true, force: true }); } catch (_) {}
        s.fails = s.codeAsked ? 0 : (s.fails || 0) + 1; s.debug = true; COMBO = null;
        if (s.fails >= 4) {
          await jobDone(s.pairJob, 'error', { msg: 'connect failed ' + code });
          await link(agent, { status: 'error', pairing_code: null, error: `המחשב במשרד לא מצליח להתחבר לוואטסאפ (קוד ${code || '?'}). רן מטפל בזה.` });
          s.pairJob = null; s.pairPhone = null; s.fails = 0;
          return wipe(s, null);
        }
        s.codeAsked = false;
        setTimeout(() => start(agent).catch(e => log('restart', agent, e.message)), 1500);
        return;
      }
      s.retry++;
      setTimeout(() => start(agent).catch(e => log('restart', agent, e.message)), Math.min(60e3, 2000 * s.retry));
    }
  });

  sock.ev.on('lid-mapping.update', m => mapLid(s, m?.lid, m?.pn));
  sock.ev.on('messaging-history.set', async ({ chats, contacts, messages, lidPnMappings }) => {
    for (const m of lidPnMappings || []) mapLid(s, m.lid, m.pn);
    for (const c of contacts || []) await addContact(s, c);
    for (const ch of chats || []) await addChat(s, ch);
    let n = 0;
    for (const m of messages || []) {
      const jid = m.key?.remoteJid; if (/@g\.us$/.test(jid || '')) { await onGroupMessage(s, m); continue; } if (skipJid(jid)) continue;
      const p = await phoneOf(s, jid, m.key?.remoteJidAlt || m.key?.senderPn);
      if (p) { addMsg(s, p, m); n++; }
    }
    if (n) log('history', agent, n, 'messages');
  });
  sock.ev.on('contacts.upsert', async cs => { for (const c of cs) await addContact(s, c); });
  sock.ev.on('contacts.update', async cs => { for (const c of cs) if (c.id) await addContact(s, c); });
  sock.ev.on('chats.upsert', async cs => { for (const c of cs) await addChat(s, c); });
  sock.ev.on('chats.update', async cs => { for (const c of cs) if (c.id && (c.conversationTimestamp || c.pnJid || 'archived' in c)) await addChat(s, c); });
  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages || []) {
      const jid = m.key?.remoteJid; if (/@g\.us$/.test(jid || '')) { await onGroupMessage(s, m); continue; } if (skipJid(jid)) continue;
      const p = await phoneOf(s, jid, m.key?.remoteJidAlt || m.key?.senderPn);
      if (p) { put(s, p, { last: sec(m.messageTimestamp), push: m.key?.fromMe ? undefined : m.pushName }); addMsg(s, p, m); }
    }
  });
  return s;
}
function stop(s, forget) {
  s.stopping = true; s.ready = false;
  try { s.sock?.end?.(undefined); } catch (_) {}
  s.sock = null;
  if (forget) { try { fs.rmSync(path.join(s.dir, 'auth'), { recursive: true, force: true }); } catch (_) {} }
}
async function wipe(s, status) {
  stop(s, true);
  s.contacts.clear(); s.lid.clear(); s.pendingLid.clear(); s.msgs?.clear(); s.aiUpto?.clear(); clearTimeout(s.msgT);
  try { fs.rmSync(s.dir, { recursive: true, force: true }); } catch (_) {}
  S.delete(s.agent);
  if (status === 'unlinked') await rpc('wa_svc_clear', { p_token: TOKEN, p_agent: s.agent }).catch(e => log('clear', e.message));
  log('wiped', s.agent);
}

/* ---------- pushing contacts to the CRM ---------- */
async function push(s) {
  const rows = [...s.contacts].map(([phone, c]) => ({ phone, name: c.name || '', push: c.push || '', last: c.last ? new Date(c.last * 1000).toISOString() : null }));
  if (!rows.length) { await rpc('wa_svc_contacts', { p_token: TOKEN, p_agent: s.agent, p_rows: [], p_final: true }); return 0; }
  for (let i = 0; i < rows.length; i += 400)
    await rpc('wa_svc_contacts', { p_token: TOKEN, p_agent: s.agent, p_rows: rows.slice(i, i + 400), p_final: i + 400 >= rows.length });
  s.dirty = false; s.lastPush = Date.now();
  return rows.length;
}
async function waitReady(s, ms) { const t = Date.now(); while (!s.ready && Date.now() - t < ms) await sleep(500); return s.ready; }

async function runJob(j) {
  const agent = j.agent;
  try {
    if (j.kind === 'pair') {
      const old = S.get(agent); if (old) { stop(old, true); S.delete(agent); }
      try { fs.rmSync(path.join(dirOf(agent), 'auth'), { recursive: true, force: true }); } catch (_) {}
      const s = state(agent);
      Object.assign(s, { pairPhone: String(j.phone || '').replace(/\D/g, ''), pairJob: j.id, pairAt: Date.now(), codeAsked: false, fails: 0 });
      log('pair requested', agent);
      await start(agent);
      return; // finished from connection.update
    }
    if (j.kind === 'sync') {
      const s = state(agent);
      if (!isPaired(s.dir)) { await link(agent, { status: 'unlinked' }); return jobDone(j.id, 'error', { msg: 'not linked' }); }
      if (!s.sock) await start(agent);
      if (!await waitReady(s, 90e3)) return jobDone(j.id, 'error', { msg: 'הוואטסאפ של הסוכן לא מגיב כרגע. נסו שוב בעוד כמה דקות.' });
      await sleep(4000); // let fresh updates land
      if (s.autoUntil > Date.now()) { // just linked: wait until WhatsApp finishes sending the chat list (max ~2 min)
        let last = -1, still = 0; const t = Date.now();
        while (Date.now() - t < 120e3 && still < 3) { await sleep(5000); const n = s.contacts.size; still = n > 0 && n === last ? still + 1 : 0; last = n; }
      }
      const n = await push(s);
      return jobDone(j.id, 'done', { contacts: n });
    }
    if (j.kind === 'unlink') {
      const s = S.get(agent) || state(agent);
      try { if (s.sock && s.ready) await s.sock.logout(); } catch (_) {}
      await wipe(s, 'unlinked');
      return jobDone(j.id, 'done', {});
    }
  } catch (e) {
    log('job failed', j.id, e.message);
    await jobDone(j.id, 'error', { msg: e.message });
  }
}

/* ---------- listing posts in followed WhatsApp groups ---------- */
const JER = ["קטמון הישנה","המושבה הגרמנית","המושבה היוונית","הגבעה הצרפתית","הרובע היהודי","העיר העתיקה","קרית שמואל","קרית יובל","קרית משה","קרית מנחם","קרית היובל","רמת אשכול","רמת מוצא","רמת שרת","רמת דניה","רמת בית הכרם","רמת שלמה","בית הכרם","בית וגן","בית צפפא","גבעת שאול","גבעת מרדכי","גבעת המבתר","ארמון הנציב","מקור חיים","מקור ברוך","מרכז העיר","ימין משה","שערי חסד","מאה שערים","זכרון משה","עין כרם","נווה יעקב","פסגת זאב","ארזי הבירה","הר חומה","הר נוף","אבו תור","יפה נוף","תלפיות","ארנונה","רחביה","טלביה","בקעה","קטמונים","קטמון","גונן","נחלאות","מוסררה","ממילא","רסקו","רמות","גילה","פת","מלחה","גאולה","רוממה","סנהדריה","מנחת","מעלות דפנה","רמת גולדה"].sort((a, b) => b.length - a.length);
function hoodOf(t) {
  const x = ' ' + String(t || '').replace(/[,.()\-–|/]/g, ' ') + ' ';
  for (const h of JER) for (const f of [h, h.replace(/^ה/, '')].filter(f => f.length > 1)) if (new RegExp(`[\\sבל]${f}\\s`).test(x)) return h;
  return null;
}
function priceFrom(t) {
  let m = t.match(/(\d{1,2}(?:[.,]\d{1,3})?)\s*(?:מיליון|מליון|million|מ['׳]\s)/i);
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1e6);
  m = t.match(/(\d{1,3}(?:[,.\s]\d{3}){1,2})\s*(?:₪|ש["״]?ח|שקל|nis)/i) || t.match(/(?:₪|מחיר|price)[^\d]{0,12}(\d{1,3}(?:[,.\s]\d{3}){1,2}|\d{4,9})/i) || t.match(/(\d{1,3}(?:[,.]\d{3}){2,})/);
  if (m) { const p = +m[1].replace(/[,.\s]/g, ''); return p >= 1500 ? p : null; }
  return null;
}
const roomsFrom = t => { const m = t.match(/(\d(?:[.,]5)?)\s*(?:חדרים|חד['׳]|-?rooms?\b)/i); return m ? +m[1].replace(',', '.') : null; };
const sqmFrom = t => { const m = t.match(/(\d{2,3})\s*(?:מ["״]ר|מטר|מ"ר|sqm|m2|m²)/i); return m ? +m[1] : null; };
const TYPEX = [[/פנטהאוז|penthouse/i, 'פנטהאוז'], [/דופלקס|duplex/i, 'דופלקס'], [/דירת גן|garden/i, 'דירת גן'], [/קוטג|בית פרטי|וילה|villa|cottage/i, 'בית פרטי'], [/מגרש/i, 'מגרש'], [/משרד|חנות|מסחרי|commercial/i, 'מסחרי']];
const typeFrom = t => { for (const [r, n] of TYPEX) if (r.test(t)) return n; return 'דירה'; };
const LISTING_RE = /דיר|בית|נכס|פנטהאוז|דופלקס|מגרש|יחיד|קוטג|חדרים|חד['׳]|למכירה|להשכרה|למכור|להשכיר|for sale|for rent|apartment/i;
const looksListing = t => (t.length >= 40 || (t.length >= 20 && priceFrom(t) && roomsFrom(t))) && LISTING_RE.test(t) && !!(priceFrom(t) || roomsFrom(t) || sqmFrom(t));
let GROLES = {};            // group jid -> 'office' | 'market'
const GQ = [], GSEEN = new Set(), GPEND = [];
function groupMsg(s, m, phone) {
  const jid = m.key?.remoteJid, id = m.key?.id; if (!jid || !id || GSEEN.has(id)) return;
  const g = m.message || {}; const x = g.ephemeralMessage?.message || g;
  const text = (x.conversation || x.extendedTextMessage?.text || x.imageMessage?.caption || x.videoMessage?.caption || '').trim();
  if (!looksListing(text)) return;
  const row = { group: jid, id, phone: phone || '', name: m.pushName || '', t: new Date(sec(m.messageTimestamp) * 1000).toISOString(), text: text.slice(0, 3000),
    title: text.split('\n').map(l => l.replace(/[*_~]/g, '').trim()).find(l => l.length > 8)?.slice(0, 90) || '',
    price: priceFrom(text), rooms: roomsFrom(text), sqm: sqmFrom(text), hood: hoodOf(text), type: typeFrom(text),
    deal: /להשכרה|להשכיר|שכירות|for rent|לחודש/i.test(text) ? 'השכרה' : 'מכירה',
    exclusive: /בלעדי|בבלעדיות|exclusive|exclusivit/i.test(text),
    address: (text.match(/(?:רחוב|ברחוב|רח['׳])\s+([א-ת"'׳״ ]{2,20}?)\s+(\d{1,3})\b/) || []).slice(1).join(' ') || null };
  if (GROLES[jid]) { GSEEN.add(id); GQ.push(row); }
  else if (GPEND.length < 5000) GPEND.push(row); // roles not known yet (first link): kept for a while
}
async function onGroupMessage(s, m) {
  const jid = m.key?.remoteJid; if (!/@g\.us$/.test(jid || '')) return;
  const ph = await phoneOf(s, m.key?.participant, m.key?.participantAlt || m.key?.participantPn).catch(() => null);
  groupMsg(s, m, ph);
}
async function groupsReport(s) {
  try {
    const all = await s.sock.groupFetchAllParticipating();
    const rows = Object.values(all || {}).map(g => ({ jid: g.id, name: g.subject || '', size: g.size || g.participants?.length || 0, archived: !!s.archived?.has(g.id) }));
    if (!rows.length) return;
    GROLES = await rpc('wa_svc_groups', { p_token: TOKEN, p_agent: s.agent, p_rows: rows }) || GROLES;
    log('groups', s.agent, rows.length, 'seen ·', Object.keys(GROLES).length, 'followed');
    flushPending();
  } catch (e) { log('groups', e.message); }
}
function flushPending() {
  for (let i = GPEND.length - 1; i >= 0; i--) { const r = GPEND[i]; if (GROLES[r.group]) { if (!GSEEN.has(r.id)) { GSEEN.add(r.id); GQ.push(r); } GPEND.splice(i, 1); } }
}
async function groupFlush() {
  if (!GQ.length) return;
  const batch = GQ.splice(0, 50);
  try { const n = await rpc('wa_svc_group_posts', { p_token: TOKEN, p_rows: batch }); log('group listings', n); }
  catch (e) { log('group posts', e.message); GQ.unshift(...batch); }
}

/* ---------- AI reading of real-estate chats ---------- */
const API = 'https://crm.kings-jerusalem.com/api/wa-extract';
const RE_RE = /דיר|חדר|חד׳|חד'|מ"ר|מ״ר|מטר|מיליון|מליון|₪|ש"ח|שקל|תקציב|משכנת|נכס|פנטהאוז|קוטג|גינה|מרפסת|השכר|שכיר|למכיר|מכירה|לקנות|קנייה|מוכר|קונה|משכיר|שוכר|מתווך|תיווך|שכונ|רחביה|טלביה|קטמון|בקעה|ארנונה|תלפיות|נחלאות|גילה|רמות|הכרם|מושבה|רפאים|קריית|שערי חסד|apartment|rent|buy|sell|flat|rooms|sqm|million/i;
let aiPauseUntil = 0;
const dmyS = t => { const d = new Date(t * 1000); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getFullYear()).slice(2)}`; };
function relevant(s, phone, arr) {
  if (arr.length < 2) return false;
  const c = s.contacts.get(phone) || {};
  if (RE_RE.test(`${c.name || ''} ${c.push || ''}`)) return true;
  return arr.filter(a => RE_RE.test(a.x)).length >= 2;
}
async function analyse(s) {
  const done = new Set(await rpc('wa_svc_done_phones', { p_token: TOKEN, p_agent: s.agent }).catch(() => []) || []);
  const todo = [...s.msgs].filter(([p, arr]) => arr.length && arr[arr.length - 1].t > (+s.aiUpto.get(p) || 0) && !done.has(p) && !done.has(p.slice(-9)) && relevant(s, p, arr))
    .sort((a, b) => b[1][b[1].length - 1].t - a[1][a[1].length - 1].t);
  if (!todo.length) return 0;
  if (s.dirty || !s.lastPush) await push(s); // the contact rows must exist before the AI result is saved on them
  let n = 0;
  for (const [phone, arr] of todo.slice(0, 6)) {
    const c = s.contacts.get(phone) || {};
    const chat = `איש הקשר: ${c.name || c.push || phone}\n` + arr.map(a => `[${dmyS(a.t)}] ${a.me ? 'אני' : 'הוא'}: ${a.x}`).join('\n');
    const upto = new Date(arr[arr.length - 1].t * 1000).toISOString();
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-wa-token': TOKEN }, body: JSON.stringify({ agent: s.agent, phone, chat, upto }) });
      if (r.status === 429) { const d = new Date(); aiPauseUntil = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 5); log('ai: daily budget used – continuing tomorrow'); break; }
      if (!r.ok) { log('ai error', r.status, (await r.text()).slice(0, 120)); if (r.status >= 500) s.aiUpto.set(phone, arr[arr.length - 1].t); break; }
      s.aiUpto.set(phone, arr[arr.length - 1].t); save(s); n++;
    } catch (e) { log('ai fetch', e.message); break; }
  }
  if (n) log('ai', s.agent, n, 'chats read ·', todo.length - n, 'waiting');
  return n;
}
let aiBusy = false;
async function aiTick() {
  if (aiBusy || Date.now() < aiPauseUntil) return; aiBusy = true;
  try { for (const s of S.values()) if (s.ready && Date.now() - (s.openAt || 0) > 90e3) await analyse(s); }
  catch (e) { log('ai tick', e.message); } finally { aiBusy = false; }
}

/* ---------- self-update: download the new bundle, check it, swap it in and exit (launchd starts it again) ---------- */
let updTried = '';
async function selfUpdate(want) {
  if (updTried === want) return; updTried = want;
  try {
    const get = async f => { const r = await fetch(`${BASE}/${f}?v=${want}`); if (!r.ok) throw new Error(f + ' ' + r.status); return Buffer.from(await r.arrayBuffer()); };
    const js = await get('kings-wa.mjs');
    if (!js.includes(`KINGS_WA_VERSION=${want}`)) throw new Error('downloaded file is not version ' + want);
    for (const w of ['simd.wasm', 'nosimd.wasm']) { const b = await get('wasm/' + w); fs.writeFileSync(path.join(DIR, 'wasm', w + '.new'), b); }
    fs.writeFileSync(path.join(DIR, 'kings-wa.mjs.new'), js);
    for (const w of ['simd.wasm', 'nosimd.wasm']) fs.renameSync(path.join(DIR, 'wasm', w + '.new'), path.join(DIR, 'wasm', w));
    fs.renameSync(path.join(DIR, 'kings-wa.mjs.new'), path.join(DIR, 'kings-wa.mjs'));
    log('updated to', want, '– restarting');
    await rpc('wa_svc_poll', { p_token: TOKEN, p_version: VERSION, p_log: LOG.join('\n') }).catch(() => { });
    for (const s of S.values()) { s.stopping = true; try { s.sock?.end?.(undefined); } catch (_) { } }
    setTimeout(() => process.exit(0), 1500);
  } catch (e) { log('update failed', e.message); }
}

/* ---------- main loop ---------- */
async function main() {
  log(`Kings WhatsApp bridge ${VERSION} · node ${process.version} · ${process.platform}/${process.arch}`);
  // reconnect every agent that was already linked
  for (const d of fs.readdirSync(DATA)) if (isPaired(path.join(DATA, d))) start(d).catch(e => log('start', d, e.message));
  probe().then(c => log('probe result', c ? c.name : 'NONE')).catch(e => log('probe failed', e.message));
  let lastAuto = 0;
  setInterval(aiTick, 60e3);
  setInterval(groupFlush, 20e3);
  setInterval(() => rpc('wa_svc_group_roles', { p_token: TOKEN }).then(r => { if (r) { GROLES = r; flushPending(); } }).catch(() => { }), 120e3);
  setInterval(() => { for (const s of S.values()) if (s.ready) groupsReport(s); }, 6 * 3600e3);
  rpc('wa_svc_group_roles', { p_token: TOKEN }).then(r => { if (r) GROLES = r; }).catch(() => { });
  for (;;) {
    try {
      const r = await rpc('wa_svc_poll', { p_token: TOKEN, p_version: VERSION, p_log: logDirty ? LOG.join('\n') : null });
      logDirty = false;
      if (r?.want && r.want !== VERSION) await selfUpdate(r.want);
      if (!main.ok) { main.ok = true; log('connected to CRM ✓'); }
      for (const j of r?.jobs || []) { log('job', j.id, j.kind, j.agent); runJob(j); }
      if (Date.now() - lastAuto > 60e3) {
        lastAuto = Date.now();
        for (const s of S.values()) if (s.ready && s.dirty && s.autoUntil > Date.now()) push(s).then(n => log('auto push', s.agent, n)).catch(e => log('auto push', e.message));
      }
    } catch (e) { log('poll', e.message); await sleep(10e3); }
    await sleep(4000);
  }
}
process.on('uncaughtException', e => log('uncaught', e?.message));
process.on('unhandledRejection', e => log('unhandled', e?.message || e));
main();
