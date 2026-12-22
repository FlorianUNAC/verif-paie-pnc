/* Vérif'Paie PNC · fonctionnement hors connexion (réseau d'abord, copie locale en secours) */
const CACHE = "verifpaie-v23";
const FICHIERS = ["./", "index.html", "css/style.css", "js/calc.js", "js/import-pdf.js", "js/import-af.js", "js/rapport-pdf.js", "js/app.js", "vendor/jspdf.umd.min.js", "vendor/jspdf.plugin.autotable.min.js",
  "vendor/pdf.min.js", "vendor/pdf.worker.min.js", "polices/x1.woff2", "polices/x2.woff2",
  "polices/x-complement-regular.woff2", "polices/x-complement-bold.woff2", "img/logo-unac-blanc.png",
  "img/logo-unac-couleur.png", "img/fond.jpg", "img/pieces.svg", "img/reclamation.svg", "img/factures.svg", "img/calendrier.svg", "img/avis.svg",
  "img/verifpaie-blanc.svg", "img/verifpaie-couleur.svg", "js/titres-pdf.js", "js/import-image.js", "polices/pdf-r.ttf", "polices/pdf-b.ttf",
  "icons/favicon.png", "icons/icon-192.png", "manifest.webmanifest"];

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then(r => {
    if (r.ok) { const copie = r.clone(); caches.open(CACHE).then(c => c.put(req, copie)); }
    return r;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
});
