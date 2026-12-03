/* Print items (window signs, business cards): the variable text that is stamped on a fixed template.
   Shared by the CRM preview (SVG) and the server that builds the print PDF (pdf-lib), so both draw the same thing.
   Units: millimetres. Glyph outlines come from print/glyphs.json (made by tools/print/build.py), y pointing down.
   Static parts of each template are in tools/print/build.py; keep positions in step with it. */

const RED = [0.91, 0.157, 0.169], INK = [0.07, 0.07, 0.07], NAVY = [0.039, 0.11, 0.2], GOLD = [0.62, 0.5, 0.25];
const WHITE = [1, 1, 1], SLATE = [0.157, 0.188, 0.255], DARK = [0.17, 0.18, 0.22], CGOLD = [0.79, 0.63, 0.29], CREAM = [0.89, 0.86, 0.8];

/* 24-unit icons (Material Icons, Apache 2.0) for the contact rows of the office card */
const ICON = {
  phone: 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z',
  mail: 'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
};
const DOT = 'M12 0A12 12 0 1 1 12 24A12 12 0 1 1 12 0Z';

export const PRINT = {
  sign: {
    label: 'שמשונית', w: 1200, h: 800,
    sizes: { '120x80': { k: 1, label: '120×80 ס״מ' }, '60x40': { k: 0.5, label: '60×40 ס״מ' } },
    variants: { sale: { label: 'למכירה', pages: ['sign-sale'] }, rent: { label: 'להשכרה', pages: ['sign-rent'] } },
    fields: [
      { k: 'phone', font: 'osw', cap: 172, x: 600, y: 436, align: 'c', maxW: 1110, color: RED },
      { k: 'name_en', font: 'mont', cap: 46, x: 600, y: 518, align: 'c', maxW: 1000, color: INK, upper: true, track: 0.03 },
    ],
  },
  card: {
    label: 'כרטיסי ביקור', w: 94, h: 54,
    sizes: { '90x50': { k: 1, label: '9×5 ס״מ' } },
    variants: {
      /* the office's existing card (white/navy split + navy back), as ordered in 2026 */
      classic: { label: 'העיצוב של המשרד', pages: ['cardc-1', 'cardc-2'], fields: [
        { k: 'name_en', font: 'exo5', size: 4.6, x: 7.5, y: 14.6, align: 'l', maxW: 41, color: DARK },
        { k: 'phone', font: 'exo5', size: 2.75, x: 12.4, y: 33.5, align: 'l', maxW: 37, color: DARK, icon: 'phone', ix: 8.3, pfmt: '3-7' },
        { k: 'email', font: 'exo5', size: 2.6, x: 12.4, y: 39.4, align: 'l', maxW: 37, color: DARK, icon: 'mail', ix: 8.3 },
        { k: 'license', font: 'exo5', size: 2.6, x: 12.4, y: 45.3, align: 'l', maxW: 37, color: DARK, icon: 'ID', ix: 8.3, prefix: 'License No. ' },
        { k: 'name_he', font: 'heb7', size: 3.8, x: 73.6, y: 36.2, align: 'c', maxW: 33, color: WHITE, rtl: true },
        { k: 'title', font: 'heb4', size: 2.35, x: 73.6, y: 40.6, align: 'c', maxW: 34, color: CGOLD, rtl: true },
        { k: 'name_he', font: 'heb3', size: 4.7, x: 47, y: 30.2, align: 'c', maxW: 72, color: CREAM, rtl: true, page: 1 },
        { k: 'name_en', font: 'frank', size: 4.0, x: 47, y: 38.6, align: 'c', maxW: 72, color: CREAM, page: 1 },
      ] },
      modern: { label: 'עיצוב חדש', pages: ['card-front', 'card-back'], fields: [
        { k: 'name_he', font: 'heb7', size: 6.4, x: 86, y: 13.4, align: 'r', maxW: 50, color: NAVY, rtl: true, page: 1 },
        { k: 'title', font: 'heb4', size: 3.1, x: 86, y: 18.4, align: 'r', maxW: 50, color: GOLD, rtl: true, page: 1 },
        { k: 'name_en', font: 'mont6', size: 2.35, x: 86, y: 22.6, align: 'r', maxW: 50, color: NAVY, upper: true, track: 0.16, page: 1 },
        { k: 'phone', font: 'heb7', size: 3.15, x: 77.6, y: 31.4, align: 'r', maxW: 40, color: NAVY, page: 1 },
      ] },
    },
  },
  flyer: {
    label: 'פליירים לנכס', w: 154, h: 216,
    sizes: { A5: { k: 1, label: 'A5 (14.8×21 ס״מ)' } },
    variants: { a5: { label: 'פלייר A5', pages: ['flyer'] } },
    /* photo slots, drawn under the template (which is transparent there) */
    images: [{ x: 0, y: 0, w: 154, h: 88.3 }, { x: 9, y: 161.8, w: 66.5, h: 24.4 }, { x: 78.5, y: 161.8, w: 66.5, h: 24.4 }],
    fields: [
      { k: 'hood', font: 'heb5', size: 4, x: 77, y: 98.6, align: 'c', maxW: 130, color: [0.85, 0.69, 0.3], rtl: true },
      { k: 'title', font: 'heb7', size: 6.2, x: 77, y: 109.6, align: 'c', maxW: 136, color: WHITE, rtl: true },
      { k: 'price', font: 'heb7', size: 9, x: 77, y: 127.4, align: 'c', maxW: 132, color: [0.11, 0.1, 0.1] },
      { k: 'facts', font: 'heb4', size: 3.9, x: 77, y: 141, align: 'c', maxW: 136, color: CREAM, rtl: true },
      { k: 'desc', font: 'heb4', size: 3.3, x: 77, y: 149.4, align: 'c', maxW: 134, color: [0.78, 0.75, 0.7], rtl: true, lines: 3, lh: 4.5 },
      { k: 'name_en', font: 'mont6', size: 3.4, x: 74.6, y: 197.1, align: 'r', maxW: 60, color: WHITE },
      { k: 'name_he', font: 'heb5', size: 3.8, x: 79.4, y: 197.3, align: 'l', maxW: 60, color: WHITE, rtl: true },
      { k: 'phone', font: 'mont', size: 6.2, x: 77, y: 204.6, align: 'c', maxW: 120, color: [0.96, 0.77, 0.09] },
    ],
  },
  rollup: {
    label: 'רול-אפ', w: 850, h: 2000,
    sizes: { '85x200': { k: 1, label: '85×200 ס״מ' } },
    variants: { openhouse: { label: 'בית פתוח', pages: ['rollup'] } },
    fields: [
      { k: 'name_he', font: 'frk7', size: 86, x: 425, y: 1565, align: 'c', maxW: 560, color: [0.953, 0.918, 0.824], rtl: true },
      { k: 'name_en', font: 'mont6', size: 30, x: 425, y: 1625, align: 'c', maxW: 560, color: [0.788, 0.635, 0.31], upper: true, track: 0.22 },
      { k: 'phone', font: 'mont7', size: 104, x: 425, y: 1762, align: 'c', maxW: 560, color: [0.941, 0.839, 0.541] },
    ],
  },
};
/* which inputs each design needs, in form order */
export const INPUTS = {
  'sign/sale': ['phone', 'name_en'], 'sign/rent': ['phone', 'name_en'],
  'card/classic': ['name_he', 'title', 'name_en', 'phone', 'email', 'license'],
  'card/modern': ['name_he', 'title', 'name_en', 'phone'],
  'flyer/a5': ['hood', 'title', 'price', 'facts', 'desc', 'name_he', 'name_en', 'phone'],
  'rollup/openhouse': ['name_he', 'name_en', 'phone'],
};
export const BG = n => n === 'flyer' ? 'flyer.png' : n + '.jpg';
export const TEMPLATES = ['sign-sale', 'sign-rent', 'card-front', 'card-back', 'cardc-1', 'cardc-2', 'flyer', 'rollup'];

export function spec(kind, variant) {
  const P = PRINT[kind]; const vk = P.variants[variant] ? variant : Object.keys(P.variants)[0]; const v = P.variants[vk];
  return { ...P, variant: vk, pages: v.pages, fields: v.fields || P.fields, images: P.images || [] };
}

export const OFFICE = { name: 'המלכים רחביה נדל״ן', phone: '02-9998228', addr: 'המלך ג׳ורג׳ 52, ירושלים', web: 'www.kings-jerusalem.com' };

/* +972544872861 → 054-487-2861 ; 029998228 → 02-999-8228 */
export function fmtPhone(p, style) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  if (style === '3-7' && d.length === 10) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  return d;
}

/* Hebrew is drawn right to left: reverse the order of runs, keep Latin/number runs as they are. */
const visual = s => (s.match(/[A-Za-z0-9@_%₪]+(?:[.,\-+/:][A-Za-z0-9@_%₪]+)*|./gu) || []).reverse().join('');
const text = (f, vals) => {
  let t = String(vals[f.k] ?? '').trim().replace(/\s+/g, ' ');
  if (f.k === 'phone') t = fmtPhone(t, f.pfmt);
  if (f.upper) t = t.toUpperCase();
  return t && f.prefix ? f.prefix + t : t;
};

/* Characters a design cannot draw (no glyph in its font) – shown in the form before sending. */
export function missing(G, kind, variant, vals) {
  const out = new Set();
  for (const f of spec(kind, variant).fields) for (const ch of text(f, vals)) if (!G[f.font].g[ch] && ch !== ' ') out.add(ch);
  return [...out];
}

/* word wrap in logical order; the last line gets "…" when the text is longer */
function wrap(font, t, maxU, max) {
  const wd = w => [...w].reduce((a, ch) => a + (font.g[ch] ? font.g[ch][0] : font.space), 0);
  const out = []; let cur = '';
  for (const w of t.split(' ')) {
    const nx = cur ? cur + ' ' + w : w;
    if (wd(nx) <= maxU || !cur) cur = nx; else { out.push(cur); cur = w; }
    if (out.length === max) break;
  }
  if (out.length < max && cur) out.push(cur);
  if (out.length === max && out.join(' ').length < t.length) { let l = out[max - 1]; while (l && wd(l + '…') > maxU) l = l.slice(0, -1); out[max - 1] = l.replace(/\s+\S*$/, '') + '…'; }
  return out;
}

/* → [{ d, x, y, s, c }]: path d at origin (x, y) mm, scaled by s mm per unit, colour c (0–1 rgb). Glyph origins are on the baseline. */
export function layout(G, kind, variant, vals, page = 0) {
  const items = [];
  for (const f of spec(kind, variant).fields) {
    if ((f.page || 0) !== page) continue;
    const font = G[f.font]; const t = text(f, vals);
    if (!t) continue;
    const s0 = (f.cap ? f.cap / font.cap : f.size / font.upm);
    const lines = f.lines ? wrap(font, t, f.maxW / s0, f.lines) : [t];
    lines.forEach((ln, li) => {
      const chars = [...(f.rtl ? visual(ln) : ln)].filter(ch => font.g[ch] || ch === ' ');
      const tr = (f.track || 0) * font.upm; let pos = 0; const at = [];
      chars.forEach((ch, i) => {
        at.push(pos);
        pos += (font.g[ch] ? font.g[ch][0] : font.space) + (font.k[ch + (chars[i + 1] || '')] || 0) + (i < chars.length - 1 ? tr : 0);
      });
      let s = s0; if (pos * s > f.maxW) s = f.maxW / pos;
      const w = pos * s; const x0 = f.align === 'c' ? f.x - w / 2 : f.align === 'r' ? f.x - w : f.x; const y = f.y + li * (f.lh || 0);
      chars.forEach((ch, i) => { const g = font.g[ch]; if (g && g[1]) items.push({ d: g[1], x: x0 + at[i] * s, y, s, c: f.color }); });
    });
    if (f.icon) { /* dark dot with a white symbol, centred on the text's x-height */
      const r = 2.05, cy = f.y - f.size * 0.36, is = r / 12;
      items.push({ d: DOT, x: f.ix - r, y: cy - r, s: is, c: SLATE });
      if (ICON[f.icon]) items.push({ d: ICON[f.icon], x: f.ix - r * 0.62, y: cy - r * 0.62, s: is * 0.62, c: WHITE });
      else {
        const fi = G.exo6, ss = 1.55 / fi.upm; const wI = [...f.icon].reduce((a, ch) => a + fi.g[ch][0], 0) * ss; let px = f.ix - wI / 2;
        for (const ch of f.icon) { items.push({ d: fi.g[ch][1], x: px, y: cy + fi.cap * ss / 2, s: ss, c: WHITE }); px += fi.g[ch][0] * ss; }
      }
    }
  }
  return items;
}

/* SVG pictures of every page for the on-screen preview: the template picture plus the stamped text. */
export function previewSvgs(G, kind, variant, vals, bgOf) {
  const P = spec(kind, variant); const rgb = c => `rgb(${c.map(v => Math.round(v * 255)).join(',')})`;
  const r = n => Math.round(n * 1000) / 1000;
  const imgs = (vals.photos || []).map((u, i) => P.images[i] && u ? `<image href="${String(u).replace(/"/g, '&quot;')}" x="${P.images[i].x}" y="${P.images[i].y}" width="${P.images[i].w}" height="${P.images[i].h}" preserveAspectRatio="xMidYMid slice"/>` : '').join('');
  return P.pages.map((name, i) => `<svg viewBox="0 0 ${P.w} ${P.h}" xmlns="http://www.w3.org/2000/svg">${i === 0 && P.images.length ? `<rect width="${P.w}" height="${P.h}" fill="#2d2926"/>` + imgs : ''}<image href="${bgOf(name)}" width="${P.w}" height="${P.h}"/>${layout(G, kind, P.variant, vals, i).map(it => `<path d="${it.d}" fill="${rgb(it.c)}" transform="translate(${r(it.x)} ${r(it.y)}) scale(${it.s.toPrecision(5)})"/>`).join('')}</svg>`);
}

/* The print-ready PDF. PDFLib = the pdf-lib module, tpl = { name: Uint8Array } template PDFs. */
export async function buildPdf(PDFLib, tpl, G, req, getImg) {
  const P = spec(req.kind, req.variant); const k = (P.sizes[req.size] || Object.values(P.sizes)[0]).k * 72 / 25.4;
  const doc = await PDFLib.PDFDocument.create();
  doc.setTitle(`${P.label} – ${req.details?.name_en || ''}`); doc.setCreator('KINGS CRM'); doc.setProducer('KINGS CRM');
  for (let i = 0; i < P.pages.length; i++) {
    const [emb] = await doc.embedPdf(tpl[P.pages[i]], [0]);
    const page = doc.addPage([P.w * k, P.h * k]);
    if (i === 0 && P.images.length) {
      page.drawRectangle({ x: 0, y: 0, width: P.w * k, height: P.h * k, color: PDFLib.rgb(0.176, 0.161, 0.149) });
      const urls = req.details?.photos || [];
      for (let j = 0; j < P.images.length; j++) {
        if (!urls[j] || !getImg) continue; const b = P.images[j];
        const bytes = await getImg(urls[j], b).catch(() => null); if (!bytes) continue;
        const im = await doc.embedJpg(bytes);
        page.drawImage(im, { x: b.x * k, y: (P.h - b.y - b.h) * k, width: b.w * k, height: b.h * k });
      }
    }
    page.drawPage(emb, { x: 0, y: 0, width: P.w * k, height: P.h * k });
    for (const it of layout(G, req.kind, P.variant, req.details || {}, i))
      page.drawSvgPath(it.d, { x: it.x * k, y: (P.h - it.y) * k, scale: it.s * k, color: PDFLib.rgb(...it.c), borderWidth: 0 });
  }
  return doc.save();
}
