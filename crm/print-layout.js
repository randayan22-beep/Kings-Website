/* Print items (window signs, business cards): the variable text that is stamped on a fixed template.
   Shared by the CRM preview (SVG) and the server that builds the print PDF (pdf-lib), so both draw the same thing.
   Units: millimetres. Glyph outlines come from print/glyphs.json (made by tools/print/build.py), y pointing down. */

const RED = [0.91, 0.157, 0.169], INK = [0.07, 0.07, 0.07], NAVY = [0.039, 0.11, 0.2], GOLD = [0.62, 0.5, 0.25];

export const PRINT = {
  sign: {
    label: 'שמשונית', w: 1200, h: 800,
    sizes: { '120x80': { k: 1, label: '120×80 ס״מ' }, '60x40': { k: 0.5, label: '60×40 ס״מ' } },
    variants: { sale: 'למכירה – FOR SALE', rent: 'להשכרה – FOR RENT' },
    pages: v => [`sign-${v || 'sale'}`], stamp: 0,
    fields: [
      { k: 'phone', font: 'osw', cap: 172, x: 600, y: 436, align: 'c', maxW: 1110, color: RED },
      { k: 'name_en', font: 'mont', cap: 46, x: 600, y: 518, align: 'c', maxW: 1000, color: INK, upper: true, track: 0.03 },
    ],
  },
  card: {
    label: 'כרטיסי ביקור', w: 94, h: 54,
    sizes: { '90x50': { k: 1, label: '9×5 ס״מ (2 מ״מ גלישה)' } },
    pages: () => ['card-front', 'card-back'], stamp: 1,
    fields: [
      { k: 'name_he', font: 'heb7', size: 6.4, x: 86, y: 13.4, align: 'r', maxW: 50, color: NAVY, rtl: true },
      { k: 'title', font: 'heb4', size: 3.1, x: 86, y: 18.4, align: 'r', maxW: 50, color: GOLD, rtl: true },
      { k: 'name_en', font: 'mont6', size: 2.35, x: 86, y: 22.6, align: 'r', maxW: 50, color: NAVY, upper: true, track: 0.16 },
      { k: 'phone', font: 'heb7', size: 3.15, x: 77.6, y: 31.4, align: 'r', maxW: 40, color: NAVY },
    ],
  },
};

export const OFFICE = { name: 'המלכים רחביה נדל״ן', phone: '02-9998228', addr: 'המלך ג׳ורג׳ 52, ירושלים', web: 'www.kings-jerusalem.com' };

/* +972544872861 → 054-487-2861 ; 029998228 → 02-999-8228 */
export function fmtPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  return d;
}

/* Hebrew is drawn right to left: reverse the order of runs, keep Latin/number runs as they are. */
const visual = s => (s.match(/[A-Za-z0-9.@\-+/:]+|[^A-Za-z0-9.@\-+/:]/g) || []).reverse().join('');

/* Characters a field cannot draw (no glyph in its font) – shown in the form before sending. */
export function missing(G, kind, vals) {
  const out = new Set();
  for (const f of PRINT[kind].fields) {
    const font = G[f.font]; let t = f.k === 'phone' ? fmtPhone(vals[f.k]) : String(vals[f.k] || ''); if (f.upper) t = t.toUpperCase();
    for (const ch of t) if (!font.g[ch] && ch !== ' ') out.add(ch);
  }
  return [...out];
}

/* → [{ d, x, y, s, c }]: glyph path d at baseline (x, y) mm, scaled by s mm per font unit, colour c (0–1 rgb). */
export function layout(G, kind, vals) {
  const items = [];
  for (const f of PRINT[kind].fields) {
    const font = G[f.font]; let t = String(vals[f.k] ?? '').trim().replace(/\s+/g, ' ');
    if (f.k === 'phone') t = fmtPhone(t);
    if (f.upper) t = t.toUpperCase();
    if (!t) continue;
    if (f.rtl) t = visual(t);
    const chars = [...t].filter(ch => font.g[ch] || ch === ' ');
    const tr = (f.track || 0) * font.upm; let pos = 0; const at = [];
    chars.forEach((ch, i) => {
      at.push(pos);
      pos += (font.g[ch] ? font.g[ch][0] : font.space) + (font.k[ch + (chars[i + 1] || '')] || 0) + (i < chars.length - 1 ? tr : 0);
    });
    let s = (f.cap ? f.cap / font.cap : f.size / font.upm);
    if (pos * s > f.maxW) s = f.maxW / pos;
    const w = pos * s; const x0 = f.align === 'c' ? f.x - w / 2 : f.align === 'r' ? f.x - w : f.x;
    chars.forEach((ch, i) => { const g = font.g[ch]; if (g && g[1]) items.push({ d: g[1], x: x0 + at[i] * s, y: f.y, s, c: f.color }); });
  }
  return items;
}

/* SVG of one page for the on-screen preview: the template picture plus the stamped text. */
export function previewSvg(G, kind, vals, bg) {
  const P = PRINT[kind]; const rgb = c => `rgb(${c.map(v => Math.round(v * 255)).join(',')})`;
  const r = n => Math.round(n * 1000) / 1000;
  return `<svg viewBox="0 0 ${P.w} ${P.h}" xmlns="http://www.w3.org/2000/svg"><image href="${bg}" width="${P.w}" height="${P.h}"/>${layout(G, kind, vals).map(i => `<path d="${i.d}" fill="${rgb(i.c)}" transform="translate(${r(i.x)} ${r(i.y)}) scale(${i.s})"/>`).join('')}</svg>`;
}

/* The print-ready PDF. PDFLib = the pdf-lib module, tpl = { name: Uint8Array } template PDFs. */
export async function buildPdf(PDFLib, tpl, G, req) {
  const P = PRINT[req.kind]; const k = (P.sizes[req.size] || Object.values(P.sizes)[0]).k * 72 / 25.4;
  const doc = await PDFLib.PDFDocument.create();
  doc.setTitle(`${P.label} – ${req.details?.name_en || ''}`); doc.setCreator('KINGS CRM'); doc.setProducer('KINGS CRM');
  const names = P.pages(req.variant);
  for (let i = 0; i < names.length; i++) {
    const [emb] = await doc.embedPdf(tpl[names[i]], [0]);
    const page = doc.addPage([P.w * k, P.h * k]);
    page.drawPage(emb, { x: 0, y: 0, width: P.w * k, height: P.h * k });
    if (i === P.stamp) for (const it of layout(G, req.kind, req.details || {}))
      page.drawSvgPath(it.d, { x: it.x * k, y: (P.h - it.y) * k, scale: it.s * k, color: PDFLib.rgb(...it.c), borderWidth: 0 });
  }
  return doc.save();
}
