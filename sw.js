const prefix='logan-'+self.registration.scope+'-';
const version=prefix+'v2';
const files=['./','./index.html','./style.css','./app.js','./manifest.webmanifest',
  ...['dm.ttf','fra.ttf','apple-touch-icon.png','icon-192.png','icon-512.png'].map(s=>'./assets/'+s)];
self.addEventListener('install',event=>event.waitUntil(caches.open(version).then(c=>c.addAll(files.map(path=>new Request(path,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==version)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||!event.request.url.startsWith(self.registration.scope))return;
  event.respondWith((async()=>{
    const c=await caches.open(version);
    const hit=await c.match(event.request,{ignoreSearch:true});
    if(hit)return hit;
    try{return await fetch(event.request)}catch{
      return event.request.mode==='navigate'?c.match('./index.html'):Response.error();
    }
  })());
});
