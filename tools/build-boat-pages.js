/* Build one real HTML page per boat: boats/<id>.html
   ------------------------------------------------------------------
   WHY: boat.html is a single template filled by JavaScript from
   js/boats-data.js. Search engines and link previews (Telegram, VK) don't
   reliably run that JavaScript, so every boat looked like "Судно".
   This script bakes each boat's title, description, canonical and share
   preview into its own page, plus the boat's own texts, specs, deck lists and
   photos (AI bots don't run JavaScript: without this they'd read the
   T-Rex 44 CR sample text on every boat). The page still runs js/boat.js
   exactly like before, so the boat looks and behaves the same.

   RUN (from the repo folder), every time boats-data.js or boat.html changes:
       node tools/build-boat-pages.js

   It rewrites: boats/*.html, the fleet cards inside fleet.html, the photo grid inside gallery.html,
   the FAQ label inside index.html, the three places label inside contact.html, the boat list
   and dates in sitemap.xml, llms.txt, and the redirect list inside boat.html. Never edit boats/*.html by hand. */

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

// --- photo alt texts -------------------------------------------------------
// One text per photo, shared with the Gallery: js/photo-alts.js.
vm.runInContext(read("js/photo-alts.js") + ";globalThis.__ALTS = PHOTO_ALTS;", ctx);
const altKey = (f) => noQuery(f).replace(/\.\w+$/, "");

function boatAlts(b) {
  const p = b.photos || {};
  const pop = (b.content || {}).storyPop;
  const alts = {};
  [b.img, p.hero2, p.overview, p.construction].concat(p.thumbs || [], p.gallery || [], p.plans || [], pop ? pop.photo : []).forEach((f) => {
    if (!f || alts[f]) return;
    const a = ctx.__ALTS[altKey(f)];
    if (!a) noAlt.add(f);
    alts[f] = a || plain(b.name);
  });
  return alts;
}
const noAlt = new Set(); // photos still without a text: reported at the end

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

function pageFingerprint(html) {
  const t = (html.match(/<title>[^<]*/) || [""])[0] + (html.match(/<meta name="description" content="[^"]*/) || [""])[0] +
    (html.includes("<main") ? html.slice(html.indexOf("<main"), html.indexOf("</main>")) : html.slice(html.indexOf("<body")));
  return require("crypto").createHash("sha1")
    .update(t.replace(/<script[\s\S]*?<\/script>|<!--[\s\S]*?-->|<[^>]*>/g, " ").replace(/\s+/g, " ")).digest("hex").slice(0, 12);
}

// --- the boat's own body, written into the HTML ---------------------------------
// Mirrors fillContent() in js/boat.js. boat.js then fills the same slots again, so
// the result on screen is identical. Throws if boat.html changes and a slot is lost.
function bakeBody(html, b, alts) {
  const c = b.content || {}, ph = b.photos || {};
  const swap = (re, fn, what) => {
    if (!re.test(html)) throw new Error(`${b.id}: slot not found in boat.html: ${what}`);
    html = html.replace(re, fn);
  };
  const cut = (cls) => swap(new RegExp(`\\n *(<!-- [^\\n]*-->\\n *)?<section class="wf-sec ${cls}">[\\s\\S]*?</section>`), () => "", cls);
  const img = (f, size, eager, pos) =>
    `<img class="wf-photo" src="${size ? webp(f, size) : "assets/img/" + f}" alt="${attr(alts[f] || plain(b.name))}" ` +
    (eager ? `loading="eager" fetchpriority="high"` : `loading="lazy"`) + ` decoding="async"${pos ? ` style="object-position:${pos}"` : ""}>`;
  const box = (cls, f, eager, pos) => {
    if (f) swap(new RegExp(`<div class="wf-box ${cls}"></div>`), () => `<div class="wf-box ${cls} has-photo" style="position:relative">${img(f, "md", eager, pos)}</div>`, cls);
  };
  const boxes = (start, end, files, style) => {
    let i = 0;
    swap(new RegExp(`${start}[\\s\\S]*?${end}`), (m) => m.replace(/<div class="wf-box"><\/div>/g, (e) => {
      const f = (files || [])[i++];
      return f ? `<div class="wf-box has-photo"${style}>${img(f, "sm")}</div>` : e;
    }), start);
  };
  const row = (r) => `<li><span>${r[0]}</span><span>${r[1]}</span></li>`;
  const bodies = (cls, arr) => swap(new RegExp(`(<div class="${cls}">)(\\s*<p class="wf-body">[\\s\\S]*?</p>)+`),
    (m, open) => open + (arr || [""]).map((t) => `\n          <p class="wf-body">${t}</p>`).join(""), cls);
  const lead = (cls, t) => swap(new RegExp(`(<section class="wf-sec ${cls}">[\\s\\S]*?<p class="wf-lead">)[^<]*`), (m, a) => a + (t || ""), cls + " lead");

  // hero
  swap(/(<div class="wf-field"><span class="wf-label">)[^<]*/, (m, a) => a + (c.eyebrow || ""), "eyebrow");
  swap(/(<h1 class="wf-name">)[^<]*/, (m, a) => a + b.name, "name");
  swap(/(<p class="wf-desc">)[^<]*/, (m, a) => a + (c.desc || ""), "desc");
  swap(/(<span class="wf-year__num">)[^<]*/, (m, a) => a + (b.year || "—"), "year");
  if (b.noSpecs || b.noHeroSpecs) swap(/\n *<div class="wf-specs">[\s\S]*?<\/ul>\s*<\/div>/, () => "", "hero specs");
  else swap(/(<ul class="spec-list">)[\s\S]*?(<\/ul>)/, (m, a, z) => a + (c.heroSpecs || []).map((r) => `<li>${r[0]} — ${r[1]}</li>`).join("") + z, "hero specs");
  box("wf-hero__img", b.img, true, b.heroPos);
  box("wf-hero__img2", ph.hero2, true, ph.hero2Pos);
  if (b.noInteriors) {
    swap(/\n *<div class="wf-thumbs">[\s\S]*?<\/div>\s*<\/div>(?=\s*<\/div>\s*<\/section>)/, () => "", "thumbs");
    if (!b.dropSections) cut("wf-gallery-sec");
  } else boxes('<div class="wf-thumbs">', "</section>", ph.thumbs, "");

  if (b.dropSections) { ["wf-overview", "wf-story", "wf-gallery-sec", "wf-specsheet"].forEach(cut); return html; }

  // overview + story
  lead("wf-overview", c.overviewLead);
  bodies("wf-overview__text", c.overviewBody);
  box("wf-overview__img", ph.overview, false, ph.overviewPos);
  if (!c.booklet) swap(/\n *<a class="btn btn--secondary" href="[^"]*">Скачать буклет<\/a>/, () => "", "booklet button");
  if (b.noStory) cut("wf-story");
  else {
    lead("wf-story", c.storyLead);
    bodies("wf-story__text", c.storyBody);
    box("wf-story__img", ph.construction);
    swap(/(<div class="wf-story__text">[\s\S]*?)\n *<div class="wf-btns">[\s\S]*?<\/div>/, (m, a) => a, "story buttons");
  }
  if (!b.noInteriors) boxes('<div class="wf-gallery">', "</section>", ph.gallery, ' style="position:relative"');

  // specs + deck lists
  if (b.noSpecs) {
    swap(/Технические характеристики/, () => "Планировки", "spec title");
    swap(/\n *<div class="wf-specsheet__left">[\s\S]*?<\/ul>\s*<\/div>/, () => "", "spec table");
  } else swap(/(<ul class="wf-spectable">)[\s\S]*?(<\/ul>)/, (m, a, z) => a + (c.specs || []).map(row).join("") + z, "spec table");
  const plans = ph.plans || [];
  const decks = b.noPlans ? [] : (c.decks || []);
  swap(/<div class="wf-plans">[\s\S]*?(?=\s*<\/div>\s*<\/div>\s*<\/section>)/, () =>
    `<div class="wf-plans${decks.length ? " wf-plans--" + decks.length : ""}">` + decks.map((d, i) =>
      `<div class="wf-box wf-plans__img${plans[i] ? " has-photo" : ""}">${plans[i] ? img(plans[i], null) : ""}<ul class="wf-plan__label"><li class="wf-plan__deck">${d.name}</li>` +
      d.items.map((t) => `<li>${t}</li>`).join("") + "</ul></div>").join("") + "</div>", "plans");
  return html;
}

const seoLine = {}; // boat id → its meta description, reused in llms.txt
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
  seoLine[b.id] = opening || desc;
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
  html = bakeBody(html, b, boatAlts(b));
  html = html.replace("  </main>", () => similarSection(b) + "  </main>");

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

// --- fleet.html: the cards, written by js/fleet.js itself --------------------------
// Runs the real fleet.js with a stand-in page and keeps the HTML it produces, so the
// cards have one source. In the browser fleet.js draws them again, same as before.
{
  const slot = { innerHTML: "" };
  const win = { addEventListener() {}, scrollTo() {} };
  const fake = {
    window: win, history: {}, location: { hash: "", pathname: "", search: "" }, setTimeout, clearTimeout,
    document: { getElementById: (id) => (id === "fleetSections" ? slot : null), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, referrer: "" },
  };
  vm.createContext(fake);
  vm.runInContext(read("js/boats-data.js") + "\n" + read("js/img-sizes.js") + "\n" + read("js/fleet.js"), fake);
  if (!slot.innerHTML.includes("boat-card")) throw new Error("fleet.js produced no cards");
  const fleet = read("fleet.html");
  const re = /<div id="fleetSections">[\s\S]*?<\/div>(?=\s*<\/main>)/;
  if (!re.test(fleet)) throw new Error("fleet.html: #fleetSections not found");
  write("fleet.html", fleet.replace(re, () => `<div id="fleetSections">${slot.innerHTML.replace(/\n\s*\n/g, "\n")}\n    </div>`));
}

// --- index.html: FAQPage label (schema.org) --------------------------------------
// Copied from the visible questions and answers, so the label always matches the page.
{
  const home = read("index.html");
  const unesc = (t) => plain(t).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const items = [...home.matchAll(/<button class="faq__q">([\s\S]*?)<\/button>\s*<div class="faq__a">([\s\S]*?)<\/div>/g)];
  if (!items.length || items.length !== (home.match(/class="faq__item/g) || []).length) throw new Error("index.html: could not read every FAQ item");
  const label = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((m) => ({
    "@type": "Question", name: unesc(m[1]), acceptedAnswer: { "@type": "Answer", text: unesc(m[2]) } })) };
  const re = /<!-- faq-label:start -->[\s\S]*?<!-- faq-label:end -->/;
  if (!re.test(home)) throw new Error("index.html: faq-label block not found");
  write("index.html", home.replace(re, () => `<!-- faq-label:start -->\n<script type="application/ld+json">\n${JSON.stringify(label, null, 2).replace(/</g, "\\u003c")}\n</script>\n<!-- faq-label:end -->`));
}

// --- contact.html: LocalBusiness labels for the three places --------------------------
// Address, hours, phone, email and map link come from the data the page itself shows
// (the tabs script in contact.html). Only the names and map pins live here.
{
  const page = read("contact.html");
  const m = page.match(/var data = (\{[\s\S]*?\n      \});/);
  if (!m) throw new Error("contact.html: places data not found");
  const data = vm.runInNewContext("(" + m[1] + ")");
  const PLACES = { // pins: [latitude, longitude], from the Yandex Maps cards the page links to
    verf: { name: "Верфь «Корабельная Артель»", geo: [51.514426, 45.97511] },
    showroom: { name: "Шоурум «Корабельная Артель»", geo: [51.544302, 46.082551] },
    ofis: { name: "Отдел продаж Kartel Boats", geo: [55.754203, 37.556388] },
  };
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const pad = (t) => t.padStart(5, "0");
  const graph = Object.keys(PLACES).map((k) => {
    const d = data[k];
    const addr = d.lines[0].match(/^г\. ([^,]+), (.+)$/);
    const h = d.lines[1].match(/^Пн – Пт (\d+:\d\d) – (\d+:\d\d)$/);
    if (!addr || !h) throw new Error("contact.html: can't read the address or hours of " + k);
    return {
      "@type": "LocalBusiness", "@id": `${SITE}/contact.html#${k}`, name: PLACES[k].name, url: `${SITE}/contact.html`,
      image: `${SITE}/assets/img/hero-contact.jpg`, telephone: d.phone, email: d.email,
      address: { "@type": "PostalAddress", streetAddress: addr[2], addressLocality: addr[1], addressCountry: "RU" },
      geo: { "@type": "GeoCoordinates", latitude: PLACES[k].geo[0], longitude: PLACES[k].geo[1] },
      hasMap: d.yandex,
      openingHoursSpecification: { "@type": "OpeningHoursSpecification", dayOfWeek: DAYS, opens: pad(h[1]), closes: pad(h[2]) },
      parentOrganization: { "@id": `${SITE}/#organization` },
    };
  });
  const re = /<!-- places-label:start -->[\s\S]*?<!-- places-label:end -->/;
  if (!re.test(page)) throw new Error("contact.html: places-label block not found");
  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 2).replace(/</g, "\\u003c");
  write("contact.html", page.replace(re, () => `<!-- places-label:start -->\n<script type="application/ld+json">\n${json}\n</script>\n<!-- places-label:end -->`));
}

// --- gallery.html: the photo grid, written by js/gallery.js itself -----------------
// Same idea as the fleet cards. The inline row style keeps the grid tidy without
// JavaScript; gallery.js clears it when it lays the photos out.
{
  const el = () => ({ innerHTML: "", style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, querySelectorAll: () => [], closest: () => null });
  const els = {};
  const fake = {
    window: { addEventListener() {}, scrollTo() {}, innerHeight: 900, pageYOffset: 0 }, setTimeout, clearTimeout,
    document: { getElementById: (id) => (els[id] = els[id] || el()), querySelectorAll: () => [], addEventListener() {}, documentElement: { style: {}, scrollTop: 0 }, body: el() },
  };
  vm.createContext(fake);
  vm.runInContext(read("js/img-sizes.js") + "\n" + read("js/photo-alts.js") + "\n" + read("js/gallery.js"), fake);
  const cells = els.galGrid.innerHTML;
  if (!cells.includes("gal-cell")) throw new Error("gallery.js produced no photos");
  const page = read("gallery.html");
  const re = /<div class="gal-grid" id="galGrid"[^>]*>[\s\S]*?<\/div>/;
  if (!re.test(page)) throw new Error("gallery.html: #galGrid not found");
  write("gallery.html", page.replace(re, () => `<div class="gal-grid" id="galGrid" style="grid-auto-rows:auto">${cells.replace(/<button/g, "\n        <button")}\n      </div>`));
}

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
// <lastmod> = the day the page's words last changed (title, description, text). Photo
// or style tweaks don't count: false "fresh" dates teach search engines to ignore them.
// tools/page-dates.json remembers each page's text fingerprint and its date.
{
  const DATES = "tools/page-dates.json";
  const dates = fs.existsSync(path.join(ROOT, DATES)) ? JSON.parse(read(DATES)) : {};
  const today = new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD, local time
  const seen = {};
  sitemap = sitemap.replace(/<url><loc>([^<]*)<\/loc>(?:<lastmod>[^<]*<\/lastmod>)?/g, (m, loc) => {
    const file = loc.slice(SITE.length + 1) || "index.html";
    const hash = pageFingerprint(read(file));
    seen[file] = dates[file] && dates[file].hash === hash ? dates[file] : { hash, date: today };
    return `<url><loc>${loc}</loc><lastmod>${seen[file].date}</lastmod>`;
  });
  write(DATES, JSON.stringify(seen, null, 1) + "\n");
}
write("sitemap.xml", sitemap);

// --- llms.txt: a plain-text guide to the site for AI assistants -------------------
{
  const line = (b) => `- [${plain(b.name)}${b.year ? `, ${b.year}` : ""}](${SITE}/boats/${b.id}.html): ${seoLine[b.id].replace(/ (В продаже от производителя: в|В)ерфь «Корабельная Артель», Саратов\.$/, "")}`;
  const sale = boats.filter((b) => b.status === "available");
  const rest = boats.filter((b) => b.status !== "available");
  write("llms.txt", `# Корабельная Артель

> Судостроительная верфь на Волге в Саратове. С 1992 года строит алюминиевые и стальные катера, моторные яхты и экспедиционные суда. Первое судно спущено на воду в 1995 году.

- Корпуса только металлические: алюминий у катеров T-Rex, судостроительная сталь у экспедиционных судов и водоизмещающих яхт.
- Среди клиентов: Русское географическое общество, МЧС Казахстана, Служба спасения Саратовской области.
- Продажами занимается Kartel Boats (https://kartelboats.ru), это одна компания с верфью.
- Верфь: г. Саратов, ул. Огородная, 3. Пн–Пт 8:00–17:00, экскурсии по записи.
- Шоурум: г. Саратов, ул. Большая Затонская. Отдел продаж: г. Москва, Краснопресненская наб., 12, офис 1148.
- Телефон: +7 927 223-10-97. Почта: info@k-artel.pro

## Страницы

- [Главная](${SITE}/): подход верфи, материалы, оборудование, частые вопросы, адреса
- [Флот](${SITE}/fleet.html): все суда верфи по линейкам, со статусом
- [О верфи](${SITE}/about.html): история с 1992 года, партнёрство с Русским географическим обществом
- [Галерея](${SITE}/gallery.html): фотографии интерьеров и экстерьеров
- [Контакты](${SITE}/contact.html): телефон, почта, адреса

## Суда в продаже

${sale.map(line).join("\n")}

## Построенные суда

${rest.map(line).join("\n")}
`);
}

console.log(`Built ${boats.length} boat pages in boats/, updated sitemap.xml and boat.html redirects.`);
if (noAlt.size) console.warn("Photos without an alt text (add them to js/photo-alts.js): " + [...noAlt].join(", "));
