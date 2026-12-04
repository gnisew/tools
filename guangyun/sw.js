/* 廣韻音韻表 service worker：離線可用
   - 頁面（導覽）：網路優先，失敗退回快取
   - 其他（本站檔案、字體、CSS）：先給快取、背景更新 */
var VER = 'gy-v2';
var SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg', './data.js', './wordsets.js'];
var HOSTS = ['tauhu.tw', 'fonts.googleapis.com', 'fonts.gstatic.com', 'gnisew.github.io'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VER).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VER; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var ok = url.origin === location.origin || HOSTS.indexOf(url.hostname) >= 0;
  if (!ok) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (r) {
        var copy = r.clone(); caches.open(VER).then(function (c) { c.put('./index.html', copy); });
        return r;
      }).catch(function () { return caches.match('./index.html'); })
    );
    return;
  }

  e.respondWith(caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (r) {
      if (r && (r.ok || r.type === 'opaque')) { var copy = r.clone(); caches.open(VER).then(function (c) { c.put(req, copy); }); }
      return r;
    }).catch(function () { return hit; });
    return hit || net;
  }));
});
