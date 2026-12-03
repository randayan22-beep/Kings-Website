// Print requests (window signs, business cards).
//   GET  /api/print?config=1        → { mail: true|false, to }   is automatic sending set up
//   GET  /api/print?id=<uuid>       → the print-ready PDF of one request (its agent or an admin)
//   POST /api/print { action: 'approve', ids: [...] }   admin only: build the PDFs and email one order to the printer
// Email goes from the office Gmail over SMTP with an App Password: Pages secrets GMAIL_USER and GMAIL_APP_PASSWORD.
// Optional: PRINT_TO (default the printer, שלטי המעצב), PRINT_CC, PRINT_FINAL (comma-separated agent keys whose approval
// sends the order; default 'ran'. Other admins give a first approval in the CRM that the final approver sees).
// Without the secrets the request is marked approved and the CRM opens a ready email + the PDFs for sending by hand.
import * as PDFLib from '../_lib/pdf-lib.esm.min.js';
import { buildPdf, OFFICE, fmtPhone, TEMPLATES } from '../../crm/print-layout.js';
import { mime, smtpSend } from '../_lib/smtp.js';

const SB = 'https://fqnvnaprmoujmxlizhva.supabase.co';
const KEY = 'sb_publishable_j7O4b-RIekwYLY_FWaIx9g_BN3jLSCY';
const PRINTER = 'info@026720265.co.il'; // שלטי המעצב, יד חרוצים 4 ירושלים, 02-6720265

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

function api(tok) {
  const h = { apikey: KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
  return async (path, init = {}) => {
    const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...h, ...(init.headers || {}) } });
    if (!r.ok) throw new Error(`db ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.status === 204 ? null : r.json();
  };
}
async function whoami(req) {
  const tok = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!tok) return null;
  const u = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: KEY, Authorization: 'Bearer ' + tok } });
  if (!u.ok) return null;
  const { id } = await u.json(); const db = api(tok);
  const [p] = await db(`crm_profiles?auth_user_id=eq.${id}&active=eq.true&select=key,full_name,phone,role`);
  return p ? { ...p, admin: p.role === 'admin', db } : null;
}

async function assets(env, req) {
  const get = async p => { const r = await env.ASSETS.fetch(new URL('/crm/print/' + p, req.url)); if (!r.ok) throw new Error('missing ' + p); return r; };
  const G = await (await get('glyphs.json')).json(); const tpl = {};
  for (const n of TEMPLATES) tpl[n] = new Uint8Array(await (await get(n + '.pdf')).arrayBuffer());
  return { G, tpl };
}
const finals = env => String(env.PRINT_FINAL || 'ran').split(',').map(s => s.trim()).filter(Boolean);
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent';
const fileName = r => ({
  sign: () => `sign-${r.variant}-${r.size}-${slug(r.details?.name_en)}.pdf`,
  card: () => `business-cards-${r.variant === 'modern' ? 'new-' : ''}${slug(r.details?.name_en)}.pdf`,
  flyer: () => `flyer-a5-${slug(r.details?.name_en)}-${String(r.id || '').slice(0, 6)}.pdf`,
  rollup: () => `rollup-open-house-${slug(r.details?.name_en)}.pdf`,
}[r.kind] || (() => 'print.pdf'))();
/* property photos for flyers, cropped to the slot at 300 dpi by wsrv.nl (any https source, output JPEG) */
async function getImg(u, b) {
  if (!/^https:\/\//.test(u)) return null;
  const W = Math.round(b.w / 25.4 * 300), H = Math.round(b.h / 25.4 * 300);
  const r = await fetch(`https://wsrv.nl/?url=${encodeURIComponent(u)}&w=${W}&h=${H}&fit=cover&a=attention&output=jpg&q=88`);
  if (!r.ok || !/jpe?g/.test(r.headers.get('content-type') || '')) return null;
  return new Uint8Array(await r.arrayBuffer());
}

function orderText(rows, names, me) {
  const line = r => {
    const who = r.details?.name_he || names[r.agent_key] || r.details?.name_en || '';
    if (r.kind === 'sign') {
      const [w, h] = r.size.split('x');
      return `${r.qty} שמשוניות בגודל ${w} על ${h}${r.details?.rings === false ? '' : ' עם טבעות'} – ${r.variant === 'rent' ? 'FOR RENT (להשכרה)' : 'FOR SALE (למכירה)'} – ${who}`;
    }
    if (r.kind === 'flyer') return `${r.qty} פליירים A5 צבעוניים, צד אחד – ${r.details?.title || ''} – ${who}`;
    if (r.kind === 'rollup') return `${r.qty === 1 ? 'רול-אפ אחד' : r.qty + ' רול-אפים'} 85×200 ס״מ כולל מתקן – "בית פתוח" – ${who}`;
    return `${r.qty} כרטיסי ביקור 9×5 ס״מ, דו-צדדיים – ${who}`;
  };
  const single = rows.length === 1;
  const body = [
    'שלום,', '',
    single ? `אשמח להזמין ${line(rows[0])}, כמו בהזמנות הקודמות שלי.` : 'אשמח להזמין, כמו בהזמנות הקודמות שלי:',
    ...(single ? [] : rows.map(r => '• ' + line(r))), '',
    `קובץ PDF להדפסה מצורף${single ? '' : ' לכל פריט'} (${rows.map(fileName).join(', ')}).`,
    '', 'תודה,', `${String(me.full_name || '').split(' ')[0]} – ${OFFICE.name}`, fmtPhone(me.phone).replace(/-/g, ''),
  ].join('\n');
  const kinds = new Set(rows.map(r => r.kind));
  const L = { sign: 'שמשוניות', card: 'כרטיסי ביקור', flyer: 'פליירים', rollup: 'רול-אפ' }; const ks = [...kinds].map(k => L[k]);
  const subject = `הזמנת ${ks.length > 1 ? ks.slice(0, -1).join(', ') + ' ו' + ks[ks.length - 1] : ks[0]} – ${OFFICE.name}`;
  return { subject, body };
}

export async function onRequestGet({ request, env }) {
  const me = await whoami(request); if (!me) return json({ error: 'unauthorized' }, 401);
  const u = new URL(request.url);
  if (u.searchParams.get('config')) return json({ mail: !!(env.GMAIL_USER && env.GMAIL_APP_PASSWORD), to: env.PRINT_TO || PRINTER, final: finals(env) });
  const id = u.searchParams.get('id'); if (!/^[0-9a-f-]{36}$/.test(id || '')) return json({ error: 'bad_id' }, 400);
  const [r] = await me.db(`crm_print_requests?id=eq.${id}&select=*`); if (!r) return json({ error: 'not_found' }, 404);
  const { G, tpl } = await assets(env, request);
  const pdf = await buildPdf(PDFLib, tpl, G, r, getImg);
  return new Response(pdf, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${fileName(r)}"`, 'Cache-Control': 'no-store' } });
}

export async function onRequestPost({ request, env }) {
  const me = await whoami(request); if (!me) return json({ error: 'unauthorized' }, 401);
  if (!me.admin) return json({ error: 'admins_only' }, 403);
  if (!finals(env).includes(me.key)) return json({ error: 'final_only' }, 403);
  let b; try { b = await request.json(); } catch (_) { return json({ error: 'bad_json' }, 400); }
  const ids = (b.ids || []).filter(x => /^[0-9a-f-]{36}$/.test(x));
  if (b.action !== 'approve' || !ids.length) return json({ error: 'bad_request' }, 400);
  const rows = await me.db(`crm_print_requests?id=in.(${ids.join(',')})&status=in.(pending,approved)&select=*&order=created_at`);
  if (!rows.length) return json({ error: 'nothing_to_approve' }, 409);
  const keys = [...new Set(rows.map(r => r.agent_key))];
  const names = Object.fromEntries((await me.db(`crm_profiles?key=in.(${keys.map(encodeURIComponent).join(',')})&select=key,full_name`)).map(p => [p.key, p.full_name]));
  const { subject, body } = orderText(rows, names, me);
  const to = env.PRINT_TO || PRINTER; const cc = (env.PRINT_CC || '').split(',').map(s => s.trim()).filter(Boolean);
  const now = new Date().toISOString(); const inIds = `id=in.(${rows.map(r => r.id).join(',')})`;
  const patch = o => me.db(`crm_print_requests?${inIds}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(o) });

  if (!(env.GMAIL_USER && env.GMAIL_APP_PASSWORD)) {
    await patch({ status: 'approved', decided_by: me.key, decided_at: now, email_to: to, send_error: null });
    return json({ mode: 'manual', to, cc, subject, body, ids: rows.map(r => r.id), files: rows.map(fileName) });
  }
  const { G, tpl } = await assets(env, request);
  const attachments = [];
  for (const r of rows) attachments.push({ name: fileName(r), type: 'application/pdf', bytes: await buildPdf(PDFLib, tpl, G, r, getImg) });
  const from = env.GMAIL_USER;
  try {
    const raw = mime({ fromName: `${me.full_name} – ${OFFICE.name}`, from, to: [to], cc, replyTo: from, subject, text: body, attachments });
    await smtpSend({ user: env.GMAIL_USER, pass: String(env.GMAIL_APP_PASSWORD).replace(/\s+/g, ''), from, rcpt: [to, ...cc], raw });
  } catch (e) {
    await patch({ send_error: String(e.message || e).slice(0, 500) }).catch(() => { });
    return json({ error: 'send_failed', detail: String(e.message || e) }, 502);
  }
  await patch({ status: 'sent', decided_by: me.key, decided_at: now, sent_at: new Date().toISOString(), email_to: to, send_error: null });
  return json({ mode: 'sent', to, n: rows.length, subject });
}
