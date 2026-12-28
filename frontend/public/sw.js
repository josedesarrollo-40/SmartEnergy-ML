/* Service Worker de SmartEnergy ML.
 *
 * Política de caché (deliberadamente mínima):
 *  - SÍ se cachea: recursos estáticos públicos y con hash (/_next/static),
 *    íconos y la página /offline.html (sin datos del usuario).
 *  - NO se cachea: respuestas de la API (otro origen), HTML de las páginas,
 *    ni nada que no sea GET. Esas peticiones ni se interceptan: van directo a
 *    la red, así que nunca hay datos privados ni desactualizados en Cache Storage.
 *  - Sin conexión, solo las navegaciones muestran /offline.html.
 *
 * Actualización controlada: la versión nueva queda en espera ("waiting") y solo
 * se activa cuando el usuario lo acepta (mensaje SKIP_WAITING).
 * Si cambias este archivo u offline.html, sube VERSION.
 */
const VERSION = "v1";
const STATIC_CACHE = `smartenergy-static-${VERSION}`;
const PRECACHE = ["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("smartenergy-") && k !== STATIC_CACHE)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Solo el mismo origen. La API vive en otro origen y no se toca.
  if (url.origin !== self.location.origin) return;

  // Navegaciones: siempre red; sin conexión, página offline genérica.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => {
        const cached = await caches.match("/offline.html");
        return cached || Response.error();
      }),
    );
    return;
  }

  // Assets inmutables con hash: cache-first.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Íconos: stale-while-revalidate.
  if (url.pathname.startsWith("/icons/") || url.pathname === "/icon.svg") {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        const net = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => hit);
        return hit || net;
      }),
    );
  }
  // Cualquier otra cosa: sin intervención.
});
