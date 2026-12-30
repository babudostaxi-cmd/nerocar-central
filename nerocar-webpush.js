/* Nerocar — inscrição Web Push iOS isolada dos tokens do APK Android. */
(()=>{
'use strict';
const KEY='BM8ulP_TMJsX8EzgLcFDQWaPYLjKeP8P4lwqYJE_LGe9HJ-gE-kAH4vMpSy3jAx0D7HfTD9LrSrASSwZSlE3n2Y';
const isIOS=()=>/iPad|iPhone|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const installed=()=>navigator.standalone===true||window.matchMedia?.('(display-mode: standalone)').matches===true;
const supported=()=>isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const keyBytes=()=>Uint8Array.from(atob(KEY.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
const cleanKey=x=>String(x||'').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const limit=(promise,ms)=>Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(Error('Tempo esgotado')),ms))]);
window.nrWebPushInit=function({db,app,menuId,rootId,isReady}){
 if(!isIOS()||window.nrWebPushInitialized)return;
 window.nrWebPushInitialized=true;
 document.body.classList.add('nr-ios-webpush');
 const menu=document.getElementById(menuId),root=document.getElementById(rootId);
 if(!menu||!root)return;
 const style=document.createElement('style');style.textContent='.nr-ios-webpush #nrPushOficialEstado,.nr-ios-webpush #nrPushClienteEstado{display:none!important}#nrWebPushCard[hidden],#nrWebPushCard [hidden],#nrWebPushPrompt[hidden]{display:none!important}#nrWebPushCard{box-sizing:border-box;padding:13px;margin:12px 0;border:1px solid #80692e;border-radius:16px;background:#24231c;color:#fff;text-align:left}#nrWebPushCard strong{display:block;color:#ffda70;font-size:15px;margin-bottom:5px}#nrWebPushCard p,#nrWebPushPrompt p{font-size:13px;line-height:1.45;color:#e0ddd5;margin:7px 0 10px}#nrWebPushCard button,#nrWebPushPrompt button{width:100%;min-height:42px;margin:5px 0 0!important;padding:10px 9px!important;border-radius:11px!important;background:#ffd000!important;color:#16140c!important;border:1px solid #ffd000!important;font:800 13px system-ui;text-align:center;box-shadow:none!important}#nrWebPushCard button[data-secondary],#nrWebPushPrompt button[data-secondary]{background:#2b2d31!important;color:#ffdb72!important;border:1px solid #6d603d!important}#nrWebPushCard button:disabled,#nrWebPushPrompt button:disabled{opacity:.5}#nrWebPushPrompt{position:fixed;z-index:9990;bottom:max(12px,env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);width:min(calc(100% - 24px),430px);box-sizing:border-box;background:#191b1e;border:1px solid #b08e39;color:#fff;border-radius:17px;padding:14px;box-shadow:0 12px 38px #0009}#nrWebPushPrompt strong{display:block;font-size:16px;color:#ffda70}#nrWebPushPrompt .nr-wp-actions{display:flex;gap:8px}#nrWebPushPrompt .nr-wp-actions button{flex:1}body.modo-corrida #nrWebPushPrompt,body.nr-startup-loading #nrWebPushPrompt,body.nr-rep-map-picking #nrWebPushPrompt,body.nr-rep-aberto #nrWebPushPrompt,body:has(#areaPassageiro:not(.nr-home-mode)) #nrWebPushPrompt,body:has(#nrRepReceber:not(.hidden)) #nrWebPushPrompt{display:none!important}';
 document.head.append(style);
 const card=document.createElement('section');card.id='nrWebPushCard';card.hidden=true;
 card.innerHTML='<strong>🔔 Notificações no iPhone</strong><p id="nrWebPushStatus" role="status" aria-live="polite">Verificando…</p><button type="button" id="nrWebPushEnable">Ativar notificações</button><button type="button" id="nrWebPushTest" data-secondary hidden>Enviar notificação de teste</button><button type="button" id="nrWebPushDisable" data-secondary hidden>Desativar neste aparelho</button>';
 const head=menu.querySelector('.nr-drive-drawerhead,.nr-drawer-head');if(head)head.after(card);else menu.prepend(card);
 const prompt=document.createElement('aside');prompt.id='nrWebPushPrompt';prompt.hidden=true;
 prompt.innerHTML='<strong>🔔 Receba avisos do Nerocar</strong><p>Ative as notificações para receber avisos de corridas'+(app==='motorista'?' e repasses':'')+', mesmo com o aplicativo fechado.</p><div class="nr-wp-actions"><button type="button" id="nrWebPushLater" data-secondary>Agora não</button><button type="button" id="nrWebPushPromptEnable">Ativar</button></div>';
 document.body.append(prompt);
 const $=id=>document.getElementById(id),status=$('nrWebPushStatus'),enable=$('nrWebPushEnable'),test=$('nrWebPushTest'),disable=$('nrWebPushDisable'),promptEnable=$('nrWebPushPromptEnable');
 let reg=null,sub=null,uid=null,registeredFor=null,busy=false,refreshing=false,lastRegistered=0,readyPromise=null,logoutUntil=0,epoch=0,lastPreparedError=0;
 const ready=()=>!root.hidden&&!root.classList.contains('hidden')&&!root.classList.contains('escondido')&&isReady()&&!document.body.classList.contains('nr-startup-loading');
 const optKey=()=> 'nerocar-webpush-disabled:'+app+':'+uid;
 const dismissedKey=()=> 'nerocar-webpush-dismissed:'+app+':'+uid;
 function get(store,key){try{return store.getItem(key);}catch{return null;}}
 function put(store,key,value){try{value===null?store.removeItem(key):store.setItem(key,value);}catch{}}
 const optedOut=()=>!!uid&&get(localStorage,optKey())==='1';
 const isRegistered=()=>!!uid&&registeredFor===uid;
 const canPrompt=()=>ready()&&!!uid&&installed()&&supported()&&!!reg&&!busy&&!isRegistered()&&!optedOut()&&Notification.permission==='default'&&!get(sessionStorage,dismissedKey());
 function draw(message){
  card.hidden=!ready()||!uid;const installedHere=installed(),ok=supported(),registered=isRegistered();
  enable.hidden=registered||!installedHere||!ok||(ok&&Notification.permission==='denied');
  enable.disabled=busy;enable.textContent=reg?'Ativar notificações':'Preparar notificações';
  test.hidden=disable.hidden=!registered;
  test.disabled=disable.disabled=busy;
  prompt.hidden=!canPrompt();promptEnable.disabled=busy||!reg;
  if(card.hidden){prompt.hidden=true;return;}
  if(message){status.textContent=message;return;}
  if(!installedHere){status.textContent='Adicione o Nerocar à tela de início e abra pelo ícone para ativar os avisos.';return;}
  if(!ok){status.textContent='Notificações web indisponíveis. É necessário iOS 16.4 ou mais recente.';return;}
  if(Notification.permission==='denied'){status.textContent='Notificações bloqueadas. Confira os ajustes de notificações do iPhone.';return;}
  if(registered){status.textContent='✓ Notificações ativadas neste iPhone.';return;}
  status.textContent=reg?'Ative os avisos para receber notificações com o aplicativo fechado.':'Preparando notificações…';
 }
 async function prepare(){
  if(reg)return reg;
  if(readyPromise)return readyPromise;
  readyPromise=(async()=>{
   const path=app==='motorista'?'/motorista.html':'/cliente.html';
   const registration=await navigator.serviceWorker.register('/nerocar-webpush-sw.js',{scope:path,updateViaCache:'none'});
   const active=registration.active?registration:await limit(navigator.serviceWorker.ready,10000);
   if(active.scope!==new URL(path,location.origin).href||!active.pushManager)throw Error('Escopo de notificações inválido');
   reg=active;return reg;
  })();
  try{return await readyPromise;}catch(e){readyPromise=null;lastPreparedError=Date.now();throw e;}
 }
 async function save(subscription,user,ticket){
  const j=subscription.toJSON();
  const {data,error}=await db.rpc('nerocar_webpush_registrar',{p_app:app,p_endpoint:j.endpoint,p_p256dh:cleanKey(j.keys?.p256dh),p_auth:cleanKey(j.keys?.auth)});
  if(error||data!==true)throw Error('Não foi possível registrar avisos');
  if(epoch!==ticket||uid!==user)throw Error('Sessão alterada');
  sub=subscription;registeredFor=user;lastRegistered=Date.now();
 }
 async function refresh(){
  if(refreshing||busy||Date.now()<logoutUntil)return;refreshing=true;
  try{
   if(!ready()){card.hidden=true;prompt.hidden=true;return;}
   const {data,error}=await db.auth.getSession();if(error||!data?.session?.user){uid=null;registeredFor=null;draw();return;}
   const user=data.session.user.id;if(uid!==user){uid=user;registeredFor=null;epoch++;lastRegistered=0;}
   const ticket=epoch;draw();
   if(!installed()||!supported())return;
   if(!reg&&Date.now()-lastPreparedError<30000){draw('Não foi possível preparar as notificações. Abra o app novamente para tentar.');return;}
   await prepare();if(epoch!==ticket||uid!==user||!ready())return;
   const present=await reg.pushManager.getSubscription();if(epoch!==ticket||uid!==user)return;
   sub=present;
   if(optedOut()){registeredFor=null;draw('Notificações desativadas neste iPhone. Você pode ativá-las novamente.');return;}
   if(!present){registeredFor=null;draw();return;}
   if(!isRegistered()||Date.now()-lastRegistered>300000)await save(present,user,ticket);
   draw();
  }catch(_){draw('Não foi possível preparar as notificações. Tente novamente.');}
  finally{refreshing=false;}
 }
 async function activate(){
  if(busy||!uid||!ready()||!supported()||!installed())return;
  if(!reg){lastPreparedError=0;void refresh();return;}
  if(Notification.permission==='denied'){draw();return;}
  const user=uid,ticket=epoch;
  busy=true;let message='Não foi possível ativar. Toque em Ativar para tentar novamente.';draw('Aguardando autorização do iPhone…');
  // subscribe() starts directly in the click handler; no preceding await.
  try{
   const subscription=await (sub?Promise.resolve(sub):reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes()}));
   if(uid!==user||epoch!==ticket||!ready()){await subscription.unsubscribe().catch(()=>{});return;}
   sub=subscription;
   await save(subscription,user,ticket);put(localStorage,optKey(),null);put(sessionStorage,dismissedKey(),'1');
   message='✓ Notificações ativadas neste iPhone.';
  }catch(_){registeredFor=null;message=Notification.permission==='denied'?'Notificações bloqueadas. Confira os ajustes do iPhone.':'Não foi possível ativar. Toque em Ativar para tentar novamente.';}
  finally{busy=false;draw(message);}
 }
 async function sendTest(){
  if(!isRegistered()||!sub||busy)return;
  busy=true;draw('Enviando aviso de teste…');
  let message='Não foi possível enviar o teste. Tente novamente.';
  try{const {data,error}=await db.rpc('nerocar_webpush_teste',{p_app:app,p_endpoint:sub.endpoint});message=error||data!==true?'Não foi possível solicitar o teste. Aguarde 15 segundos e tente novamente.':'✓ Teste solicitado. Confira a notificação no iPhone.';}catch{}
  finally{busy=false;draw(message);}
 }
 async function unsubscribe(sessionLogout=false){
  if(!sessionLogout&&busy)return;
  if(sessionLogout){logoutUntil=Date.now()+6000;epoch++;prompt.hidden=true;}
  else{busy=true;if(uid)put(localStorage,optKey(),'1');}
  try{
   const existing=sub||await Promise.race([reg?.pushManager.getSubscription().catch(()=>null)||Promise.resolve(null),wait(400).then(()=>null)]);
   registeredFor=null;sub=null;
   if(existing){
    // Revoke the server binding plus the local Apple subscription before signing out.
    await Promise.race([Promise.allSettled([db.rpc('nerocar_webpush_remover',{p_app:app,p_endpoint:existing.endpoint}),existing.unsubscribe()]),wait(1800)]);
   }
  }finally{
   if(sessionLogout){uid=null;card.hidden=true;prompt.hidden=true;}
   else{busy=false;draw('Notificações desativadas neste iPhone.');}
  }
 }
 enable.onclick=activate;promptEnable.onclick=activate;test.onclick=sendTest;disable.onclick=()=>{void unsubscribe(false);};
 $('nrWebPushLater').onclick=()=>{if(uid)put(sessionStorage,dismissedKey(),'1');prompt.hidden=true;};
 window.nrWebPushLogout=()=>unsubscribe(true);
 db.auth.onAuthStateChange(event=>{
  if(event==='SIGNED_OUT'){epoch++;registeredFor=null;uid=null;prompt.hidden=card.hidden=true;const previous=sub;sub=null;if(previous)void previous.unsubscribe().catch(()=>{});return;}
  if(event==='SIGNED_IN'){logoutUntil=0;registeredFor=null;}
  setTimeout(refresh,0);
 });
 let wasReady=ready();
 const watchReady=()=>{const current=ready();if(!current){card.hidden=prompt.hidden=true;}if(current&&!wasReady)void refresh();wasReady=current;};
 const readinessObserver=new MutationObserver(watchReady);
 readinessObserver.observe(root,{attributes:true,attributeFilter:['class','hidden']});
 readinessObserver.observe(document.body,{attributes:true,attributeFilter:['class']});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
 setInterval(()=>{if(!document.hidden)void refresh();},60000);
 void refresh();
};
})();