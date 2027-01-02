/* 24 Xpress service worker: the page is always the newest one, push notifications, PWA installability. */
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(Promise.race([keepNewest().catch(() => {}), rest(30000)])); });   // here nobody waits for it: until it is done the one before goes on
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });

/* Round 80. A phone that brings the App back (killed by Android, reopened from the list of apps, or 'back') shows the copy it kept for that address and does not
   ask whether there is a newer one: in three weeks 17 of 57 phones fell back to an App of days or weeks ago (.407 after .421). Tried in a real browser: the server is
   not asked at all. So the page is asked for here, each time. No signal, no answer in 4 seconds, or an error of the server: the newest page this phone has seen. */
const BOX = 'app-page', SLOW_MS = 4000, ASKED_MS = 15000, rest = (ms) => new Promise((ok) => setTimeout(ok, ms, null));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url), home = new URL(self.registration.scope);
  if (r.method !== 'GET' || u.origin !== home.origin) return;
  if (r.mode === 'navigate' && (u.pathname === home.pathname || u.pathname === home.pathname + 'index.html')) e.respondWith(openPage(e, r, home.href).catch(() => fetch(r)));
  else if (r.mode !== 'navigate' && u.pathname.startsWith(home.pathname + 'vendor/') && /^\?v=[0-9a-f]+$/.test(u.search)) e.respondWith(libFile(e, r).catch(() => fetch(r)));
});
async function askPage(r) {   // a phone that has just woken up has no signal for a second or two: three tries. Never with the browser's own request: for a page that is brought back it gives the copy kept for that address, also without internet
  let q = null; try { q = new Request(r, { cache: 'no-cache' }); } catch (err) { /* a browser that does not take this form: by the address */ }
  for (const ms of [0, 700, 1100]) { if (ms) await rest(ms); try { return await (q && ms < 1100 ? fetch(q) : fetch(r.url, { cache: 'no-cache', redirect: 'manual' })); } catch (err) { /* once more */ } }
  return null;
}
async function openPage(e, r, key) {
  const asked = askPage(r), box = await caches.open(BOX).catch(() => null), mine = box ? await box.match(key).catch(() => null) : null;
  const isNew = (x) => box && x && x.ok && x.type === 'basic' && /html/.test(x.headers.get('content-type') || '') && !(mine && mine.headers.get('etag') && mine.headers.get('etag') === x.headers.get('etag'));
  const v = Number(new URL(r.url).searchParams.get('v')), wanted = Math.abs(Date.now() - v) < 60000;   // round 584: the App itself asks for the new version (?v= with the time of now): on a slow line it got the old page again after 4 seconds
  const x = await (mine ? Promise.race([asked, rest(wanted ? ASKED_MS : SLOW_MS)]) : asked);
  if (x && (x.ok || x.type === 'opaqueredirect')) { if (isNew(x)) e.waitUntil(box.put(key, x.clone()).catch(() => {})); return x; }
  if (mine) { e.waitUntil(asked.then((y) => (isNew(y) ? box.put(key, y) : null)).catch(() => {})); return mine; }   // an answer that comes later is kept for the next start
  const old = await fetch(r.url, { cache: 'only-if-cached', mode: 'same-origin' }).catch(() => null);   // what the browser itself kept, as before
  return old && old.ok ? old : x || noSignal();
}
/* Round 234. This file starts to work while the App is already open, so it had not opened a page itself yet and had none to give: a phone that then woke up
   without a signal got the browser's own copy, weeks old (29 Dec: .442 at 23:01, .407 at 23:05). So the newest page is fetched once at the start. */
async function keepNewest() {
  const key = new URL(self.registration.scope).href, x = await fetch(key, { cache: 'no-cache' });
  if (x.ok && x.type === 'basic' && /html/.test(x.headers.get('content-type') || '')) await (await caches.open(BOX)).put(key, x);
}
async function libFile(e, r) {   // the program files carry their fingerprint in the address: a file once here is right for ever
  const box = await caches.open(BOX), mine = await box.match(r.url); if (mine) return mine;
  const x = await fetch(r); if (x.ok && x.type === 'basic') e.waitUntil(box.put(r.url, x.clone()).catch(() => {}));
  return x;
}
const noSignal = () => new Response(`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>24 Xpress</title>
<style>body{font:16px/1.5 system-ui,sans-serif;color:#1d2321;background:#F1F1EC;text-align:center;padding:12vh 20px 0;margin:0}h1{font-size:21px;margin:18px 0 2px}p{margin:0;color:#44504c}button{font:700 17px system-ui,sans-serif;color:#fff;background:#2E6F91;border:0;border-radius:12px;padding:14px 22px;margin-top:28px}</style>
<div style="font-size:46px">📶</div><h1>没有网络</h1><p>有网络时，App 会自己打开。</p><h1>No internet</h1><p>The App opens by itself when it is back.</p><h1>Tiada internet</h1><p>Aplikasi akan dibuka sendiri apabila talian kembali.</p>
<button onclick="location.reload()">再试 · Try again · Cuba lagi</button>
<script>addEventListener('online',()=>location.reload());setInterval(()=>fetch('./version.json?b='+Date.now(),{cache:'no-store'}).then(x=>{if(x.ok)location.reload()},()=>{}),8000)</script></html>`, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });

/* Round 79. A phone keeps one message per tag, and the tag was only the kind: a second new shift, leave request, incident or SOS took the place of
   the first one, without a sound, and nobody saw the first. Now messages with the same headline are put together in one: a line each, the number in
   the headline. It rings for each, but once for a batch (six shifts saved together). Reminders where only the newest counts keep one place. */
const NEWEST = ['clockNudges', 'test', 'general'], KEEP_MS = 12 * 3600e3, KEEP = { checklistNudges: 2 * 3600e3 }, BATCH_MS = 20e3, LINES = 6;   // after that time an older line leaves when a new one comes
const klToday = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const shiftOf = (b) => { const m = /^(\d{4}-\d\d-\d\d) (\d\d):(\d\d)-(\d\d):(\d\d)/.exec(b); if (!m) return null; const f = m[2] * 60 + +m[3], t = m[4] * 60 + +m[5]; return { day: m[1], f, t: t <= f ? t + 1440 : t }; };
const stale = (b, now) => { const x = shiftOf(b), y = shiftOf(now); return !!x && (x.day < klToday() || (!!y && x.day === y.day && x.f < y.t && y.f < x.t)); };   // the day is over, or the time was corrected (nobody works two shifts at once)
const at = (x) => new Date((x.t || x.at) + 8 * 3600e3).toISOString().slice(11, 16);
const shown = (o) => Promise.race([self.registration.getNotifications(o), rest(3000).then(() => { throw new Error('no answer'); })]);

function draw(kind, title, items, url, body, more) {   // one message, a line for each item; the one that has just come is always among the lines
  const opts = { body: items[0].b, icon: './icon-192.png', badge: './icon-192.png', tag: kind + '|' + title, data: { url, items, title }, ...more };
  if (items.length > 1) {
    const all = kind === 'schedules' ? items.map((x) => x.b).sort() : items.map((x) => (kind === 'safetyChecks' ? at(x) + ' ' : '') + x.b).reverse(), top = all.slice(0, LINES);   // shifts by date, all others newest first; an SOS with its time, so an old one is seen as old
    if (kind === 'schedules' && body && !top.includes(body)) top[LINES - 1] = body;
    opts.body = top.join('\n') + (all.length > LINES ? '\n+' + (all.length - LINES) : '');
  }
  return self.registration.showNotification(items.length > 1 ? title + ' (' + items.length + ')' : title, opts);
}
async function showPush(d) {
  const title = d.title || '24 Xpress', body = d.body || '', url = d.url || '#home', kind = d.tag || 'general', urgent = !!d.urgent, now = Date.now();
  const more = { renotify: true, requireInteraction: urgent, vibrate: urgent ? [300, 100, 300, 100, 300] : [100] };
  if (NEWEST.includes(kind)) return self.registration.showNotification(title, { body, icon: './icon-192.png', badge: './icon-192.png', tag: kind, data: { url }, ...more });
  let old = null;
  try { old = (await shown({ tag: kind + '|' + title }))[0] || null; } catch (err) { more.tag = kind + '|' + title + '|' + now; }   // a phone that cannot say what it shows: every message by itself
  if (kind === 'schedules' && !more.tag) await takeOut(kind, title, body).catch(() => {});
  const was = old && old.data && Array.isArray(old.data.items) ? old.data.items : [];
  const items = was.filter((x) => x.b !== body && now - x.at < (KEEP[kind] || KEEP_MS) && !(kind === 'schedules' && stale(x.b, body)));
  items.push({ b: body, at: now, ...(d.at ? { t: d.at } : {}), ...(urgent ? { u: 1 } : {}) });
  more.requireInteraction = items.some((x) => x.u);   // an urgent line keeps the message on the screen
  if (items.length > 1 && !urgent && was.some((x) => now - x.at < BATCH_MS)) more.renotify = false;
  return draw(kind, title, items, items.length > 1 && old.data.url !== url ? '#home' : url, body, more);
}
async function takeOut(kind, title, body) {   // a shift that was taken away leaves the 'new shift' message, and the other way round (without a sound)
  for (const n of await shown()) {
    const x = n.data || {}; if (!Array.isArray(x.items) || !x.title || x.title === title || n.tag !== kind + '|' + x.title) continue;
    const left = x.items.filter((y) => y.b !== body); if (left.length === x.items.length) continue;
    if (left.length) await draw(kind, x.title, left, x.url, '', { silent: true, renotify: false }); else n.close();
  }
}

const line = {};   // messages with the same headline go one after another (six of one second must see each other); an SOS never waits for anything else
self.addEventListener('push', (e) => {
  let d = {};
  try { d = (e.data ? e.data.json() : {}) || {}; } catch (err) { d = { title: '24 Xpress', body: e.data ? e.data.text() : '' }; }
  const key = d.tag === 'schedules' ? d.tag : (d.tag || '') + '|' + (d.title || ''), job = (line[key] || Promise.resolve()).then(() => showPush(d)).catch(() => self.registration.showNotification(d.title || '24 Xpress', { body: d.body || '', icon: './icon-192.png', data: { url: d.url || '#home' } }));
  line[key] = job.catch(() => {});
  e.waitUntil(job);
});
// round 139: the open App goes to the page itself, and asks first when a form is half filled. navigate() loads the whole App again when its address has ?v=, and the typed text was gone. No answer in 5 seconds (an older App): as before
const tell = (c, hash) => Promise.race([new Promise((ok) => { try { const m = new MessageChannel(); m.port1.onmessage = () => ok(true); c.postMessage({ type: 'bgc-open', hash, at: Date.now() }, [m.port2]); } catch (err) { ok(false); } }), rest(5000)]);
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL('./' + (e.notification.data && e.notification.data.url ? e.notification.data.url : ''), self.registration.scope).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (!c.url.startsWith(self.registration.scope) || !('focus' in c)) continue;
      await Promise.resolve(c.focus()).catch(() => {});
      if (target.startsWith(self.registration.scope + '#') && await tell(c, target.slice(self.registration.scope.length))) return;
      return Promise.resolve(c.navigate(target)).catch(() => self.clients.openWindow(target));
    }
    return self.clients.openWindow(target);
  })());
});
