const CACHE='study-frog-web-v11';
const FILES=['./','./index.html','./web/styles.css','./web/app.js','./web/pwa-studio.mjs','./web/pwa-media.mjs','./web/science.mjs','./web/storage.mjs','./web/canvas.mjs','./web/projects.mjs','./web/explorer.mjs','./web/theme.mjs','./web/local-engine/ui.js','./web/local-engine/learning.js','./manifest.webmanifest','./content/study-catalog.json','./branding/studyfrog-icon-192.png','./branding/studyfrog-icon-512.png'];
const STATIC=new Set(FILES.map(path=>new URL(path,self.location.href).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('study-frog-web-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
// Never cache prompts, OCR, health, job history, generated images or videos.
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);url.hash='';
 if(event.request.method!=='GET'||!STATIC.has(url.href))return;
 const fresh=()=>fetch(event.request).then(response=>{
  if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(url.href,copy)));}
  return response;
 }).catch(()=>caches.match(url.href));
 // The installed app shell belongs to this worker version; open it from cache
 // even before iOS/Chrome has established connectivity. Hash views share it.
 event.respondWith(event.request.mode==='navigate'?caches.match(url.href).then(cached=>cached||fresh()):fresh());
});
