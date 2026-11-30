const scope = self.registration.scope;
const cachePrefix = 'ticket-album:' + scope + ':';
const cacheName = cachePrefix + 'v23';
const appFiles = ['./','import.js','places.js','creative.js','pwa.js','sync.js','sync-config.js','manifest.webmanifest','icon-192.png','icon-512.png'];
const paths = new Set(appFiles.map(file => new URL(file,scope).pathname));
const shell = scope;

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(appFiles.map(file=>new Request(new URL(file,scope),{cache:'reload'})));
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const names=await caches.keys();
  await Promise.all(names.filter(name=>name.startsWith(cachePrefix)&&name!==cacheName).map(name=>caches.delete(name)));
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(scope))return;
 const navigation=request.mode==='navigate'&&(url.pathname===new URL(scope).pathname||url.pathname===new URL('index.html',scope).pathname);
 if(!navigation&&!paths.has(url.pathname))return;
 if(navigation){
  event.respondWith((async()=>{
   try{
    const fresh=await fetch(request);
    if(fresh.ok||fresh.status<500)return fresh;
   }catch{}
   try{
    const cached=await (await caches.open(cacheName)).match(shell);
    if(cached&&!cached.redirected)return cached;
   }catch{}
   return new Response('暫時無法連線。請連上網路後再重新整理旅途票簿。',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  })());
  return;
 }
 event.respondWith((async()=>{
  try{
   const stored=await (await caches.open(cacheName)).match(new URL(url.pathname,url.origin).href);
   if(stored)return stored;
  }catch{}
  return fetch(request);
 })());
});


