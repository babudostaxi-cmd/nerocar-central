/* Nerocar — integração web com a folha de compartilhamento do iPhone.
 * A localização trafega no fragmento (não na query do servidor).
 * Não solicita corrida, não envia repasse, não lê GPS nem persiste a localização.
 */
(function(root,factory){
 const share=factory();
 if(typeof module==='object'&&module.exports)module.exports=share;
 else {root.NerocarLocalizacaoWeb=share;share.init(root);}
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const MAX=2200, pairRE=/^\(?\s*([+-]?\d{1,3}(?:\.\d+)?)\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)\s*\)?(?:\s*\([^)]*\))?$/;
 const trimmed=x=>String(x??'').trim();
 function coords(x){
  const m=trimmed(x).match(pairRE);
  if(!m)return null;
  const lat=Number(m[1]),lon=Number(m[2]);
  return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180?{kind:'coords',lat,lon}:null;
 }
 function address(x){
  x=trimmed(x);
  return x.length>=3&&x.length<=220&&!pairRE.test(x)&&!/[:][/][/]|^\w+:|[<>\u0000-\u001f]|\b(?:www\.|https?\b)/i.test(x)&&/[\p{L}]/u.test(x)?{kind:'query',query:x}:null;
 }
 function parseValue(x){return coords(x)||address(x)}
 function decode(x){try{return decodeURIComponent(x)}catch(_){return ''}}
 function allowed(u){
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port)return '';
  const h=u.hostname,p=u.pathname;
  if(h==='maps.app.goo.gl'&&p.length>1||h==='goo.gl'&&/^\/maps\//.test(p))return 'short';
  if((/^maps\.google\.com(?:\.br)?$/.test(h)&&(p==='/'||/^\/maps(?:\/|$)/.test(p)))||(/^(?:www\.)?google\.com(?:\.br)?$/.test(h)&&/^\/maps(?:\/|$)/.test(p)))return 'google';
  if(/^(?:www\.|ul\.)?waze\.com$/.test(h)&&(/^\/(?:ul|live-map)(?:\/|$)/.test(p)||h==='ul.waze.com'&&p==='/'))return 'waze';
  if(h==='maps.apple.com')return 'apple';
  return '';
 }
 function fromURL(s){
  let u;
  try{u=new URL(s)}catch(_){return null}
  const q=u.searchParams, get=k=>trimmed(q.get(k));
  if(u.protocol==='geo:'){
   const value=get('q');if(value)return parseValue(value);
   const c=coords(decode(u.pathname).split(';')[0]);return c&&(c.lat!==0||c.lon!==0)?c:null;
  }
  if(u.protocol==='waze:')return coords(get('ll'));
  const type=allowed(u);
  if(!type)return null;
  u.protocol='https:';
  if(type==='short')return {kind:'short',url:u.href};
  if(type==='apple'){
   const destination=get('destination')||get('daddr');
   if(destination)return parseValue(destination);
   const point=get('coordinate')||get('ll');
   if(point)return coords(point);
   return parseValue(get('address')||get('q')||get('query'));
  }
  if(type==='waze')return coords(get('ll'))||parseValue(get('q'));
  const explicit=get('destination')||get('daddr');
  if(explicit)return parseValue(explicit);
  const path=decode(u.pathname);
  const pin=path.startsWith('/maps/place/')&&path.match(/!3d([+-]?\d+(?:\.\d+)?)!4d([+-]?\d+(?:\.\d+)?)/);
  if(pin)return coords(pin[1]+','+pin[2]);
  const query=get('query')||get('q');
  if(query)return parseValue(query);
  const place=path.match(/^\/maps\/(?:place|search)\/([^/]+)/);
  if(place)return parseValue(place[1].replace(/\+/g,' '));
  if(path==='/'||path==='/maps'||path==='/maps/')return coords(get('ll'));
  return null; // Não confundir o centro do mapa (@lat,lon) com um destino.
 }
 function parse(raw){
  const v=trimmed(raw);
  if(!v||v.length>MAX)return null;
  const direct=coords(v);
  if(direct)return direct;
  if(pairRE.test(v))return null;
  const urls=v.match(/(?:https?:\/\/|geo:|waze:\/\/)[^\s<>"']+/gi)||[];
  for(const s of urls){const result=fromURL(s.replace(/[.,;!?]+$/,''));if(result)return result}
  if(urls.length)return null;
  return address(v);
 }
 function driverValue(p){
  if(!p)return '';
  if(p.kind==='coords')return p.lat+','+p.lon;
  if(p.kind==='query')return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.query);
  if(p.kind==='short')return p.url;
  return '';
 }
 function extract(hash){
  if(!String(hash).startsWith('#nr_local='))return null;
  const params=new URLSearchParams(hash.slice(1));
  if([...params.keys()].length!==1)return null;
  const value=params.get('nr_local');
  return typeof value==='string'&&value.length<=MAX?value:'';
 }
 function destination(path,raw){return path+'#nr_local='+encodeURIComponent(raw)}
 function init(w){
  const d=w.document;
  function start(){
   const gateway=d.getElementById('nrShareGateway');
   const initial=extract(w.location.hash);
   if(gateway){const input=d.getElementById('nrShareInput'),status=d.getElementById('nrShareStatus');
    if(initial!==null)input.value=initial;
    // The URL is removed once the payload is in the editable field.
    if(initial!==null)w.history.replaceState(w.history.state,'',w.location.pathname+w.location.search);
    function go(e,mode){
     e.preventDefault();const raw=input.value.trim(),p=parse(raw);
     if(!p){status.textContent='Não identifiquei uma localização. Cole o link de um mapa ou as coordenadas do endereço.';input.focus();return;}
     if(mode==='passenger'&&p.kind==='short'){
      status.textContent='Este link está encurtado. No atalho do iPhone, adicione a ação Expandir URL, ou abra o local no mapa e compartilhe o endereço completo.';return;
     }
     w.location.assign(destination(mode==='passenger'?'cliente.html':'motorista.html',raw));
    }
    d.getElementById('nrSharePassenger').addEventListener('click',e=>go(e,'passenger'));
    d.getElementById('nrShareDriver').addEventListener('click',e=>go(e,'driver'));
    input.addEventListener('input',()=>{status.textContent=''});
    return;
   }
   if(initial===null)return;
   // Supabase hashes (recovery/access_token) are never consumed.
   w.history.replaceState(w.history.state,'',w.location.pathname+w.location.search);
   const passenger=!!d.getElementById('destinoRota');
   const driver=!!d.getElementById('nrRepLocal');
   if(!passenger&&!driver)return;
   let p=parse(initial),timer=null,started=Date.now(),replace=false,job=id(),stopped=false;
   const banner=d.createElement('aside');
   banner.setAttribute('role','status');
   banner.style.cssText='position:fixed;top:max(12px,env(safe-area-inset-top));left:12px;right:12px;max-width:480px;margin:auto;z-index:99999;background:#202126;color:#fff;border:1px solid #d6aa25;border-radius:15px;padding:12px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px #0009';
   const title=d.createElement('strong');title.textContent='Localização compartilhada';
   const msg=d.createElement('p');msg.style.margin='6px 0 10px';
   const actions=d.createElement('div');actions.style.cssText='display:flex;gap:8px';
   const accept=d.createElement('button');accept.type='button';accept.textContent='Tentar novamente';accept.style.cssText='flex:1;background:#ffd000;color:#111318;border:0;border-radius:10px;padding:9px;font-weight:750';
   const cancel=d.createElement('button');cancel.type='button';cancel.textContent='Descartar';cancel.style.cssText='flex:1;background:#34363b;color:white;border:1px solid #53565e;border-radius:10px;padding:9px;font-weight:750';
   actions.append(accept,cancel);banner.append(title,msg,actions);d.body.append(banner);
   function id(){return 'web-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12)}
   function clear(){if(timer!==null)w.clearTimeout(timer);timer=null}
   function close(){stopped=true;clear();p=null;banner.remove()}
   function set(text,button='Tentar novamente',retry=true){msg.textContent=text;accept.textContent=button;accept.hidden=!retry}
   function wait(text){set(text);if(Date.now()-started<180000)timer=w.setTimeout(tick,600)}
   function tick(){
    clear();if(stopped)return;
    if(!p){set('Localização inválida. Volte ao mapa e compartilhe o endereço novamente.','',false);return}
    if(passenger&&p.kind==='short'){set('O link precisa ser expandido no Atalhos ou compartilhado novamente a partir do mapa.','',false);return}
    let result='wait';
    try{
     if(passenger&&w.nrReceberDestinoCompartilhado)result=w.nrReceberDestinoCompartilhado(job,p,replace);
     if(driver&&w.nrReceberRepasseCompartilhado)result=w.nrReceberRepasseCompartilhado(driverValue(p),replace);
    }catch(_){set('Não foi possível preencher agora. Tente novamente.');return}
    if(result==='ok'||result==='search'){close();return}
    if(result==='loading'){wait('Identificando o endereço no mapa…');return}
    if(result==='draft'){replace=false;set('Você já tem uma localização preenchida. Substituir por esta?','Substituir');return}
    if(result==='invalid'){set('Localização não reconhecida. Compartilhe outro endereço.','',false);return}
    if(result==='cancelled'){set('A importação foi interrompida. Toque em Tentar novamente.');return}
    if(result==='wait')wait('Entre na sua conta e volte à tela inicial para importar. Uma corrida em andamento não será interrompida.');
   }
   accept.onclick=()=>{if(stopped)return;replace=accept.textContent==='Substituir';if(!replace){w.nrCancelarDestinoCompartilhado?.(job);job=id()}started=Date.now();tick()};
   cancel.onclick=()=>{w.nrCancelarDestinoCompartilhado?.(job);close()};
   tick();
  }
  if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',start,{once:true});else start();
 }
 return {parse,fromURL,driverValue,extract,destination,init};
});
