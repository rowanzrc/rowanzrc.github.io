/* 张荣城作品集 · 离线加速 Service Worker
   - 页面 HTML：网络优先，断网回退缓存
   - 封面/缩略图/大图/海报（图片）：缓存优先 + 后台静默更新（stale-while-revalidate）
   - 视频（.mp4 带 Range 请求）与简历 PDF：不拦截，交给浏览器原生流式加载
*/
var VER = 'portfolio-2026-12-31a';
var CORE = ['./', 'media/p/hero.webp', 'media/p/final.webp'];
var MAX_ENTRIES = 320;

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VER).then(function (c) {
      return Promise.all(CORE.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return k === VER ? null : caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function trim(cache) {
  return cache.keys().then(function (reqs) {
    if (reqs.length <= MAX_ENTRIES) return;
    var drop = reqs.length - MAX_ENTRIES;
    return Promise.all(reqs.slice(0, drop).map(function (r) { return cache.delete(r); }));
  });
}

function swr(req) {
  return caches.open(VER).then(function (cache) {
    return cache.match(req, { ignoreVary: true }).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok && res.status === 200) {
          cache.put(req, res.clone()).then(function () { return trim(cache); });
        }
        return res;
      }).catch(function () { return hit || Response.error(); });
      if (hit) return hit;            // 有缓存立刻返回，同时后台更新
      return net;
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  var p = url.pathname;

  // 页面导航：网络优先（保证更新及时），失败回退缓存
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(VER).then(function (c) { c.put('./', copy); });
        }
        return res;
      }).catch(function () {
        return caches.match('./').then(function (hit) { return hit || caches.match('index.html'); });
      })
    );
    return;
  }

  // 视频 / PDF 不拦截，保留浏览器原生 Range 流式播放
  if (/\.(mp4|webm|pdf)$/i.test(p) || req.headers.has('range')) return;

  // 图片类：缓存优先 + 后台更新
  if (/\.(webp|png|jpe?g|gif|svg|ico)$/i.test(p) || p.indexOf('/media/') === 0) {
    e.respondWith(swr(req));
    return;
  }
});
