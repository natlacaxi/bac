// réseau d'abord : les mises à jour arrivent tout de suite
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!e.request.url.startsWith(location.origin))return;
e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open('pb2').then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request)))});
