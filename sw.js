/* 物品归宿 Service Worker
   策略：
   - 页面本身（导航请求）：先联网拿最新，拿不到才用缓存 —— 避免主屏 App 永远停在旧版本
   - 图片/图标等静态资源：缓存优先 + 后台更新，断网也能开
*/
const CACHE = 'wupin-399f9aaa';
const NET_TIMEOUT = 4000;   // 弱网下最多等 4 秒，超时用缓存

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function put(cache, req, res){
  if(res && res.ok && res.status === 200) cache.put(req, res.clone());
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith('http')) return;

  // 1) 页面：联网优先
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const net = fetch(req, { cache: 'no-cache' }).then(r => {
          put(cache, req, r);
          return r;
        });
        const timeout = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), NET_TIMEOUT));
        return await Promise.race([net, timeout]);
      } catch (err) {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        return new Response('离线，且本地没有缓存', {
          status: 504, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  // 2) 其他资源：缓存优先，后台悄悄更新
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) {
      fetch(req).then(r => put(cache, req, r)).catch(() => {});
      return hit;
    }
    try {
      const r = await fetch(req);
      put(cache, req, r);
      return r;
    } catch (err) {
      return new Response('离线且没有缓存', {
        status: 504, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
