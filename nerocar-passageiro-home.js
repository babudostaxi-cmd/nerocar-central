(()=> {
'use strict';
const $=id=>document.getElementById(id),area=$('areaPassageiro'),form=$('conteudoSolicitacao'),request=$('telaSolicitacao'),ride=$('telaCorrida'),payment=$('telaPagamento');
if(!area||!form||!request||!ride||!payment)return;
const header=area.querySelector('.passageiro-topbar'),drawer=$('nrHomeDrawer'),menu=$('nrHomeMenuOpen'),status=$('nrHomeMapStatus'),locate=$('nrHomeLocate'),games=$('nrGamesAtalho');
const home=()=>!area.classList.contains('escondido')&&!request.classList.contains('escondido')&&ride.classList.contains('escondido')&&payment.classList.contains('escondido')&&form.hidden;
let map=null,mapJob=null,marker=null,account=null,epoch=0,gpsAccount=null,gpsBusy=false;
let mapState='idle',gpsState='idle',gpsFailure=null,lastPoint=null;
const styles=[{elementType:'geometry',stylers:[{color:'#e8e5dc'}]},{elementType:'labels.text.fill',stylers:[{color:'#555652'}]},{elementType:'labels.text.stroke',stylers:[{color:'#f7f5ed'}]},{featureType:'poi',elementType:'geometry',stylers:[{color:'#dedcd2'}]},{featureType:'road',elementType:'geometry',stylers:[{color:'#ffffff'}]},{featureType:'road.arterial',elementType:'geometry',stylers:[{color:'#fff1c9'}]},{featureType:'water',elementType:'geometry',stylers:[{color:'#becdcf'}]}];
function renderStatus(){
 if(!home())return;
 const gps=gpsState==='ready'?(lastPoint.accuracy>40?'Localização aproximada':'GPS localizado'):gpsState==='loading'?'Localizando você…':gpsState==='error'?(Number(gpsFailure?.code)===1?'GPS: permita a localização':Number(gpsFailure?.code)===4?'GPS: sinal pouco preciso':'GPS indisponível • tente novamente'):'';
 const maps=mapState==='auth'?'Google Maps não autorizado':mapState==='error'?'Mapa indisponível • tente novamente':mapState==='loading'?'Carregando mapa…':'';
 status.textContent=[maps,gps].filter(Boolean).join(' · ')||'Carregando mapa…';
}
function initMap(){
 if(nrGoogleAuthFailed)return Promise.reject(Error('Google Maps não autorizado.'));
 if(map)return Promise.resolve(map);
 if(!mapJob)mapJob=nrMapCreate('nrHomeMap',[-16.406,-49.222],14).then(m=>{
  if(nrGoogleAuthFailed)throw Error('Google Maps não autorizado.');
  map=m;m.setOptions({styles,zoomControl:false,clickableIcons:false,gestureHandling:'greedy'});return m;
 }).catch(e=>{mapJob=null;throw e;});
 return mapJob;
}
function showPoint(){
 if(!map||mapState!=='ready'||gpsState!=='ready'||!lastPoint||!home())return;
 try{
  const point={lat:lastPoint.lat,lng:lastPoint.lon};
  if(marker)marker.setMap(null);
  marker=new google.maps.Marker({map,position:point,title:'Sua localização',icon:{path:google.maps.SymbolPath.CIRCLE,scale:9,fillColor:'#f0b735',fillOpacity:1,strokeColor:'#17181c',strokeWeight:3}});
  map.setCenter(point);map.setZoom(16);
 }catch(e){mapState=nrGoogleAuthFailed?'auth':'error';renderStatus();}
}
window.addEventListener('nerocar:mapauthfailure',()=>{
 mapState='auth';renderStatus();
});
async function position(force=false){
 if(!home()||gpsBusy)return;
 const uid=usuarioAtual?.id;if(!uid)return;
 gpsBusy=true;locate.disabled=true;gpsState='loading';gpsFailure=null;
 mapState=nrGoogleAuthFailed?'auth':map?'ready':'loading';renderStatus();
 const ticket=epoch,valid=()=>ticket===epoch&&home()&&usuarioAtual?.id===uid;
 const mapTask=initMap().then(()=>{
  if(!valid())return;
  mapState=nrGoogleAuthFailed?'auth':'ready';renderStatus();showPoint();
 }).catch(()=>{
  if(valid()){mapState=nrGoogleAuthFailed?'auth':'error';renderStatus();}
 });
 const gpsTask=Promise.resolve().then(()=>window.nrHomeGPS(force)).then(p=>{
  if(!valid())return;
  lastPoint=p;gpsState='ready';gpsAccount=uid;renderStatus();showPoint();
 }).catch(e=>{
  if(valid()){gpsFailure=e;gpsState='error';renderStatus();}
 });
 try{await Promise.allSettled([mapTask,gpsTask]);}
 finally{gpsBusy=false;locate.disabled=false;if(home()&&!valid())sync();}
}
function close(){
 if(drawer.open)drawer.close();
 drawer.hidden=true;
 menu.setAttribute('aria-expanded','false');
}
function openDrawer(){
 if(!home()||document.body.classList.contains('nr-startup-loading'))return false;
 if(drawer.open)return true;
 const push=$('nrPushClienteEstado');
 if(push&&push.parentNode!==drawer)drawer.append(push);
 drawer.hidden=false;
 try{drawer.showModal();menu.setAttribute('aria-expanded','true');return true;}
 catch(e){drawer.hidden=true;menu.setAttribute('aria-expanded','false');console.warn('Nerocar: não foi possível abrir o menu.',e);return false;}
}
function sync(){
 const active=home(),uid=active?usuarioAtual?.id:null;
 if(account!==uid){account=uid;epoch++;gpsAccount=null;gpsState='idle';gpsFailure=null;lastPoint=null;if(marker){marker.setMap(null);marker=null}}
 area.classList.toggle('nr-home-mode',active);
 if(!active){close();return;}
 const user=$('nomeUsuarioBarra').textContent.trim().split(/\s+/)[0]||'passageiro';$('nrHomeFirstName').textContent=user;
 if(uid&&gpsAccount!==uid&&!gpsBusy){gpsAccount=uid;position();}else renderStatus();
}
const profile=$('nrPerfilPassageiro'),nav=area.querySelector('.nr2-nav'),shared=$('areaCompartilhaCliente'),ref=$('nrIndique'),logout=header.querySelector('.nerocar-logout');
drawer.append(profile,nav,$('nrBloqueiosAbrir'),ref,games,shared);
const exit=logout.cloneNode(true);exit.removeAttribute('onclick');exit.textContent='Sair da minha conta';exit.onclick=()=>{close();logout.click()};drawer.append(exit);
close();
menu.onclick=openDrawer;
$('nrHomeMenuClose').onclick=close;
drawer.addEventListener('cancel',e=>{e.preventDefault();close()});
drawer.addEventListener('close',()=>{if(drawer.open)return;drawer.hidden=true;menu.setAttribute('aria-expanded','false');if(home()&&!document.querySelector('dialog[open]'))menu.focus({preventScroll:true})});
drawer.addEventListener('click',e=>{if(e.target===drawer){const b=drawer.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()}});
locate.onclick=()=>position(true);
const fav=$('nrFavAbrir'),wa=$('nrGrupoClientesAtalho');
for(const button of [fav,wa,games])button.addEventListener('click',close,true);
$('nrHomeFavorite').onclick=()=>fav.click();$('nrHomeGames').onclick=()=>games.click();
$('nrHomeShared').onclick=()=>{if(!openDrawer())return;if($('conteudoCompartilhaCliente').hidden)$('btnToggleCompartilhaCliente').click();shared.scrollIntoView({block:'nearest'})};
function updateGames(){const b=$('nrHomeGames');b.hidden=games.hidden;b.disabled=games.disabled}
new MutationObserver(updateGames).observe(games,{attributes:true,attributeFilter:['hidden','disabled']});updateGames();
const observer=new MutationObserver(sync);
for(const el of [area,request,ride,payment,form])observer.observe(el,{attributes:true,attributeFilter:['class','hidden']});
new MutationObserver(sync).observe($('nomeUsuarioBarra'),{childList:true,characterData:true,subtree:true});
area.classList.add('nr-home-ready');sync();
})();
