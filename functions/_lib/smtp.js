// Minimal SMTP client for Cloudflare Workers: implicit TLS (port 465), AUTH PLAIN, one message.
// Used with a Gmail App Password (secrets GMAIL_USER / GMAIL_APP_PASSWORD in the Pages project).
import { connect } from 'cloudflare:sockets';

const enc = new TextEncoder(), dec = new TextDecoder();

export function b64(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
const b64t = s => b64(enc.encode(s));
const wrap = s => s.replace(/.{1,76}/g, '$&\r\n');
/* RFC 2047 header words, short enough for any mail server */
const hdr = s => /^[\x20-\x7e]*$/.test(s) ? s : [...s].reduce((a, ch) => { const l = a[a.length - 1]; if (!l || l.length >= 16) a.push([ch]); else l.push(ch); return a; }, []).map(p => `=?UTF-8?B?${b64t(p.join(''))}?=`).join('\r\n ');

/* attachments: [{ name, type, bytes }] */
export function mime({ fromName, from, to, cc = [], replyTo, subject, text, attachments = [] }) {
  const B = 'kc' + crypto.randomUUID().replace(/-/g, '');
  const h = [
    `From: ${hdr(fromName)} <${from}>`, `To: ${to.join(', ')}`, ...(cc.length ? [`Cc: ${cc.join(', ')}`] : []),
    ...(replyTo ? [`Reply-To: ${replyTo}`] : []), `Subject: ${hdr(subject)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@kings-jerusalem.com>`, 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${B}"`,
  ];
  const parts = [`--${B}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap(b64t(text))}`];
  for (const a of attachments) parts.push(`--${B}\r\nContent-Type: ${a.type}; name="${a.name}"\r\nContent-Disposition: attachment; filename="${a.name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap(b64(a.bytes))}`);
  return h.join('\r\n') + '\r\n\r\n' + parts.join('') + `--${B}--\r\n`;
}

export async function smtpSend({ host = 'smtp.gmail.com', port = 465, user, pass, from, rcpt, raw }) {
  const sock = connect({ hostname: host, port }, { secureTransport: 'on' });
  const w = sock.writable.getWriter(), r = sock.readable.getReader();
  let buf = '';
  const reply = async () => {
    for (;;) {
      if (buf.endsWith('\r\n')) {
        const lines = buf.trimEnd().split('\r\n'); const last = lines[lines.length - 1];
        if (/^\d{3} /.test(last)) { const text = buf; buf = ''; return { code: +last.slice(0, 3), text }; }
      }
      const { value, done } = await r.read();
      if (done) throw new Error('SMTP connection closed ' + buf.trim());
      buf += dec.decode(value, { stream: true });
    }
  };
  const cmd = async (line, ok) => {
    if (line != null) await w.write(enc.encode(line + '\r\n'));
    const res = await reply();
    if (!ok.includes(res.code)) throw new Error(`SMTP ${res.text.trim().slice(0, 300)}`);
    return res;
  };
  try {
    await cmd(null, [220]);
    await cmd('EHLO crm.kings-jerusalem.com', [250]);
    await cmd('AUTH PLAIN ' + btoa('\0' + user + '\0' + pass), [235]);
    await cmd(`MAIL FROM:<${from}>`, [250]);
    for (const a of rcpt) await cmd(`RCPT TO:<${a}>`, [250, 251]);
    await cmd('DATA', [354]);
    await w.write(enc.encode(raw.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..') + '\r\n.\r\n'));
    await cmd(null, [250]);
    try { await cmd('QUIT', [221]); } catch (_) { }
  } finally {
    try { await sock.close(); } catch (_) { }
  }
}
