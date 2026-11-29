/* 故宫导览 · Service Worker（由 tools/build-sw.mjs 生成，请不要直接改 sw.js） */
const VERSION = "732899f300";
const ID = "forbidden-city"; // 缓存名带上应用 id：同一站点下的几个导览应用不会互相清缓存
const PRECACHE = ID + "-pre-" + VERSION;
const TILES = ID + "-tiles";
const MAX_TILES = 400;
const FILES = [
  "./",
  "css/app.css",
  "data/map.json",
  "data/routes.json",
  "data/site.json",
  "data/spots.json",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/icon.svg",
  "img/spots/baohe-dian-s.jpg",
  "img/spots/baohe-dian.jpg",
  "img/spots/changchun-gong-s.jpg",
  "img/spots/changchun-gong.jpg",
  "img/spots/changyin-ge-s.jpg",
  "img/spots/changyin-ge.jpg",
  "img/spots/chuxiu-gong-s.jpg",
  "img/spots/chuxiu-gong.jpg",
  "img/spots/donghua-men-s.jpg",
  "img/spots/donghua-men.jpg",
  "img/spots/fengxian-dian-s.jpg",
  "img/spots/fengxian-dian.jpg",
  "img/spots/huangji-dian-s.jpg",
  "img/spots/huangji-dian.jpg",
  "img/spots/jiaotai-dian-s.jpg",
  "img/spots/jiaotai-dian.jpg",
  "img/spots/jingren-gong-s.jpg",
  "img/spots/jingren-gong.jpg",
  "img/spots/jiulong-bi-s.jpg",
  "img/spots/jiulong-bi.jpg",
  "img/spots/kunning-gong-s.jpg",
  "img/spots/kunning-gong.jpg",
  "img/spots/neijinshui-he-s.jpg",
  "img/spots/neijinshui-he.jpg",
  "img/spots/qianlong-huayuan-s.jpg",
  "img/spots/qianlong-huayuan.jpg",
  "img/spots/qianqing-gong-s.jpg",
  "img/spots/qianqing-gong.jpg",
  "img/spots/qianqing-men-s.jpg",
  "img/spots/qianqing-men.jpg",
  "img/spots/shenwu-men-s.jpg",
  "img/spots/shenwu-men.jpg",
  "img/spots/taihe-dian-s.jpg",
  "img/spots/taihe-dian.jpg",
  "img/spots/taihe-men-s.jpg",
  "img/spots/taihe-men.jpg",
  "img/spots/taiji-dian-s.jpg",
  "img/spots/taiji-dian.jpg",
  "img/spots/wenhua-dian-s.jpg",
  "img/spots/wenhua-dian.jpg",
  "img/spots/wu-men-s.jpg",
  "img/spots/wu-men.jpg",
  "img/spots/wuying-dian-s.jpg",
  "img/spots/wuying-dian.jpg",
  "img/spots/xihua-men-s.jpg",
  "img/spots/xihua-men.jpg",
  "img/spots/yangxin-dian-s.jpg",
  "img/spots/yangxin-dian.jpg",
  "img/spots/yanxi-gong-s.jpg",
  "img/spots/yanxi-gong.jpg",
  "img/spots/yikun-gong-s.jpg",
  "img/spots/yikun-gong.jpg",
  "img/spots/yonghe-gong-s.jpg",
  "img/spots/yonghe-gong.jpg",
  "img/spots/yongshou-gong-s.jpg",
  "img/spots/yongshou-gong.jpg",
  "img/spots/yu-huayuan-s.jpg",
  "img/spots/yu-huayuan.jpg",
  "img/spots/zhenfei-jing-s.jpg",
  "img/spots/zhenfei-jing.jpg",
  "img/spots/zhongcui-gong-s.jpg",
  "img/spots/zhongcui-gong.jpg",
  "img/spots/zhonghe-dian-s.jpg",
  "img/spots/zhonghe-dian.jpg",
  "index.html",
  "js/app.js",
  "js/data.js",
  "js/geo.js",
  "js/icons-init.js",
  "js/map.js",
  "js/sheet.js",
  "js/speech.js",
  "js/store.js",
  "js/ui.js",
  "manifest.webmanifest",
  "vendor/leaflet/leaflet.css",
  "vendor/leaflet/leaflet.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(PRECACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(ID + "-pre-") && key !== PRECACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

async function trimTiles() {
  const cache = await caches.open(TILES);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // OpenStreetMap 在线图块：先用缓存，同时后台更新（看过的区域离线也能看）
  if (url.hostname === "tile.openstreetmap.org") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(TILES);
        const hit = await cache.match(req);
        const net = fetch(req)
          .then((res) => {
            if (res.ok) {
              cache.put(req, res.clone()).then(trimTiles);
            }
            return res;
          })
          .catch(() => null);
        return hit || (await net) || Response.error();
      })(),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // 页面导航：离线时直接给应用壳
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PRECACHE);
        try {
          const net = await fetch(req);
          return net;
        } catch {
          return (await cache.match("index.html", { ignoreSearch: true })) || Response.error();
        }
      })(),
    );
    return;
  }

  // 其余自家资源：缓存优先（版本变了整套更新）
  event.respondWith(
    (async () => {
      const cache = await caches.open(PRECACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch {
        return Response.error();
      }
    })(),
  );
});
