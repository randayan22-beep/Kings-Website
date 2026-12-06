// Supabase Edge Function "crm-jobs" (verify_jwt: false – needs the x-job-token from crm_job_tokens).
// Approved by Ran 6.12.2026.
// Nightly market crawl of Jerusalem office websites → market_listings, plus housekeeping:
//  - baseline: listings found on a source's first crawl day are its existing stock, not "new"
//  - a listing that disappears for 7+ days and comes back counts as re-listed (new again)
//  - action "expire": listings first seen 90+ days ago are hidden (expired); rows gone 45+ days are deleted
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SB_URL, SR, { auth: { persistSession: false, autoRefreshToken: false } });
const UA = "KingsJerusalemCRM/1.0 (+https://www.kings-jerusalem.com; listings index for office agents)";
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const j = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

async function wpList(url: string): Promise<any[]> {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "he,en" } });
  if (r.status === 400) return [];
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return await r.json();
}
async function get(url: string, asText = true): Promise<any> {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "he,en" } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return asText ? await r.text() : r;
}
const strip = (s: string) => s.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&ndash;/g, "–").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/[“”]/g, "״").replace(/[‘’]/g, "׳").replace(/[ \t]+/g, " ").trim();
const num = (s: any) => { const n = Number(String(s ?? "").replace(/[^\d.]/g, "")); return isFinite(n) && n > 0 ? n : null; };
function priceFrom(t: string): number | null {
  let m = t.match(/(\d{1,2}(?:[.,]\d{1,3})?)\s*(?:מיליון|מליון|million)/i);
  if (m) return Math.round(parseFloat(m[1].replace(",", ".")) * 1e6);
  m = t.match(/(\d{1,3}(?:[,.\s]\d{3}){2,})/);
  if (m) { const p = +m[1].replace(/[,.\s]/g, ""); return p >= 300000 ? p : null; }
  return null;
}
const roomsFrom = (t: string) => { const m = t.match(/(\d(?:\.5)?)\s*(?:חדרים|חד['׳]|-?rooms?\b|pièces)/i) || t.match(/pièces\s*:?\s*(\d(?:\.5)?)/i); return m ? +m[1] : null; };
const sqmFrom = (t: string) => { const m = t.match(/(\d{2,3})\s*(?:מ["״]ר|מטר|sqm|m2|m²|square)/i); return m ? +m[1] : null; };
const TYPES: [RegExp, string][] = [[/פנטהאוז|penthouse/i, "פנטהאוז"], [/דופלקס|duplex/i, "דופלקס"], [/דירת גן|garden/i, "דירת גן"], [/קוטג|בית פרטי|וילה|house|villa|cottage/i, "בית פרטי"], [/משרד|חנות|office|store|shop|commercial|מסחרי/i, "מסחרי"]];
const typeFrom = (t: string) => { for (const [r, n] of TYPES) if (r.test(t)) return n; return "דירה"; };
const OUTSIDE = /ma'?.?ale adumim|מעלה אדומים|mevaseret|מבשרת|givat ze'?ev|גבעת זאב|beit shemesh|בית שמש|efrat|אפרת|tel aviv|תל אביב|modiin|מודיעין|גוש עציון|gush etzion|motza|מוצא עילית|tzur hadassah|צור הדסה|har adar|הר אדר/i;

const JER = ["קטמון הישנה","המושבה הגרמנית","המושבה היוונית","הגבעה הצרפתית","הרובע היהודי","העיר העתיקה","קרית שמואל","קרית יובל","קרית משה","קרית מנחם","קרית היובל","רמת אשכול","רמת מוצא","רמת שרת","רמת דניה","רמת בית הכרם","רמת שלמה","בית הכרם","בית וגן","בית צפפא","גבעת שאול","גבעת מרדכי","גבעת המבתר","ארמון הנציב","מקור חיים","מקור ברוך","מרכז העיר","ימין משה","שערי חסד","מאה שערים","זכרון משה","עין כרם","נווה יעקב","פסגת זאב","ארזי הבירה","הר חומה","הר נוף","אבו תור","יפה נוף","תלפיות","ארנונה","רחביה","טלביה","בקעה","קטמונים","קטמון","גונן","נחלאות","מוסררה","ממילא","רסקו","רמות","גילה","פת","מלחה","גאולה","רוממה","סנהדריה","מנחת","מעלות דפנה","רמת גולדה"].sort((a, b) => b.length - a.length);
function hoodOf(t: string | null | undefined): string | null {
  if (!t) return null;
  const x = " " + String(t).replace(/[,.()\-–|/]/g, " ") + " ";
  for (const h of JER) {
    const forms = [h, h.replace(/^ה/, "")].filter((f) => f.length > 1);
    for (const f of forms) if (new RegExp(`[\\sבל]${f}\\s`).test(x)) return h;
  }
  return null;
}
// English / French neighbourhood names → Hebrew (longest first matters: "old katamon" before "katamon")
const HOOD_EN: [RegExp, string][] = [
  [/old[\s-]*katamon|katamon[\s-]*hayeshana/i, "קטמון הישנה"], [/german[\s-]*colony|moshava[\s-]*germanit|colonie allemande/i, "המושבה הגרמנית"], [/greek[\s-]*colony|colonie grecque/i, "המושבה היוונית"],
  [/french[\s-]*hill|givat[\s-]*hamivtar/i, "הגבעה הצרפתית"], [/jewish[\s-]*quarter|old[\s-]*city|vieille ville/i, "העיר העתיקה"], [/kiryat[\s-]*shmuel/i, "קרית שמואל"], [/kiryat[\s-]*(?:ha)?yovel/i, "קרית יובל"],
  [/kiryat[\s-]*moshe/i, "קרית משה"], [/ramat[\s-]*eshkol/i, "רמת אשכול"], [/ramat[\s-]*sharett?/i, "רמת שרת"], [/ramat[\s-]*denya|ramat[\s-]*danya/i, "רמת דניה"], [/beit[\s-]*hakerem/i, "בית הכרם"],
  [/bayit[\s-]*vegan|beit[\s-]*vagan|beit[\s-]*vegan/i, "בית וגן"], [/givat[\s-]*shaul/i, "גבעת שאול"], [/givat[\s-]*mordechai/i, "גבעת מרדכי"], [/armon[\s-]*hanatziv|east[\s-]*talpiot/i, "ארמון הנציב"],
  [/city[\s-]*cent(?:er|re)|downtown|centre[\s-]*ville|nevi'?im|haneviim/i, "מרכז העיר"], [/yemin[\s-]*moshe/i, "ימין משה"], [/sha'?arei[\s-]*chesed|shaarei[\s-]*hesed/i, "שערי חסד"], [/ein[\s-]*kerem/i, "עין כרם"],
  [/har[\s-]*homa/i, "הר חומה"], [/har[\s-]*nof/i, "הר נוף"], [/abu[\s-]*tor/i, "אבו תור"], [/talpiot|talpiyot/i, "תלפיות"], [/arnona/i, "ארנונה"], [/re?c?hav[iy]a/i, "רחביה"],
  [/talbi(?:y|e|ye|ya|yeh|eh|ah)\b|talbieh|talbiya|talbiyeh/i, "טלביה"], [/baka|baqa|bak'a/i, "בקעה"], [/katamonim/i, "קטמונים"], [/katamon/i, "קטמון"], [/nach?la'?ot|nahlaot/i, "נחלאות"], [/musrara|morasha/i, "מוסררה"],
  [/mamilla/i, "ממילא"], [/rass?co/i, "רסקו"], [/ramot/i, "רמות"], [/gilo/i, "גילה"], [/malha|malcha/i, "מלחה"], [/geula/i, "גאולה"], [/romema/i, "רוממה"], [/sanhedria/i, "סנהדריה"], [/pisgat[\s-]*ze'?ev/i, "פסגת זאב"],
  [/neve[\s-]*yaakov/i, "נווה יעקב"], [/mekor[\s-]*haim|mekor[\s-]*chaim/i, "מקור חיים"], [/ramat[\s-]*shlomo/i, "רמת שלמה"], [/ma'?alot[\s-]*dafna/i, "מעלות דפנה"], [/kiryat[\s-]*menachem/i, "קרית מנחם"], [/\bpat\b/i, "פת"],
];
const hoodEn = (t: string | null | undefined) => { if (!t) return null; for (const [r, h] of HOOD_EN) if (r.test(t)) return h; return null; };

async function sha(s: string) { const b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""); }

async function saveThumb(id: string, imgUrl: string | null) {
  if (!imgUrl) return null;
  try {
    const r = await get(imgUrl, false);
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > 600000 || buf.length < 500) return null;
    const path = `${id.split("-")[0]}/${(await sha(id)).slice(0, 20)}.jpg`;
    const { error } = await db.storage.from("market-thumbs").upload(path, buf, { contentType: r.headers.get("content-type") || "image/jpeg", upsert: true });
    return error ? null : path;
  } catch { return null; }
}

// ---------- saving ----------
const STARTED = new Map<string, string>();
async function startedOf(source: string) {
  if (STARTED.has(source)) return STARTED.get(source)!;
  await db.from("market_sources").upsert({ source, started: today() }, { onConflict: "source", ignoreDuplicates: true });
  const { data } = await db.from("market_sources").select("started").eq("source", source).maybeSingle();
  const s = data?.started || today(); STARTED.set(source, s); return s;
}
const KEYS = ["id", "source", "url", "title", "hood", "type", "rooms", "sqm", "price", "deal", "thumb_path", "first_seen", "last_seen", "removed_at", "source_updated", "raw", "baseline", "expired"];
async function upsert(rows: any[]) {
  if (!rows.length) return 0;
  const byId = new Map<string, any>(); for (const r of rows) if (!byId.has(r.id)) byId.set(r.id, r);
  rows = [...byId.values()];
  const { data: existing } = await db.from("market_listings").select("id,thumb_path,first_seen,removed_at,baseline,expired").in("id", rows.map((r) => r.id));
  const have = new Map<string, any>((existing || []).map((e: any) => [e.id, e]));
  const out: any[] = [];
  for (const r of rows) {
    const img = r._img; delete r._img;
    const started = await startedOf(r.source);
    r.last_seen = today(); r.removed_at = null; r.deal = r.deal || "מכירה";
    if (r.sqm != null) r.sqm = Math.round(r.sqm); if (r.price != null) r.price = Math.round(r.price);
    if (!r.hood) r.hood = hoodOf(r.title) || hoodOf(r.raw?.address) || hoodEn(r.title) || hoodEn(r.raw?.address);
    const old = have.get(r.id);
    const relisted = old && old.removed_at && old.removed_at <= daysAgo(7);
    if (old && !relisted) { r.first_seen = old.first_seen; r.baseline = old.baseline; r.expired = old.expired; r.thumb_path = old.thumb_path ?? (old.expired ? null : await saveThumb(r.id, img)); }
    else { r.first_seen = today(); r.baseline = !old && today() <= started; r.expired = false; r.thumb_path = old?.thumb_path ?? await saveThumb(r.id, img); }
    out.push(Object.fromEntries(KEYS.map((k) => [k, r[k] ?? null])));
  }
  const { error } = await db.from("market_listings").upsert(out, { onConflict: "id" });
  if (error) throw new Error(error.message);
  return out.length;
}
// Listings we already have and don't need to open again: just mark them as still online
async function touch(ids: string[]) {
  if (!ids.length) return;
  await db.from("market_listings").update({ last_seen: today(), removed_at: null }).in("id", ids).or(`removed_at.is.null,removed_at.gt.${daysAgo(7)}`);
}
async function knownIds(ids: string[]) {
  const out = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from("market_listings").select("id,removed_at").in("id", ids.slice(i, i + 200));
    for (const r of data || []) if (!r.removed_at || r.removed_at > daysAgo(7)) out.add(r.id);
  }
  return out;
}
// Split a listings page into cards by the link to each listing; returns id → that card's HTML
function cards(html: string, re: RegExp, max = 6000) {
  const parts = html.split(re); const out = new Map<string, string>();
  for (let i = 1; i < parts.length; i += 2) { const id = parts[i]; out.set(id, ((out.get(id) || "") + parts[i + 1]).slice(0, max)); }
  return out;
}
const imgIn = (h: string, base: string) => { const m = h.match(/<img[^>]+(?:data-src|src)="([^"]+)"/i) || h.match(/srcset="([^"\s,]+)/i) || h.match(/url\(['"]?([^'")]+)['"]?\)/i); if (!m) return null; const u = m[1].replace(/&amp;/g, "&"); return u.startsWith("http") ? u : u.startsWith("//") ? "https:" + u : base + (u.startsWith("/") ? "" : "/") + u; };
const meta = (h: string, p: string) => strip((h.match(new RegExp(`<meta[^>]+(?:property|name)="${p}"[^>]+content="([^"]*)"`, "i")) || h.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${p}"`, "i")) || [])[1] || "");

// ---------- sites ----------
async function govari(page: number) {
  const base = "https://www.govariestate.com";
  const [hoods, types] = await Promise.all([
    get(`${base}/wp-json/wp/v2/em_neighborhood?per_page=100&_fields=id,name`).then(JSON.parse),
    get(`${base}/wp-json/wp/v2/em_type?per_page=100&_fields=id,name`).then(JSON.parse),
  ]);
  const H = new Map(hoods.map((x: any) => [x.id, x.name])), T = new Map(types.map((x: any) => [x.id, x.name]));
  const list = await wpList(`${base}/wp-json/wp/v2/em_property?per_page=50&page=${page}&_embed=wp:featuredmedia&_fields=id,modified,link,title,content,em_neighborhood,em_type,_links,_embedded`);
  const rows: any[] = [];
  for (const x of list) {
    if (/\/en\//.test(x.link)) continue;
    const title = strip(x.title.rendered), body = strip(x.content.rendered);
    if (/נמכר|SOLD/i.test(title + " " + body.slice(0, 200))) continue;
    if (/להשכרה|שכירות/.test(title + body.slice(0, 300))) continue;
    const media = x._embedded?.["wp:featuredmedia"]?.[0]?.media_details?.sizes;
    rows.push({ id: `govari-${x.id}`, source: "גוב ארי נכסים", url: x.link, title: title.slice(0, 140),
      hood: (x.em_neighborhood || []).map((i: number) => H.get(i)).find(Boolean) || null,
      type: (x.em_type || []).map((i: number) => T.get(i)).find(Boolean) || typeFrom(title),
      rooms: roomsFrom(body) ?? roomsFrom(title), sqm: sqmFrom(body), price: priceFrom(body),
      source_updated: x.modified.slice(0, 10), raw: { text: body.slice(0, 1500) },
      _img: (media?.medium_large || media?.medium || media?.full)?.source_url || null });
  }
  return { saved: await upsert(rows), more: list.length === 50 };
}

async function gilinski() {
  const html = await get("https://gilinski.co.il/%d7%a0%d7%9b%d7%a1%d7%99%d7%9d-%d7%9c%d7%9e%d7%9b%d7%99%d7%a8%d7%94/");
  const blocks = html.split('<div class="listing-wrap').slice(1);
  const rows: any[] = [];
  for (const b of blocks) {
    const href = (b.match(/href="(https:\/\/gilinski\.co\.il\/listings\/[^"]+)"/) || [])[1];
    if (!href) continue;
    const title = strip((b.match(/<h3 class="listing-title">([\s\S]*?)<\/h3>/) || [])[1] || "");
    const price = num(strip((b.match(/listing-price">([\s\S]*?)<\/span>/) || [])[1] || ""));
    const rooms = num(strip((b.match(/<li class="beds">([\d.]+)/) || [])[1] || ""));
    const sqm = num(strip((b.match(/<li class="sqft">([\d.,]+)/) || [])[1] || "")) ?? sqmFrom(strip(b));
    const img = (b.match(/<img[^>]+src="([^"]+)"/) || [])[1] || null;
    const hood = title.includes(",") ? title.split(",").pop()!.trim() : hoodOf(title);
    const street = strip((b.match(/<span class="listing-address">([^<]*)<\/span>/) || [])[1] || "");
    const slug = decodeURIComponent(href.split("/listings/")[1] || "").replace(/\/$/, "");
    rows.push({ id: `gilinski-${slug.slice(0, 80)}`, source: "גלינסקי נדל״ן", url: href, title, hood, type: typeFrom(title), rooms, sqm, price, raw: { address: street || null }, _img: img });
  }
  return { saved: await upsert(rows), more: false };
}

async function anglo(page: number) {
  const html = await get(`https://www.anglo-saxon.co.il/search/?deal=sale&city=%D7%99%D7%A8%D7%95%D7%A9%D7%9C%D7%99%D7%9D&page=${page}`);
  // split on the card link itself: some cards carry extra classes or attributes in a different order
  const parts = html.split(/href="\/properties\/(\d+)\/"/);
  const seen = new Set<string>(); const rows: any[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    const pid = parts[i]; if (seen.has(pid)) continue; seen.add(pid);
    const chunk = parts[i + 1].slice(0, 8000);
    if (!/<img alt="/.test(chunk.slice(0, 600))) continue; // not a listing card (e.g. a text link)
    const text = strip(chunk);
    const alt = strip((chunk.match(/<img alt="([^"]+)"/) || [])[1] || "");
    const bits = alt.split(",").map((x) => x.trim());
    const price = (text.match(/([\d,]{7,})\s*₪/) || [])[1];
    const rawImg = (chunk.match(/property-images%2F[^"&\s]+/) || [])[0];
    const img = rawImg ? `https://www.anglo-saxon.co.il/_next/image/?url=https%3A%2F%2Fjvpocovvnzwsmnupbjjf.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2F${rawImg}&w=384&q=75` : null;
    const head = bits[0] || "", street = bits.length >= 4 ? bits[1] : null, hood = bits.length >= 3 ? bits[bits.length - 2] : null;
    rows.push({ id: `anglo-${pid}`, source: "אנגלו סכסון", url: `https://www.anglo-saxon.co.il/properties/${pid}/`,
      title: [head, street].filter(Boolean).join(", ") || `נכס ${pid}`, hood: hoodOf(hood) || hood,
      type: typeFrom(head), rooms: roomsFrom(head) ?? roomsFrom(text), sqm: sqmFrom(text), price: price ? +price.replace(/,/g, "") : null,
      raw: { address: street }, _img: img });
  }
  return { saved: await upsert(rows), more: rows.length >= 20 };
}

const NOAM: Record<string, string> = { "nachlaot": "נחלאות", "rehavia-real-estate": "רחביה", "rehavia": "רחביה", "french-hill": "הגבעה הצרפתית", "ramat-eshkol": "רמת אשכול", "ramot": "רמות", "talbiyeh": "טלביה", "talbieh": "טלביה", "german-colony": "המושבה הגרמנית", "baka": "בקעה", "katamon": "קטמון הישנה", "old-katamon": "קטמון הישנה", "arnona": "ארנונה", "city-center": "מרכז העיר", "downtown": "מרכז העיר", "musrara": "מוסררה", "beit-hakerem": "בית הכרם", "kiryat-shmuel": "קרית שמואל", "talpiot": "תלפיות", "har-nof": "הר נוף", "givat-shaul": "גבעת שאול", "old-city": "העיר העתיקה", "mamilla": "ממילא", "yemin-moshe": "ימין משה", "abu-tor": "אבו תור", "katamonim": "קטמונים", "rassco": "רסקו", "kiryat-moshe": "קרית משה", "beit-vagan": "בית וגן", "bayit-vegan": "בית וגן", "greek-colony": "המושבה היוונית" };
async function noam(page: number) {
  const idx = await get("https://www.noamhomes.com/sitemap.xml");
  const maps = [...idx.matchAll(/<loc>([^<]+dynamic-[^<]+)<\/loc>/g)].map((m) => m[1]);
  const urls: string[] = [];
  for (const sm of maps) {
    const seg = (sm.match(/dynamic-([a-z-]+?)_p_/) || [])[1] || "";
    if (!NOAM[seg]) continue;
    const t = await get(sm);
    for (const m of t.matchAll(/<loc>([^<]+)<\/loc>/g)) urls.push(m[1]);
  }
  const slice = urls.slice((page - 1) * 8, page * 8);
  const rows: any[] = [];
  for (const u of slice) {
    try {
      const h = await get(u);
      const meta = (p: string) => (h.match(new RegExp(`<meta[^>]+property="${p}"[^>]+content="([^"]*)"`)) || [])[1] || "";
      const title = strip(meta("og:title")).replace(/\s*\|\s*(Noam Homes|Real Estate Israel).*$/i, "");
      const di = h.indexOf("Property Description");
      const desc = strip(di > 0 ? h.slice(di, di + 30000) : "").replace(/^Property Description\s*/, "").slice(0, 900);
      const all = title + " " + desc;
      if (/for rent|rental/i.test(title) && !/for sale/i.test(title)) continue;
      const pm = h.match(/₪\s?([\d,]{6,})/);
      const rm = all.match(/(\d(?:\.5)?)[\s-]*(?:Rooms?|room)\b/i);
      const sm = all.match(/(\d{2,3})\s*(?:sqm|m2|square met)/i);
      const imgs = [...h.matchAll(/https:\/\/static\.wixstatic\.com\/media\/([0-9a-f]+_[0-9a-f]+~mv2\.(?:jpe?g|png|webp))/gi)].map((m) => m[1]).filter((x) => !x.startsWith("3af04b_"));
      const seg = new URL(u).pathname.split("/")[1];
      const tl = title.toLowerCase();
      const type = /penthouse/.test(tl) ? "פנטהאוז" : /duplex/.test(tl) ? "דופלקס" : /garden/.test(tl) ? "דירת גן" : /house|villa|cottage/.test(tl) ? "בית פרטי" : "דירה";
      rows.push({ id: `noam-${new URL(u).pathname.slice(1, 90)}`, source: "Noam Homes", url: u, title: title.slice(0, 140), hood: NOAM[seg] || null,
        type, rooms: rm ? +rm[1] : null, sqm: sm ? +sm[1] : null, price: pm ? +pm[1].replace(/,/g, "") : null, raw: { text: desc },
        _img: imgs[0] ? `https://static.wixstatic.com/media/${imgs[0]}/v1/fill/w_480,h_320,q_70/t.jpg` : null });
    } catch { /* skip one page */ }
  }
  return { saved: await upsert(rows), more: page * 8 < urls.length, total: urls.length };
}

// Alon Central – WordPress (Houzez): type "For Sale", status Available/Exclusive
async function alon(page: number) {
  const base = "https://www.aloncentral.com";
  const tax = async (t: string) => { const out = new Map<number, string>(); for (let p = 1; p <= 3; p++) { const a = JSON.parse(await get(`${base}/wp-json/wp/v2/${t}?per_page=100&page=${p}&_fields=id,name`).catch(() => "[]")); a.forEach((x: any) => out.set(x.id, strip(x.name))); if (a.length < 100) break; } return out; };
  const [TY, ST, CI] = await Promise.all([tax("property_type"), tax("property_status"), tax("property_city")]);
  const sale = [...TY.entries()].filter(([, n]) => /^for sale$/i.test(n)).map(([i]) => i);
  const live = [...ST.entries()].filter(([, n]) => /^(available|exclusive|new listing|reduced price|open house)$/i.test(n)).map(([i]) => i);
  const list = await wpList(`${base}/wp-json/wp/v2/properties?per_page=50&page=${page}${sale.length ? "&property_type=" + sale.join(",") : ""}${live.length ? "&property_status=" + live.join(",") : ""}&_embed=wp:featuredmedia&_fields=id,modified,link,title,property_meta,property_city,_links,_embedded`);
  const rows: any[] = [];
  for (const x of list) {
    const title = strip(x.title.rendered), m = x.property_meta || {};
    if (/for rent|rented|sold/i.test(title)) continue;
    const city = (x.property_city || []).map((i: number) => CI.get(i)).filter(Boolean).join(" ");
    const addr = m.fave_property_map_address?.[0] || null;
    if (OUTSIDE.test(city + " " + title)) continue;
    const media = x._embedded?.["wp:featuredmedia"]?.[0]?.media_details?.sizes;
    rows.push({ id: `alon-${x.id}`, source: "Alon Central", url: x.link, title: title.replace(/^for sale[:\s-]*/i, "").replace(/^[\s|:–-]+/, "").slice(0, 140),
      hood: hoodEn(city) || hoodEn(title) || hoodEn(addr), type: typeFrom(title),
      rooms: (() => { const b = num(m.fave_property_bedrooms?.[0]); return roomsFrom(title) ?? (b ? b + 1 : null); })(),
      sqm: num(m.fave_property_size?.[0]), price: num(m.fave_property_price?.[0]),
      source_updated: x.modified.slice(0, 10), raw: { address: addr },
      _img: (media?.medium_large || media?.medium || media?.full)?.source_url || null });
  }
  return { saved: await upsert(rows), more: list.length === 50, filters: { sale, live } };
}

// Amirim – WordPress (WpResidence): Hebrew listings of action category "מגורים מכירה", not sold
async function amirim(page: number) {
  const base = "https://amirimnadlan.co.il";
  const tax = async (t: string) => { const out = new Map<number, string>(); const a = JSON.parse(await get(`${base}/wp-json/wp/v2/${t}?per_page=100&_fields=id,name`).catch(() => "[]")); a.forEach((x: any) => out.set(x.id, strip(x.name))); return out; };
  const [AC, AR, ST] = await Promise.all([tax("property_action_category"), tax("property_area"), tax("property_status")]);
  const sale = [...AC.entries()].filter(([, n]) => /^מגורים מכירה$/.test(n)).map(([i]) => i);
  const sold = new Set([...ST.entries()].filter(([, n]) => /נמכר|sold/i.test(n)).map(([i]) => i));
  if (!sale.length) return { saved: 0, more: false, error: "no sale category" };
  const list = await wpList(`${base}/wp-json/wp/v2/estate_property?per_page=50&page=${page}&property_action_category=${sale.join(",")}&_embed=wp:featuredmedia&_fields=id,modified,link,title,content,property_area,property_status,_links,_embedded`);
  const rows: any[] = [];
  for (const x of list) {
    if (/\/us\//.test(x.link) || (x.property_status || []).some((i: number) => sold.has(i))) continue;
    const title = strip(x.title.rendered), body = strip(x.content.rendered);
    if (/להשכרה|לחודש|נמכר/.test(title) || OUTSIDE.test(title)) continue;
    const media = x._embedded?.["wp:featuredmedia"]?.[0]?.media_details?.sizes;
    const area = (x.property_area || []).map((i: number) => AR.get(i)).find(Boolean) || null;
    rows.push({ id: `amirim-${x.id}`, source: "אמירים נדל״ן", url: x.link, title: title.slice(0, 140),
      hood: hoodOf(" " + (area || "") + " ") || area || hoodOf(title), type: typeFrom(title),
      rooms: roomsFrom(title) ?? roomsFrom(body), sqm: sqmFrom(title) ?? sqmFrom(body), price: priceFrom(body),
      source_updated: x.modified.slice(0, 10), raw: { text: body.slice(0, 1200) },
      _img: (media?.medium_large || media?.medium || media?.full)?.source_url || null });
  }
  return { saved: await upsert(rows), more: list.length === 50 };
}

// Jerusalem Immobilier – listings from the sitemap; a listing page is opened only the first time we see it
async function jimmo() {
  const base = "https://jerusalemimmobilier.com";
  const sm = await get(`${base}/sitemap.xml`);
  const urls = [...new Set([...sm.matchAll(/<loc>([^<]*\/annonce\/[^<]+)<\/loc>/g)].map((m) => m[1].trim()))];
  const idOf = (u: string) => "jimmo-" + (u.match(/annonce\/([\w-]+)/) || [])[1];
  const known = await knownIds(urls.map(idOf));
  await touch([...known]);
  const rows: any[] = []; let skipped = 0;
  for (const u of urls.filter((u) => !known.has(idOf(u))).slice(0, 25)) {
    try {
      const h = await get(u); const text = strip(h);
      const title = meta(h, "og:title").replace(/\s*[-–—|]\s*JERUSALEM IMMOBILIER.*$/i, "").trim();
      if (/\blocation\b|à louer|a louer|\/mois|par mois/i.test(title + " " + text.slice(0, 3000)) && !/\bvente\b/i.test(text.slice(0, 3000))) { skipped++; continue; }
      if (OUTSIDE.test(title)) { skipped++; continue; }
      const price = priceFrom(text);
      if (price != null && price < 300000) { skipped++; continue; }
      rows.push({ id: idOf(u), source: "Jerusalem Immobilier", url: u, title: title.slice(0, 140),
        hood: hoodEn(title.split(",")[0]) || hoodEn(title) || hoodEn(text.slice(0, 4000)), type: typeFrom(title),
        rooms: (() => { const m = text.match(/pi[eè]ces?\s*:?\s*(\d(?:[.,]5)?)/i) || text.match(/(\d(?:[.,]5)?)\s*pi[eè]ces/i); return m ? +m[1].replace(",", ".") : null; })(),
        sqm: sqmFrom(text), price, raw: { text: meta(h, "og:description").slice(0, 900) }, _img: meta(h, "og:image") || null });
    } catch { /* one page */ }
  }
  return { saved: await upsert(rows), touched: known.size, total: urls.length, skipped, more: false };
}

// RE/MAX Jerusalem – listing cards (12 a page); a call covers 5 pages
async function remax(page: number) {
  const base = "https://remaxjerusalem.com";
  const rows: any[] = []; let cardsSeen = 0, last = 0;
  for (let p = (page - 1) * 5 + 1; p <= page * 5; p++) {
    const html = await get(`${base}/en/properties?page=${p}`).catch(() => "");
    const C = cards(html, /href="(?:https?:\/\/(?:www\.)?remaxjerusalem\.com)?\/en\/properties\/([a-z0-9][a-z0-9-]{8,})"/gi);
    last = C.size; cardsSeen += C.size; if (!C.size) break;
    for (const [slug, chunk] of C) {
      const text = strip(chunk);
      const price = (() => { const m = text.match(/₪\s?([\d,]{5,})|([\d,]{5,})\s?₪/); return m ? +(m[1] || m[2]).replace(/,/g, "") : null; })();
      if (!price || price < 300000 || /\brent\b|rental/i.test(slug)) continue;
      const head = (chunk.match(/<h\d[^>]*>([\s\S]*?)<\/h\d>/i) || [])[1];
      const title = strip(head || "") || (s => s.charAt(0).toUpperCase() + s.slice(1))(slug.replace(/-/g, " "));
      if (OUTSIDE.test(slug + " " + text.slice(0, 400))) continue;
      rows.push({ id: `remax-${slug.slice(0, 90)}`, source: "רימקס ירושלים", url: `${base}/en/properties/${slug}`, title: title.slice(0, 140),
        hood: hoodEn(text.slice(0, 500)) || hoodEn(slug), type: typeFrom(slug + " " + title), rooms: roomsFrom(slug.replace(/-/g, " ")) ?? roomsFrom(title),
        sqm: sqmFrom(text), price, raw: { text: text.slice(0, 400) }, _img: imgIn(chunk, base) });
    }
    if (C.size < 12) break;
  }
  return { saved: await upsert(rows), cards: cardsSeen, more: last >= 12 };
}

// RIGHT PLACE – sale listings (residential only)
async function rightplace(page: number) {
  const base = "https://rightplace.co.il";
  const html = await get(`${base}/for-sale${page > 1 ? "?page=" + page : ""}`);
  const C = cards(html, /href="(?:https?:\/\/(?:www\.)?rightplace\.co\.il)?\/property\/(\d+)"/gi);
  const rows: any[] = [];
  for (const [pid, chunk] of C) {
    const text = strip(chunk);
    if (/להשכרה|לחודש/.test(text.slice(0, 300)) && !/למכירה/.test(text.slice(0, 300))) continue;
    const price = (() => { const m = text.match(/([\d,]{7,})\s*₪|₪\s*([\d,]{7,})/); return m ? +(m[1] || m[2]).replace(/,/g, "") : null; })();
    if (!price || price < 300000) continue;
    const type = typeFrom(text.slice(0, 300));
    if (type === "מסחרי" || /מחסן|אולם|קליניקה|תעשי|אחסנ|שטח למכירה|שטח ל|מגרש|בניין שלם/.test(text.slice(0, 300))) continue;
    const head = strip((chunk.match(/<h\d[^>]*>([\s\S]*?)<\/h\d>/i) || [])[1] || "");
    const hood = hoodOf(" " + text.slice(0, 600) + " ");
    rows.push({ id: `rightplace-${pid}`, source: "RIGHT PLACE", url: `${base}/property/${pid}`, title: (head || [type, hood].filter(Boolean).join(" ב")).slice(0, 140),
      hood, type, rooms: roomsFrom(text), sqm: sqmFrom(text), price, raw: { text: text.slice(0, 400) }, _img: imgIn(chunk, base) });
  }
  return { saved: await upsert(rows), cards: C.size, more: C.size >= 20 };
}

// Century 21 Rechavia (branch 10)
async function c21() {
  const base = "https://www.century21.co.il";
  const html = await get(`${base}/index.php?type=search&branch=10&deal=1`).catch(() => get(`${base}/index.php?type=search&branch=10`));
  let C = cards(html, /href="[^"]*type=(?:property|asset|nehes|item)[^"]*?[?&]id=(\d+)[^"]*"/gi);
  let how = "links";
  if (!C.size) { C = cards(html, /data-(?:id|property|asset)="(\d+)"/gi); how = "data-id"; }
  const rows: any[] = [];
  for (const [pid, chunk] of C) {
    const text = strip(chunk);
    const price = priceFrom(text); if (!price || price < 300000) continue;
    if (OUTSIDE.test(text.slice(0, 400))) continue;
    const hood = hoodOf(" " + text.slice(0, 600) + " "), type = typeFrom(text.slice(0, 200)), rooms = roomsFrom(text);
    rows.push({ id: `c21-${pid}`, source: "סנצ׳ורי 21 רחביה", url: `${base}/index.php?type=property&id=${pid}`, title: [type, rooms && rooms + " חדרים", hood && "ב" + hood].filter(Boolean).join(" "),
      hood, type, rooms, sqm: sqmFrom(text), price,
      raw: { text: text.slice(0, 400) }, _img: imgIn(chunk, base) });
  }
  return { saved: await upsert(rows), cards: C.size, how, size: html.length, more: false };
}

// ---------- office photos: Base44 → Supabase Storage ----------
const B44 = "https://base44.app/api/apps/695ef89753c5a9fa95b0602f/files/";
const legacyUrl = (s: string) => s.startsWith("w/") ? `https://www.kings-jerusalem.com/img/${s}` : B44 + (s.startsWith("m:") ? "mp/public/" : "public/") + "695ef89753c5a9fa95b0602f/" + s.replace(/^(m:|p:|public\/)/, "");
async function migratePhotos(limit: number) {
  const { data: props } = await db.from("crm_properties").select("id,photos,description");
  let site: any[] = [];
  try { site = JSON.parse(await get("https://www.kings-jerusalem.com/data/properties.json")); } catch { /* optional */ }
  const S = new Map(site.map((p: any) => [p.id, p]));
  let moved = 0, failed: string[] = [];
  for (const p of props || []) {
    const s = S.get(p.id);
    if (!p.description && s?.description_he) await db.from("crm_properties").update({ description: s.description_he }).eq("id", p.id);
    if (!p.photos.some((x: string) => !x.startsWith("sb:"))) continue;
    const out: string[] = [];
    for (let i = 0; i < p.photos.length; i++) {
      const ph = p.photos[i];
      if (ph.startsWith("sb:") || moved >= limit) { out.push(ph); continue; }
      try {
        const r = await get(legacyUrl(ph), false);
        const buf = new Uint8Array(await r.arrayBuffer());
        const ext = (ph.match(/\.(jpe?g|png|webp)$/i)?.[1] || "jpg").toLowerCase();
        const path = `props/${p.id}/${String(i).padStart(2, "0")}.${ext}`;
        const { error } = await db.storage.from("property-photos").upload(path, buf, { contentType: r.headers.get("content-type") || "image/jpeg", upsert: true });
        if (error) throw new Error(error.message);
        out.push("sb:" + path); moved++;
      } catch (e) { failed.push(ph + " " + String(e).slice(0, 80)); out.push(ph); }
    }
    await db.from("crm_properties").update({ photos: out }).eq("id", p.id);
    if (moved >= limit) break;
  }
  const { data: left } = await db.from("crm_properties").select("photos");
  const remaining = (left || []).reduce((n: number, r: any) => n + r.photos.filter((x: string) => !x.startsWith("sb:")).length, 0);
  return { moved, remaining, failed: failed.slice(0, 10) };
}

// Mark as removed what wasn't seen today – only if today's crawl of that source found anything (a site outage must not wipe it)
async function markRemoved(source: string) {
  const { count } = await db.from("market_listings").select("id", { count: "exact", head: true }).eq("source", source).eq("last_seen", today());
  if (!count) return { removed: 0, skipped: "nothing seen today" };
  const { data } = await db.from("market_listings").update({ removed_at: today() }).eq("source", source).lt("last_seen", today()).is("removed_at", null).select("id");
  return { removed: data?.length || 0 };
}

// Housekeeping: hide listings first seen 90+ days ago; delete rows that left their site 45+ days ago; free their photos
async function expire() {
  const { data: exp } = await db.from("market_listings").update({ expired: true }).eq("expired", false).lt("first_seen", daysAgo(90)).select("id");
  const { data: gone } = await db.from("market_listings").select("id,thumb_path").lt("removed_at", daysAgo(45)).limit(1000);
  const { data: old } = await db.from("market_listings").select("id,thumb_path").eq("expired", true).not("thumb_path", "is", null).limit(1000);
  const paths = [...(gone || []), ...(old || [])].map((r: any) => r.thumb_path).filter(Boolean);
  for (let i = 0; i < paths.length; i += 100) await db.storage.from("market-thumbs").remove(paths.slice(i, i + 100));
  if (old?.length) await db.from("market_listings").update({ thumb_path: null }).in("id", old.map((r: any) => r.id));
  if (gone?.length) await db.from("market_listings").delete().in("id", gone.map((r: any) => r.id));
  return { expired: exp?.length || 0, deleted: gone?.length || 0, photos_freed: paths.length };
}

const SITES: Record<string, (page: number) => Promise<any>> = { govari, gilinski, anglo, noam, alon, amirim, jimmo, remax, rightplace, c21 };

Deno.serve(async (req) => {
  const token = req.headers.get("x-job-token") || "";
  const { data: ok } = await db.from("crm_job_tokens").select("token").eq("token", token).maybeSingle();
  if (!ok) return j({ error: "forbidden" }, 403);
  const body = await req.json().catch(() => ({}));
  const { action, site } = body; const page = Number(body.page || 1);
  let result: any;
  try {
    if (action === "photos") result = await migratePhotos(Number(body.limit || 25));
    else if (action === "expire") result = await expire();
    else if (action === "crawl") {
      const fn = SITES[site];
      if (!fn) return j({ error: "unknown site" }, 400);
      result = await fn(page);
      if (body.finalize) result.finalize = await markRemoved(body.finalize);
    } else return j({ error: "unknown action" }, 400);
    await db.from("crm_job_log").insert({ action, site, ok: true, info: { page, ...result } });
    return j({ ok: true, ...result });
  } catch (e) {
    await db.from("crm_job_log").insert({ action, site, ok: false, info: { page, error: String(e).slice(0, 500) } });
    return j({ ok: false, error: String(e) }, 500);
  }
});
