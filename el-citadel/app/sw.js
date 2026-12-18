const C='ec-app-v21';
const CORE=['index.html','agenda.html','boeken.html','lessen.html','nieuws.html','galerij.html','social.html','teambuilding.html','trainers.html','js/trainers.js?v=2','meer.html','cantina.html','event.html','artikel.html','privacy.html','css/app.css?v=5','js/app.js?v=15','js/content.js?v=7','js/events-snapshot.js?v=4','js/config.js?v=5','js/backend.js?v=5','img/logo.svg'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(CORE)).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))));self.clients.claim()});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 e.respondWith(fetch(e.request).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:false}).then(m=>m||caches.match(e.request,{ignoreSearch:true}))))});
