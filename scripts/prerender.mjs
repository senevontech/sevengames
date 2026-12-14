// Runs after `vite build` (web only, not the app build). Search engines and ad reviewers read
// the raw HTML, and the app draws everything with JavaScript, so this writes plain HTML versions
// of the public pages, plus sitemap.xml, robots.txt and ads.txt:
//
//   dist/index.html              home: what Senevon is + every game, with links
//   dist/game/<id>/index.html    each of our own games: description + how to play + guide link
//   dist/guide/<id>/index.html   each game's full guide (src/content/guides.ts)
//   dist/guides/index.html       all guides
//   dist/category/<slug>/…       each category's games
//   dist/privacy|terms|refunds/… the legal pages (src/legal/legal.ts)
//   dist/about, dist/contact     short static versions
//
// Each page gets its own <title>, description and canonical link, and its text inside #root.
// The app replaces that text as soon as it starts, so visitors see the normal site.
// Not written / not in the sitemap: private pages, games embedded from other studios and the
// duplicate catalogue entries (src/content/seo.ts), which also get "noindex" in the app.
import { build } from "esbuild";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

/* ---------- load the TypeScript data files (bundled to one temporary ES module) ---------- */
const entry = `
  export { games } from ${JSON.stringify(join(root, "src/catalog.ts"))};
  export { GUIDES } from ${JSON.stringify(join(root, "src/content/guides.ts"))};
  export { NOINDEX_GAMES, SITE } from ${JSON.stringify(join(root, "src/content/seo.ts"))};
  export { LEGAL_DOCS, UPDATED } from ${JSON.stringify(join(root, "src/legal/legal.ts"))};
`;
const out = await build({ stdin: { contents: entry, resolveDir: root, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "error" });
const tmp = join(dist, ".prerender-data.mjs");
await writeFile(tmp, out.outputFiles[0].text);
const { games, GUIDES, NOINDEX_GAMES, SITE, LEGAL_DOCS, UPDATED } = await import(pathToFileURL(tmp).href);
await unlink(tmp);

/* ---------- helpers ---------- */
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const enc = (id) => encodeURIComponent(id);
/** the legal text's inline markup: **bold**, *italic*, [text](href) */
const inline = (s) =>
  esc(s)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
const slugOf = (c) => c.toLowerCase();

// the page text is plain until the app takes over: give it a calm, readable layout
const template = (await readFile(join(dist, "index.html"), "utf8")).replace(
  "</head>",
  `  <style>.prerender{max-width:860px;margin:96px auto 48px;padding:0 18px;font:16px/1.6 Onest,system-ui,sans-serif;color:#2a2c36}.prerender a{color:#e8650c}</style>\n  </head>`,
);
const urls = [];

/** write one page: its own title / description / canonical, and its text inside #root */
async function page(route, { title, description, body }) {
  const url = SITE + route;
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta\s+name="description"[\s\S]*?\/>/, `<meta name="description" content="${esc(description)}" />`)
    .replace(/<meta property="og:title"[^>]*\/>/, `<meta property="og:title" content="${esc(title)}" />`)
    .replace(/<meta property="og:description"[^>]*\/>/, `<meta property="og:description" content="${esc(description)}" />`)
    .replace("</head>", `  <link rel="canonical" href="${esc(url)}" />\n    <meta property="og:url" content="${esc(url)}" />\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root"><div class="prerender">${body}</div></div>`);
  const file = route === "/" ? join(dist, "index.html") : join(dist, ...route.split("/").filter(Boolean).map(decodeURIComponent), "index.html");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
  urls.push(url);
}

const nav = `<nav><a href="/">All games</a> · <a href="/guides">Game guides</a> · <a href="/about">About</a> · <a href="/contact">Contact</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></nav>`;
const own = games.filter((g) => g.kind === "builtin" && !NOINDEX_GAMES.has(g.id));
const cats = [...new Set(own.map((g) => g.category))];
const gameLink = (g) => `<a href="/game/${enc(g.id)}">${esc(g.title)}</a>`;

/* ---------- home ---------- */
await page("/", {
  title: "Senevon Games: free games to play in your browser",
  description: "Play free games instantly in your browser or the Senevon app: chess, carrom, ludo, eight-ball pool, a 3D obstacle race, puzzles, word and number games. Play solo, against Senevi, or online with friends.",
  body: `<header><h1>Senevon Games: free games, right in your browser</h1>
<p>Senevon Game Studio makes quick, good-looking games you can play for free, with no download: classics like chess, carrom, ludo and eight-ball pool next to our own puzzle, word, number and arcade games. Play alone, against Senevi (our computer opponent), with a friend on the same device, or online with players everywhere. Sign in to keep your scores, levels and progress, climb the leaderboards and join clubs.</p></header>
${nav}
${cats
  .map(
    (c) => `<section><h2><a href="/category/${slugOf(c)}">${esc(c)} games</a></h2><ul>${own
      .filter((g) => g.category === c)
      .map((g) => `<li>${gameLink(g)}: ${esc(g.description)}${GUIDES[g.id] ? ` <a href="/guide/${enc(g.id)}">How to play</a>` : ""}</li>`)
      .join("")}</ul></section>`,
  )
  .join("\n")}`,
});

/* ---------- games ---------- */
for (const g of own) {
  const gd = GUIDES[g.id];
  await page(`/game/${enc(g.id)}`, {
    title: `${g.title}: play free online — Senevon Games`,
    description: g.description,
    body: `<article><h1>${esc(g.title)}</h1><p>${esc(g.category)} · ${esc(g.difficulty)} · about ${g.minutes} min · free</p><p>${esc(g.description)}</p>
${gd ? `<p>${esc(gd.intro)}</p><h2>Goal</h2><p>${esc(gd.goal)}</p><h2>How to play</h2><ol>${gd.how.map((s) => `<li>${esc(s)}</li>`).join("")}</ol><p><a href="/guide/${enc(g.id)}">Read the full ${esc(g.title)} guide: controls, tips and FAQ</a></p>` : ""}
</article>${nav}`,
  });
}

/* ---------- guides ---------- */
for (const g of own) {
  const gd = GUIDES[g.id];
  if (!gd) continue;
  const li = (a) => a.map((s) => `<li>${esc(s)}</li>`).join("");
  await page(`/guide/${enc(g.id)}`, {
    title: `How to play ${g.title}: rules, controls and tips — Senevon Games`,
    description: `${gd.goal} Rules, controls, tips and strategy for ${g.title}.`,
    body: `<article><p><a href="/guides">Game guides</a> · ${esc(g.category)}</p><h1>How to play ${esc(g.title)}</h1><p>${esc(gd.intro)}</p><p><a href="/game/${enc(g.id)}">Play ${esc(g.title)}</a></p>
<h2>Goal</h2><p>${esc(gd.goal)}</p><h2>How to play</h2><ol>${li(gd.how)}</ol><h2>Controls</h2><ul>${li(gd.controls)}</ul><h2>Tips and strategy</h2><ul>${li(gd.tips)}</ul>
${gd.faq.length ? `<h2>Questions</h2><dl>${gd.faq.map((f) => `<dt>${esc(f.q)}</dt><dd>${esc(f.a)}</dd>`).join("")}</dl>` : ""}</article>${nav}`,
  });
}
await page("/guides", {
  title: "Game guides: how to play every Senevon game",
  description: "Rules, controls, tips and strategy for every game on Senevon: chess, carrom, ludo, pool, puzzles, word games and more.",
  body: `<article><h1>Game guides</h1><p>How to play every Senevon game: the rules, the controls, and tips to get better.</p>${cats
    .map((c) => `<h2>${esc(c)}</h2><ul>${own.filter((g) => g.category === c && GUIDES[g.id]).map((g) => `<li><a href="/guide/${enc(g.id)}">How to play ${esc(g.title)}</a>: ${esc(g.description)}</li>`).join("")}</ul>`)
    .join("")}</article>${nav}`,
});

/* ---------- categories ---------- */
for (const c of cats) {
  await page(`/category/${slugOf(c)}`, {
    title: `${c} games: play free online — Senevon Games`,
    description: `Free ${c.toLowerCase()} games to play in your browser: ${own.filter((g) => g.category === c).map((g) => g.title).join(", ")}.`,
    body: `<article><h1>${esc(c)} games</h1><ul>${own.filter((g) => g.category === c).map((g) => `<li>${gameLink(g)}: ${esc(g.description)}</li>`).join("")}</ul></article>${nav}`,
  });
}

/* ---------- legal ---------- */
for (const doc of Object.values(LEGAL_DOCS)) {
  const blocks = (bs) => bs.map((b) => (typeof b === "string" ? `<p>${inline(b)}</p>` : `<ul>${b.list.map((l) => `<li>${inline(l)}</li>`).join("")}</ul>`)).join("");
  await page(`/${doc.slug}`, {
    title: `${doc.title} — Senevon Game Studio`,
    description: `${doc.title} for Senevon Games (games.senevon.in and the Senevon Games app).`,
    body: `<article><h1>${esc(doc.title)}</h1><p>Last updated: ${esc(UPDATED)}</p>${blocks(doc.intro)}${doc.sections.map((s) => `<h2>${esc(s.h)}</h2>${blocks(s.blocks)}`).join("")}</article>${nav}`,
  });
}

/* ---------- about / contact ---------- */
await page("/about", {
  title: "About us — Senevon Game Studio",
  description: "Senevon Game Studio makes quick, good-looking games you can play for free in your browser or in our mobile app.",
  body: `<article><h1>About us</h1><p>Senevon Game Studio makes quick, good-looking games you can play for free, straight in your browser or in our mobile app. Classics like carrom, chess and ludo sit next to our own puzzle and arcade games, all in one place.</p><ul><li>Games that open instantly and run smoothly, even on older phones.</li><li>Play as a guest, or sign in to keep your chips, levels and scores everywhere.</li><li>Only collecting what the games need to work.</li></ul></article>${nav}`,
});
await page("/contact", {
  title: "Contact us — Senevon Game Studio",
  description: "Questions about a game, your account, a payment or your data? Send Senevon Game Studio a message.",
  body: `<article><h1>Contact us</h1><p>Questions about a game, your account, a payment, or your data? Send us a message with the contact form and we'll reply by email, usually within two working days.</p></article>${nav}`,
});

/* ---------- sitemap, robots, ads.txt ---------- */
urls.push(`${SITE}/business`);
const today = new Date().toISOString().slice(0, 10);
await writeFile(
  join(dist, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u)}</loc><lastmod>${today}</lastmod></url>`).join("\n")}\n</urlset>\n`,
);
await writeFile(
  join(dist, "robots.txt"),
  `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /profile\nDisallow: /login\nDisallow: /auth/\nDisallow: /connect/\n\nSitemap: ${SITE}/sitemap.xml\n`,
);
// ads.txt from the AdSense client id in the build's env files (ca-pub-123… → pub-123…)
let client = process.env.VITE_ADSENSE_CLIENT || "";
for (const f of [".env.production.local", ".env.local", ".env.production", ".env"]) {
  if (client || !existsSync(join(root, f))) continue;
  const m = /^VITE_ADSENSE_CLIENT\s*=\s*"?([^"\r\n]+)"?/m.exec(readFileSync(join(root, f), "utf8"));
  if (m) client = m[1].trim();
}
const pub = /^ca-(pub-\d{10,20})$/.exec(client)?.[1];
if (pub) await writeFile(join(dist, "ads.txt"), `google.com, ${pub}, DIRECT, f08c47fec0942fa0\n`);
else console.warn("prerender: no VITE_ADSENSE_CLIENT found, ads.txt not written");

console.log(`prerender: ${urls.length} pages, sitemap.xml, robots.txt${pub ? ", ads.txt" : ""}`);
