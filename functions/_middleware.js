// 1. crm.kings-jerusalem.com serves the CRM (stored under /crm) at its root.
// 2. /p/<id> is a shareable property link: WhatsApp/Facebook read its preview (title, price, photo), people are sent on to /#p-<id>.
const SB = 'https://fqnvnaprmoujmxlizhva.supabase.co';
const KEY = 'sb_publishable_j7O4b-RIekwYLY_FWaIx9g_BN3jLSCY';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function sharePage(ctx, id, url) {
  let p = null;
  try {
    const r = await fetch(`${SB}/rest/v1/crm_properties?id=eq.${encodeURIComponent(id)}&select=id,title,hood,price,rooms,sqm,photos,site`, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
    if (r.ok) p = (await r.json())[0] || null;
  } catch (_) { }
  const en = url.searchParams.get('lang') === 'en';
  const target = `/${en ? '?lang=en' : ''}#p-${encodeURIComponent(id)}`;
  if (!p) return Response.redirect(new URL(target, url).toString(), 302);
  const title = en && p.site?.title_en ? p.site.title_en : p.title;
  const facts = [p.hood, p.rooms && (en ? p.rooms + ' rooms' : p.rooms + ' חדרים'), p.sqm && (en ? p.sqm + ' sqm' : p.sqm + ' מ״ר'), p.price && '₪' + Number(p.price).toLocaleString('en-US')].filter(Boolean).join(' · ');
  const ph = (p.photos || [])[0] || '';
  // WhatsApp only shows previews for small images, so the photo is resized to 1200×630 JPEG
  const img = ph.startsWith('sb:') ? `https://wsrv.nl/?url=${encodeURIComponent(`${SB.slice(8)}/storage/v1/object/public/property-photos/${ph.slice(3)}`)}&w=1200&h=630&fit=cover&output=jpg&q=80` : ph.startsWith('w/') ? `${url.origin}/img/${ph}` : `${url.origin}/img/brand/kings-lockup.svg`;
  const html = `<!DOCTYPE html><html lang="${en ? 'en' : 'he'}" dir="${en ? 'ltr' : 'rtl'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | KINGS Jerusalem</title>
<meta name="description" content="${esc(facts)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="KINGS Jerusalem Luxury Real Estate">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(facts)}">
<meta property="og:image" content="${esc(img)}"><meta property="og:url" content="${esc(url.toString())}">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${esc(new URL(target, url).toString())}">
<meta http-equiv="refresh" content="0;url=${esc(target)}"><script>location.replace(${JSON.stringify(target)})</script></head>
<body style="font-family:sans-serif;text-align:center;padding:40px"><a href="${esc(target)}">${esc(title)}</a></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}

export const onRequest = async (ctx) => {
  const url = new URL(ctx.request.url);
  if (url.pathname.startsWith('/api/')) return ctx.next(); // Pages Functions under functions/api
  // the CRM reads the public team list (photos, emails) from the site's own data file
  if (url.hostname === 'crm.kings-jerusalem.com' && !url.pathname.startsWith('/crm/') && url.pathname !== '/data/agents.json') {
    url.pathname = '/crm' + url.pathname;
    const res = await ctx.env.ASSETS.fetch(new Request(url.toString(), ctx.request));
    const h = new Headers(res.headers);
    h.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(res.body, { status: res.status, headers: h });
  }
  const m = url.pathname.match(/^\/p\/([\w-]{4,40})\/?$/);
  if (m) return sharePage(ctx, m[1], url);
  return ctx.next();
};
