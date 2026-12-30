/* Nerocar — Web Push do iPhone. Sem cache de páginas ou de credenciais. */
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let data={};try{data=event.data?.json()||{};}catch{}
 const app=data.app==='motorista'?'motorista':data.app==='passageiro'?'passageiro':self.registration.scope.includes('/motorista.html')?'motorista':'passageiro';
 const page=app==='motorista'?'/motorista.html':'/cliente.html';
 const icon=app==='motorista'?'/nerocar-motorista-icon.png':'/nerocar-passageiro-icon.png';
 const title=String(data.title||'Nerocar').slice(0,120);
 const body=String(data.body||'Você recebeu uma atualização. Abra o aplicativo.').slice(0,400);
 const options={body,icon,data:{page,event:String(data.event||'')},tag:String(data.tag||'nerocar-'+Date.now()).slice(0,100),silent:false};
 event.waitUntil(self.registration.showNotification(title,options));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const path=event.notification.data?.page==='/motorista.html'?'/motorista.html':'/cliente.html';
 const url=new URL(path,self.location.origin);
 event.waitUntil((async()=>{
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of clients){if(new URL(client.url).origin===url.origin&&new URL(client.url).pathname===path){await client.focus();return;}}
  await self.clients.openWindow(url.href);
 })());
});