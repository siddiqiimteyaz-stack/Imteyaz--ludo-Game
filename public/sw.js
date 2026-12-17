const CACHE_NAME = "imteyaz-ludo-offline-v3";
const FONT_CACHE = "imteyaz-ludo-fonts-v1";

const CORE_ASSETS = [
  "/",
  "/index.html",
  "/style.css",
  "/game.js",
  "/manifest.webmanifest",
  "/icon.svg",
  "/pwa-192x192.png",
  "/pwa-512x512.png",
  "/pwa-maskable-512x512.png",
  "/apple-touch-icon.png"
];

const SPRITE_ASSETS = [
  "/blue_daudna.png",
  "/blue_daudna_back_6f.png",
  "/blue_daudna_front_6f.png",
  "/blue_daudna_left_6f.png",
  "/blue_daudna_right_6f.png",
  "/blue_gussa.png",
  "/blue_jeet.png",
  "/blue_khushi.png",
  "/blue_khushi_front_6f.png",
  "/blue_ladkhadana.png",
  "/blue_udaas.png",
  "/green_daudna.png",
  "/green_daudna_back_6f.png",
  "/green_daudna_front_6f.png",
  "/green_daudna_left_6f.png",
  "/green_daudna_right_6f.png",
  "/green_gussa.png",
  "/green_jeet.png",
  "/green_khushi.png",
  "/green_khushi_front_6f.png",
  "/green_ladkhadana.png",
  "/green_udaas.png",
  "/red_daudna.png",
  "/red_daudna_back_6f.png",
  "/red_daudna_front_6f.png",
  "/red_daudna_left_6f.png",
  "/red_daudna_right_6f.png",
  "/red_gussa.png",
  "/red_jeet.png",
  "/red_khushi.png",
  "/red_khushi_front_6f.png",
  "/red_ladkhadana.png",
  "/red_udaas.png",
  "/yellow_daudna.png",
  "/yellow_daudna_back_6f.png",
  "/yellow_daudna_front_6f.png",
  "/yellow_daudna_left_6f.png",
  "/yellow_daudna_right_6f.png",
  "/yellow_gussa.png",
  "/yellow_jeet.png",
  "/yellow_khushi.png",
  "/yellow_khushi_front_6f.png",
  "/yellow_ladkhadana.png",
  "/yellow_udaas.png"
];

// Create a clean non-redirected Response so browser navigation never fails on cached redirects
async function toCleanResponse(res) {
  if (!res || !res.redirected) return res;
  const buf = await res.arrayBuffer();
  return new Response(buf, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers
  });
}

async function precacheUrl(cache, url) {
  try {
    const res = await fetch(url, { cache: "reload" });
    if (res && res.ok) {
      const clean = await toCleanResponse(res);
      await cache.put(url, clean);
    }
  } catch (e) {
    // Individual non-fatal miss
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(CORE_ASSETS.map((url) => precacheUrl(cache, url)));
      await Promise.allSettled(SPRITE_ASSETS.map((url) => precacheUrl(cache, url)));
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== FONT_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

function fetchWithTimeout(request, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // 1. Google Fonts: Cache-First with silent offline fallback
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && res.status === 200) cache.put(req, res.clone());
          return res;
        } catch (e) {
          return new Response("", { status: 200, headers: { "Content-Type": "text/css" } });
        }
      })
    );
    return;
  }

  // Only handle same-origin requests below
  if (url.origin !== self.location.origin) return;

  // 2. HTML Document Navigation: Fast Network (1.5s timeout) -> Immediate Offline App Shell Fallback
  if (req.mode === "navigate" || req.destination === "document") {
    event.respondWith(
      (async () => {
        try {
          const netRes = await fetchWithTimeout(req, 1500);
          if (netRes && netRes.ok) {
            const clean = await toCleanResponse(netRes.clone());
            const cache = await caches.open(CACHE_NAME);
            cache.put("/index.html", clean.clone());
            cache.put("/", clean);
            return netRes;
          }
        } catch (e) {
          // Offline or slow connection -> serve cached app shell immediately
        }

        const cache = await caches.open(CACHE_NAME);
        return (
          (await cache.match("/index.html")) ||
          (await cache.match("/")) ||
          (await cache.match(req, { ignoreSearch: true })) ||
          Response.error()
        );
      })()
    );
    return;
  }

  // 3. Static App Assets (JS, CSS, PNGs, Icons, Manifest): Cache-First + Background Update
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const networkFetch = fetch(req)
        .then(async (res) => {
          if (res && res.ok) {
            const clean = await toCleanResponse(res.clone());
            cache.put(req, clean);
          }
          return res;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkFetch);
        return cached;
      }

      const netRes = await networkFetch;
      return netRes || Response.error();
    })
  );
});
