/* Build one real HTML page per boat: boats/<id>.html
   ------------------------------------------------------------------
   WHY: boat.html is a single template filled by JavaScript from
   js/boats-data.js. Search engines and link previews (Telegram, VK) don't
   reliably run that JavaScript, so every boat looked like "Судно".
   This script bakes each boat's title, description, canonical and share
   preview into its own page. The page body still runs js/boat.js exactly
   like before, so the boat looks and behaves the same.

   RUN (from the repo folder), every time boats-data.js or boat.html changes:
       node tools/build-boat-pages.js

   It rewrites: boats/*.html, the boat list in sitemap.xml, and the
   redirect list inside boat.html. Never edit boats/*.html by hand. */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const SITE = "https://k-artel.pro";
const BRAND = "Корабельная Артель";

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const write = (f, s) => fs.writeFileSync(path.join(ROOT, f), s);

// --- load the boat data exactly as the browser would --------------------
const ctx = {};
vm.createContext(ctx);
vm.runInContext(read("js/boats-data.js") + ";globalThis.__BOATS = BOATS; globalThis.__SIM = { lines: SIMILAR_LINES, groups: SIMILAR_GROUPS, status: STATUS_LABEL };", ctx);
const boats = ctx.__BOATS.filter((b) => !b.noLink); // same rule as the fleet page links

// --- helpers --------------------------------------------------------------
const plain = (s) =>
  String(s || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const attr = (s) =>
  plain(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const text = (s) => plain(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const noQuery = (f) => String(f || "").split("?")[0];

// --- template -------------------------------------------------------------
let template = read("boat.html");
const RSTART = "<!-- boat-redirect:start -->";
const REND = "<!-- boat-redirect:end -->";
if (!template.includes(RSTART)) throw new Error("boat.html is missing the " + RSTART + " block");
const pageTemplate = template.replace(new RegExp(RSTART + "[\\s\\S]*?" + REND + "\\n?"), "");

fs.mkdirSync(path.join(ROOT, "boats"), { recursive: true });
// clear old generated pages (so a removed boat doesn't leave a stale page)
for (const f of fs.readdirSync(path.join(ROOT, "boats"))) {
  if (f.endsWith(".html")) fs.unlinkSync(path.join(ROOT, "boats", f));
}

// --- «Похожие суда» section ---------------------------------------------------
// Written into the page HTML (not by JavaScript) so Yandex sees the links for sure.
// TEST: only on the boats listed here until Natalia approves the design.
const SIM = ctx.__SIM;
function similarOf(b) {
  let ids = [];
  if (SIM.lines.includes(b.family)) ids = boats.filter((x) => x.family === b.family).map((x) => x.id);
  else { const g = SIM.groups.find((g) => g.includes(b.id)); if (g) ids = g; }
  return ids.filter((id) => id !== b.id).map((id) => boats.find((x) => x.id === id)).filter(Boolean);
}
const webp = (f, s) => { const q = String(f).split("?"), base = q[0];
  if (!/\.(jpe?g|png)$/i.test(base)) return "assets/img/" + f;
  return "assets/img/" + s + "/" + base.replace(/\.(jpe?g|png)$/i, ".webp") + (q[1] ? "?" + q[1] : ""); };
// sharp cards: sm + md with true widths; sizes = drawn width (cover crop × card zoom)
vm.runInContext(read("js/img-sizes.js") + ";globalThis.__SIZES = IMG_SIZES;", ctx);
function cardSrcset(f, scale) {
  const base = String(f).split("?")[0], d = ctx.__SIZES[base];
  if (!d || !/\.(jpe?g|png)$/i.test(base)) return "";
  const long = Math.max(d[0], d[1]);
  if (long <= 900) return "";
  const w = (max) => Math.round(d[0] * Math.min(1, max / long));
  const k = +(Math.max(1, (d[0] / d[1]) / (263 / 370)) * (scale || 1)).toFixed(3);
  return ` srcset="${webp(f, "sm")} ${w(900)}w, ${webp(f, "md")} ${w(1920)}w"` +
    ` sizes="(min-width:821px) calc(18vw * ${k}), (min-width:521px) calc(48vw * ${k}), calc(92vw * ${k})"`;
}
function similarSection(b) {
  const list = similarOf(b);
  if (!list.length) return "";
  const cards = list.map((x) => {
    const style = x.cardScale ? ` style="--card-scale:${x.cardScale};transform-origin:${x.cardPos || "center"}"` : (x.cardPos ? ` style="object-position:${x.cardPos}"` : "");
    return `        <a class="boat-card" href="boats/${x.id}.html" data-status="${x.status}">\n` +
      `          <img class="boat-card__img" src="${webp(x.cardImg || x.img, "sm")}"${cardSrcset(x.cardImg || x.img, x.cardScale)}${style} alt="${attr(x.name)}" loading="lazy" decoding="async">\n` +
      `          <div class="boat-card__scrim"></div>\n` +
      `          <div class="boat-card__badges"><span class="boat-card__badge boat-card__badge--${x.status}">${SIM.status[x.status] || ""}</span></div>\n` +
      `          <div class="boat-card__meta"><div class="boat-card__name">${text(x.name)}</div>${x.year ? `<div class="boat-card__year">${x.year}</div>` : ""}</div>\n` +
      `        </a>`;
  }).join("\n");
  return `    <section class="wf-sec wf-similar">\n      <header class="wf-sechead">\n        <h2 class="wf-sectitle">Похожие суда</h2>\n        <div class="wf-similar__foot"><a class="wf-similar__back" href="fleet.html#card-${b.id}"><span class="wf-hero__fleet-label">Флот</span></a></div>\n        <div class="wf-line wf-line--full"></div>\n      </header>\n      <div class="fleet-grid wf-similar__grid">\n${cards}\n      </div>\n    </section>\n`;
}

// --- SEO type words per boat (keyword map, approved 16 Dec 2026) ------------
// Boats for sale get the buyer wording; sold boats are shown as the yard's work.
const FOR_SALE_TYPE = {
  "trex-44fly": "алюминиевый катер с каютой",
  "trex-44cr": "алюминиевый катер с каютой",
  "exp-65lux": "экспедиционный хаусбот",
};
const SOLD_TYPE = {
  "trex-40": "глиссирующий катер", "trex-37": "глиссирующий катер",
  "sibirsky": "экспедиционное судно класса «река-море»",
  "aleksandriya": "водоизмещающая яхта", "mius": "водоизмещающая яхта",
  "natali-srt": "водоизмещающая яхта",
  "dundukovsky-1": "водоизмещающее судно", // Мара 2: no more info will come; title matches the page text
  "kasatka": "моторная яхта", "fiesta": "моторная яхта", "rusich": "моторная яхта",
  "volnyi": "моторная яхта", "yeti": "моторная яхта", "piligrim": "моторная яхта",
  "laita": "моторная яхта", "mara": "моторная яхта", "proekt-1": "моторная яхта",
  "frank": "траулерная яхта", "sapfir": "траулерная яхта", "bandido": "траулерная яхта",
  "yul": "стальной катер",
  "gulyanka-1": "моторная лодка", "l-1050": "моторная лодка", "gulyanka-3": "моторная лодка",
  "gulyanka-2": "моторная лодка", "gulyanka-2005": "моторная лодка",
};

// --- photo alt texts (same wording as the gallery page) ---------------------
// Room tags + the interior list live in js/gallery.js; read them from there so
// there is only one source. Alt = what the photo shows + boat + year.
const gallerySrc = read("js/gallery.js");
const evalLit = (re, name) => {
  const m = gallerySrc.match(re);
  if (!m) throw new Error("Could not find " + name + " in js/gallery.js");
  return vm.runInNewContext("(" + m[1] + ")");
};
const ROOMS = evalLit(/var ROOMS = (\{[\s\S]*?\});/, "ROOMS");
const INTERIOR = evalLit(/interior: (\[[\s\S]*?\])/, "GALLERY.interior");
const ROOM_RU = { salon: "Салон", kitchen: "Камбуз", bedroom: "Каюта", captain: "Пост управления",
                  sauna: "Сауна", outdoor: "Открытая палуба", bathroom: "Санузел" };

function boatAlts(b) {
  const p = b.photos || {};
  const c = b.content || {};
  const who = plain(b.name) + (b.year ? ", " + b.year : "");
  const alts = {};
  const put = (f, a) => { if (f && !alts[f]) alts[f] = a; };
  // thumbnail captions are what visitors see in the lightbox, so they win
  (p.thumbs || []).forEach((f, i) => { if (p.captions && p.captions[i]) put(f, plain(p.captions[i]) + " — " + who); });
  (p.plans || []).forEach((f, i) => {
    const deck = c.decks && c.decks[i] && plain(c.decks[i].name);
    put(f, "План" + (deck ? ": " + deck : " палубы") + " — " + plain(b.name));
  });
  [b.img, p.hero2, p.overview, p.construction].concat(p.thumbs || [], p.gallery || []).forEach((f) => {
    if (!f) return;
    const k = noQuery(f);
    if (ROOMS[k] && ROOM_RU[ROOMS[k]]) put(f, ROOM_RU[ROOMS[k]] + " — " + who);
    else if (INTERIOR.indexOf(k) > -1) put(f, "Интерьер — " + who);
    else put(f, who + " — экстерьер");
  });
  return alts;
}

function overviewOpening(b, name) {
  const o = (b.content || {}).overviewBody;
  let t = o ? plain(Array.isArray(o) ? o[0] : o).replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim() : "";
  if (!t) return "";
  t = t.replace(/^(\S.*?) это /, (m, n) => (n.length < 40 && !/[—–-]$/.test(n) ? n + " — это " : m)); // «X это Y» → «X — это Y»
  const first = name.split(" ")[0];
  if (t.startsWith(first + " —") && !t.startsWith(name)) t = name + t.slice(first.length); // «Гулянка — …» → «Гулянка №5 — …»
  else if (!t.includes(name.replace(/^«|»$/g, "")) && !/^«/.test(t)) t = name + " — " + t[0].toLowerCase() + t.slice(1);
  const sents = t.match(/[^.!?]+[.!?]+(\s|$)/g) || [t];
  let d = "";
  for (const s of sents) { if ((d + s).trim().length > 160 && d) break; d += s; }
  d = d.trim();
  if (d.length > 200) { const cut = d.slice(0, 180); d = cut.slice(0, Math.max(cut.lastIndexOf(","), cut.lastIndexOf(":"))) + "."; }
  return d;
}

for (const b of boats) {
  const c = b.content || {};
  const url = `${SITE}/boats/${b.id}.html`;
  const name = plain(b.name);
  // short description, lower-cased after the dash ("— круизный катер…"); keeps Latin names like "T-Rex" as-is
  let short = c.desc ? plain(c.desc) : "";
  if (/^[А-ЯЁ][а-яё]/.test(short)) short = short[0].toLowerCase() + short.slice(1);
  let title, desc;
  if (FOR_SALE_TYPE[b.id]) {
    title = `${name} — ${FOR_SALE_TYPE[b.id]} от производителя`;
    desc = `${name}${short ? " — " + short : ""}. В продаже от производителя: верфь «Корабельная Артель», Саратов.`;
  } else if (SOLD_TYPE[b.id]) {
    title = `${name} — ${SOLD_TYPE[b.id]} верфи «Корабельная Артель»`;
    desc = `${name}${b.year ? " (" + b.year + ")" : ""}${short ? " — " + short : ""}. Верфь «Корабельная Артель», Саратов.`;
  } else {
    // a new boat not in the lists above yet: safe default, add it to a list
    console.warn("No SEO type for " + b.id + " (add it to FOR_SALE_TYPE or SOLD_TYPE)");
    title = `${name} — ${BRAND}`;
    desc = `${name}${short ? " — " + short : ""}. Судостроительная верфь «Корабельная Артель», Саратов.`;
  }
  // Meta description = the opening of the boat's approved Overview text (unique per boat).
  // Short openings get the brand tail; boats with no Overview keep the line above.
  const opening = overviewOpening(b, name);
  if (opening) {
    const tail = FOR_SALE_TYPE[b.id] ? " В продаже от производителя: верфь «Корабельная Артель», Саратов." : " Верфь «Корабельная Артель», Саратов.";
    desc = opening.length < 120 && (opening + tail).length <= 200 ? opening + tail : opening;
  }
  const img = `${SITE}/assets/img/${noQuery(b.img)}`;

  const head =
    `<link rel="canonical" href="${url}">\n` +
    `<meta property="og:type" content="website">\n` +
    `<meta property="og:site_name" content="${BRAND}">\n` +
    `<meta property="og:locale" content="ru_RU">\n` +
    `<meta property="og:title" content="${attr(title)}">\n` +
    `<meta property="og:description" content="${attr(desc)}">\n` +
    `<meta property="og:url" content="${url}">\n` +
    `<meta property="og:image" content="${img}">\n` +
    `<meta name="twitter:card" content="summary_large_image">\n` +
    `<meta name="twitter:title" content="${attr(title)}">\n` +
    `<meta name="twitter:description" content="${attr(desc)}">\n` +
    `<meta name="twitter:image" content="${img}">\n`;

  let html = pageTemplate
    // all relative paths (css, js, images, nav links) resolve from the site root
    .replace(/<head>\n?/, `<head>\n<base href="../">\n`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${text(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">\n?/, `<meta name="description" content="${attr(desc)}">\n` + head)
    // placeholder "#" buttons would point at the home page because of <base>; keep them on this page
    .replace(/href="#"/g, `href="boats/${b.id}.html#"`)
    // tell js/boat.js which boat this is (it used to read ?id= from the address)
    .replace(/(<script src="js\/boats-data\.js)/, `<script>window.BOAT_ID = "${b.id}";\n  window.BOAT_ALTS = ${JSON.stringify(boatAlts(b)).replace(/</g, "\\u003c")};</script>\n  $1`)
    // visible hero text, so the right boat shows even before JavaScript runs
    .replace(/(<(?:h1|span) class="wf-name">)[^<]*(<\/(?:h1|span)>)/g, `$1${text(b.name)}$2`);
  html = html.replace(/(<p class="wf-desc">)[^<]*(<\/p>)/, `$1${c.desc ? text(c.desc) : ""}$2`);
  if (c.eyebrow) html = html.replace(/(<div class="wf-field"><span class="wf-label">)[^<]*(<\/span>)/, `$1${text(c.eyebrow)}$2`);

  // structured data (schema.org): breadcrumbs + the boat as a Product (no price, by decision).
  // Reviews: add to the boat in boats-data.js as
  //   reviews: [{ author: "Имя, город", date: "2027-05-01", rating: 5, text: "…" }]
  // and they appear here as review + aggregateRating (they must also be shown on the page).
  const jsonLd = (o) => '<script type="application/ld+json">\n' + JSON.stringify(o, null, 2).replace(/</g, "\\u003c") + "\n</script>\n";
  const crumbs = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Главная", item: SITE + "/" },
      { "@type": "ListItem", position: 2, name: "Флот", item: SITE + "/fleet.html" },
      { "@type": "ListItem", position: 3, name: name, item: url },
    ],
  };
  const yard = { "@type": "Organization", name: BRAND, url: SITE + "/" };
  const photos = [b.img, b.photos && b.photos.hero2, b.photos && b.photos.overview]
    .filter(Boolean).map((f) => `${SITE}/assets/img/${noQuery(f)}`);
  const product = {
    "@context": "https://schema.org", "@type": "Product",
    name: name, url: url, image: photos,
    description: short ? short[0].toUpperCase() + short.slice(1) : desc,
    category: FOR_SALE_TYPE[b.id] || SOLD_TYPE[b.id] || undefined,
    brand: yard, manufacturer: yard,
  };
  if (Array.isArray(c.heroSpecs) && c.heroSpecs.length) {
    product.additionalProperty = c.heroSpecs.map((r) => ({ "@type": "PropertyValue", name: plain(r[0]), value: plain(r[1]) }));
  }
  if (b.year) product.additionalProperty = (product.additionalProperty || []).concat([{ "@type": "PropertyValue", name: "Год постройки", value: String(b.year) }]);
  if (Array.isArray(b.reviews) && b.reviews.length) {
    product.review = b.reviews.map((r) => ({
      "@type": "Review", author: { "@type": "Person", name: plain(r.author) },
      datePublished: r.date, reviewBody: plain(r.text),
      reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5 },
    }));
    const avg = b.reviews.reduce((a, r) => a + Number(r.rating), 0) / b.reviews.length;
    product.aggregateRating = { "@type": "AggregateRating", ratingValue: Math.round(avg * 10) / 10, reviewCount: b.reviews.length, bestRating: 5 };
  }
  html = html.replace("</head>", jsonLd(crumbs) + jsonLd(product) + "</head>");
  html = html.replace("  </main>", similarSection(b) + "  </main>");

  html = html.replace(/<!doctype html>\n?/i, "<!doctype html>\n<!-- GENERATED by tools/build-boat-pages.js from boat.html + js/boats-data.js. Do not edit by hand. -->\n");
  write(`boats/${b.id}.html`, html);
}

// --- boat.html: forward old ?id= links to the new pages -------------------
const ids = JSON.stringify(boats.map((b) => b.id));
const redirect =
  `${RSTART}\n` +
  `<meta name="robots" content="noindex, follow">\n` +
  `<script>(function(){var s=location.search;if(/[?&]coords/.test(s))return;var m=s.match(/[?&]id=([^&#]+)/);` +
  `var ids=${ids};if(m&&ids.indexOf(decodeURIComponent(m[1]))>-1)location.replace("boats/"+decodeURIComponent(m[1])+".html"+location.hash);})();</script>\n` +
  `${REND}\n`;
write("boat.html", template.replace(new RegExp(RSTART + "[\\s\\S]*?" + REND + "\\n?"), redirect));

// --- sitemap.xml ------------------------------------------------------------
const SSTART = "  <!-- boats:start -->";
const SEND = "  <!-- boats:end -->";
let sitemap = read("sitemap.xml");
const block =
  `${SSTART}\n` +
  boats.map((b) => `  <url><loc>${SITE}/boats/${b.id}.html</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>`).join("\n") +
  `\n${SEND}`;
if (sitemap.includes(SSTART)) sitemap = sitemap.replace(new RegExp(SSTART + "[\\s\\S]*?" + SEND), block);
else sitemap = sitemap.replace("</urlset>", block + "\n</urlset>");
write("sitemap.xml", sitemap);

console.log(`Built ${boats.length} boat pages in boats/, updated sitemap.xml and boat.html redirects.`);
