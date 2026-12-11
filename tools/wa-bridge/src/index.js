/* Kings CRM – WhatsApp bridge (runs on the office Mac).
   Each agent links their WhatsApp once with a pairing code (Linked devices → Link with phone number).
   The bridge keeps only contact names, phone numbers and the date of the last chat – never message content –
   and sends them to Supabase when the agent (or management, if the agent allowed it) presses "sync".
   Jobs come from the wa_jobs table through token-guarded RPCs; nothing listens on the network. */
import makeWASocket, { useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestWaWebVersion } from 'baileys';
import pino from 'pino';
import fs from 'node:fs';
import path from 'node:path';

const VERSION = '1.0.0';
const DIR = process.env.KINGS_WA_DIR || process.cwd();
const DATA = path.join(DIR, 'data');
const SB = 'https://fqnvnaprmoujmxlizhva.supabase.co';
const KEY = 'sb_publishable_j7O4b-RIekwYLY_FWaIx9g_BN3jLSCY';
const TOKEN = (process.env.KINGS_WA_TOKEN || fs.readFileSync(path.join(DIR, 'token.txt'), 'utf8')).trim();
const PAIR_TIMEOUT = 6 * 60e3;      // a pairing code nobody entered expires
const AUTO_PUSH_FOR = 30 * 60e3;    // right after linking, push the first history sync without waiting for a button
const silent = pino({ level: 'silent' });
const log = (...a) => console.log(new Date().toISOString(), ...a);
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
    s = { agent, dir: d, contacts: new Map(Object.entries(saved.contacts || {})), lid: new Map(Object.entries(saved.lid || {})), pendingLid: new Map(),
      sock: null, ready: false, me: null, pairPhone: null, pairJob: null, pairAt: 0, codeAsked: false, autoUntil: 0, dirty: false, saveT: null, retry: 0, stopping: false };
    S.set(agent, s);
  }
  return s;
}
function save(s) {
  clearTimeout(s.saveT);
  s.saveT = setTimeout(() => {
    try { fs.writeFileSync(path.join(s.dir, 'contacts.json'), JSON.stringify({ contacts: Object.fromEntries(s.contacts), lid: Object.fromEntries(s.lid) })); } catch (e) { log('save', s.agent, e.message); }
  }, 3000);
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
  try { const r = await fetchLatestWaWebVersion({}); if (r?.version) WAV = r.version; } catch (_) {}
  return WAV;
}
async function start(agent) {
  const s = state(agent);
  if (s.sock) return s;
  s.stopping = false;
  const { state: auth, saveCreds } = await useMultiFileAuthState(path.join(s.dir, 'auth'));
  const version = await waVersion();
  const sock = makeWASocket({
    auth, logger: silent, ...(version ? { version } : {}),
    browser: Browsers.macOS('Desktop'),   // desktop-type link → WhatsApp sends the longer chat list
    markOnlineOnConnect: false,           // the agent's phone keeps getting notifications
    syncFullHistory: true, shouldSyncHistoryMessage: () => true,
    generateHighQualityLinkPreview: false, emitOwnEvents: false
  });
  s.sock = sock; s.ready = false;
  const paired = () => !!auth.creds.account; // set by WhatsApp on pair-success
  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async u => {
    if (u.qr && s.pairPhone && !paired() && !s.codeAsked) {
      s.codeAsked = true;
      try {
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
      s.ready = true; s.retry = 0; s.me = pn(sock.user?.id) || s.me;
      log('linked/open', agent);
      if (s.pairJob || s.pairPhone) { s.autoUntil = Date.now() + AUTO_PUSH_FOR; await jobDone(s.pairJob, 'done', { linked: true }); }
      s.pairJob = null; s.pairPhone = null;
      await link(agent, { status: 'linked', pairing_code: null, error: null });
    }
    if (u.connection === 'close') {
      const code = u.lastDisconnect?.error?.output?.statusCode;
      s.sock = null; s.ready = false;
      log('closed', agent, code);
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
        // the code expired before it was typed: start clean and show a fresh code
        try { fs.rmSync(path.join(s.dir, 'auth'), { recursive: true, force: true }); } catch (_) {}
        s.codeAsked = false;
        setTimeout(() => start(agent).catch(e => log('restart', agent, e.message)), 1500);
        return;
      }
      s.retry++;
      setTimeout(() => start(agent).catch(e => log('restart', agent, e.message)), Math.min(60e3, 2000 * s.retry));
    }
  });

  sock.ev.on('lid-mapping.update', m => mapLid(s, m?.lid, m?.pn));
  sock.ev.on('messaging-history.set', async ({ chats, contacts, lidPnMappings }) => {
    for (const m of lidPnMappings || []) mapLid(s, m.lid, m.pn);
    for (const c of contacts || []) await addContact(s, c);
    for (const ch of chats || []) await addChat(s, ch);
    // messages are ignored on purpose: no message content is read or kept
  });
  sock.ev.on('contacts.upsert', async cs => { for (const c of cs) await addContact(s, c); });
  sock.ev.on('contacts.update', async cs => { for (const c of cs) if (c.id) await addContact(s, c); });
  sock.ev.on('chats.upsert', async cs => { for (const c of cs) await addChat(s, c); });
  sock.ev.on('chats.update', async cs => { for (const c of cs) if (c.id && (c.conversationTimestamp || c.pnJid)) await addChat(s, c); });
  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages || []) {
      const jid = m.key?.remoteJid; if (skipJid(jid)) continue;
      const p = await phoneOf(s, jid, m.key?.remoteJidAlt || m.key?.senderPn);
      if (p) put(s, p, { last: sec(m.messageTimestamp), push: m.key?.fromMe ? undefined : m.pushName });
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
  s.contacts.clear(); s.lid.clear(); s.pendingLid.clear();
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
  s.dirty = false;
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
      Object.assign(s, { pairPhone: String(j.phone || '').replace(/\D/g, ''), pairJob: j.id, pairAt: Date.now(), codeAsked: false });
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

/* ---------- main loop ---------- */
async function main() {
  log(`Kings WhatsApp bridge ${VERSION} · ${DIR}`);
  // reconnect every agent that was already linked
  for (const d of fs.readdirSync(DATA)) if (isPaired(path.join(DATA, d))) start(d).catch(e => log('start', d, e.message));
  let lastAuto = 0;
  for (;;) {
    try {
      const r = await rpc('wa_svc_poll', { p_token: TOKEN, p_version: VERSION });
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
