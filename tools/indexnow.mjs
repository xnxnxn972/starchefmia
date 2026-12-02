// TELL BING (AND YANDEX, NAVER, SEZNAM) WHAT CHANGED.
//
//   npm run indexnow                 every URL in the sitemap
//   npm run indexnow -- /some-page/  just these paths
//
// Run it AFTER a push has deployed, never before: the engines fetch the pages
// straight away and the key file has to be live for them to accept the ping.
//
// Why it matters: ChatGPT's web search leans on Bing's index (for Chasing P1,
// ChatGPT sends about 15% of arrivals). Google ignores IndexNow; use Search
// Console for Google.
//
// The key is not a secret. IndexNow proves ownership by fetching
// https://starchefmia.com/<key>.txt, so it has to be public.

import { readFileSync, readdirSync } from 'node:fs';

const HOST = 'starchefmia.com';
const root = new URL('../', import.meta.url);
const keyFile = readdirSync(new URL('public/', root)).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) {
  console.error('No IndexNow key file (public/<32 hex>.txt).');
  process.exit(1);
}
const key = keyFile.slice(0, -4);

// Git Bash on Windows rewrites a leading "/" into its install path
// ("/x/" arrives as "C:/Program Files/Git/x/"), so undo that.
const args = process.argv.slice(2).map((a) => a.replace(/^[a-z]:\/.*?\/Git(?=\/)/i, ''));
const urlList = args.length
  ? args.map((p) => new URL(p, `https://${HOST}/`).href)
  : [...readFileSync(new URL('public/sitemap.xml', root), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

// The key file has to be live first, or the ping is rejected (403).
const live = await fetch(`https://${HOST}/${keyFile}`).then((r) => (r.ok ? r.text() : ''), () => '');
if (live.trim() !== key) {
  console.error(`https://${HOST}/${keyFile} is not live yet. Push, wait for the deploy, then run this again.`);
  process.exit(1);
}

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key, keyLocation: `https://${HOST}/${keyFile}`, urlList })
});
// 200 = accepted, 202 = accepted and the key is still being checked.
console.log(`IndexNow: HTTP ${res.status} for ${urlList.length} URL(s)`);
for (const u of urlList) console.log('  ' + u);
if (res.status >= 300) {
  console.error(await res.text());
  process.exitCode = 1;
}
