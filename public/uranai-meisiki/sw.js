// 2026-11-30 命式ツールは購入者専用（/tool/<slug>/）になり、このURLは案内ページだけになった。
// 以前のオフライン用キャッシュ（uranai-meishiki-…）を消して自分を外し、開いている画面を読み込み直す（案内ページが出る）。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('uranai-meishiki-')).map(k => caches.delete(k)));
    await self.registration.unregister();
    const list = await self.clients.matchAll({ type: 'window' });
    list.forEach(c => { try { c.navigate(c.url); } catch (err) {} });
  })());
});
