const CACHE='humayun-erp-shell-v5';
const BASE=self.registration.scope;
const ASSETS=['','index.html','src/styles.css','src/modern.css','src/app.js','manifest.webmanifest','icon-192.png','icon-512.png'].map(p=>new URL(p,BASE).toString());
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('humayun-erp-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;e.respondWith(fetch(e.request).then(r=>{if(r.ok&&u.pathname.startsWith(new URL(BASE).pathname)){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match(new URL('index.html',BASE).toString()))))});
