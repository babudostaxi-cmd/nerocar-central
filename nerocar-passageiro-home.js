(()=> {
'use strict';
const $=id=>document.getElementById(id),area=$('areaPassageiro'),form=$('conteudoSolicitacao'),request=$('telaSolicitacao'),ride=$('telaCorrida'),payment=$('telaPagamento');
if(!area||!form||!request||!ride||!payment)return;
const header=area.querySelector('.passageiro-topbar'),drawer=$('nrHomeDrawer'),menu=$('nrHomeMenuOpen'),status=$('nrHomeMapStatus'),locate=$('nrHomeLocate'),games=$('nrGamesAtalho');
const home=()=>!area.classList.contains('escondido')&&!request.classList.contains('escondido')&&ride.classList.contains('escondido')&&payment.classList.contains('escondido')&&form.hidden;
let map=null,mapJob=null,marker=null,account=null,epoch=0,gpsAccount=null,gpsBusy=false;
const styles=[{elementType:'geometry',stylers:[{color:'#e8e5dc'}]},{elementType:'labels.text.fill',stylers:[{color:'#555652'}]},{elementType:'labels.text.stroke',stylers:[{color:'#f7f5ed'}]},{featureType:'poi',elementType:'geometry',stylers:[{color:'#dedcd2'}]},{featureType:'road',elementType:'geometry',stylers:[{color:'#ffffff'}]},{featureType:'road.arterial',elementType:'geometry',stylers:[{color:'#fff1c9'}]},{featureType:'water',elementType:'geometry',stylers:[{color:'#becdcf'}]}];
function initMap(){if(map)return Promise.resolve(map);if(!mapJob)mapJob=nrMapCreate('nrHomeMap',[-16.406,-49.222],14).then(m=>{map=m;m.setOptions({styles,zoomControl:false,clickableIcons:false,gestureHandling:'greedy'});return m;}).catch(e=>{mapJob=null;throw e;});return mapJob;}
async function position(force=false){
 if(!home()||gpsBusy)return;
 const uid=usuarioAtual?.id;if(!uid)return;
 gpsBusy=true;locate.disabled=true;status.textContent='Localizando você…';const ticket=epoch;
 try{
  const [m,p]=await Promise.all([initMap(),window.nrHomeGPS(force)]);
  if(ticket!==epoch||!home()||usuarioAtual?.id!==uid)return;
  const point={lat:p.lat,lng:p.lon};
  if(marker)marker.setMap(null);
  marker=new google.maps.Marker({map:m,position:point,title:'Sua localização',icon:{path:google.maps.SymbolPath.CIRCLE,scale:9,fillColor:'#f0b735',fillOpacity:1,strokeColor:'#17181c',strokeWeight:3}});
  m.setCenter(point);m.setZoom(16);status.textContent=p.accuracy>40?'Localização aproximada':'Sua localização';gpsAccount=uid;
 }catch(e){if(ticket===epoch&&home())status.textContent=map?'GPS indisponível • toque para tentar':'Mapa indisponível • toque para tentar';}
 finally{gpsBusy=false;locate.disabled=false;if(home()&&usuarioAtual?.id!==uid)sync();}
}
function close(){if(drawer.open)drawer.close();}
function sync(){
 const active=home(),uid=active?usuarioAtual?.id:null;
 if(account!==uid){account=uid;epoch++;gpsAccount=null;if(marker){marker.setMap(null);marker=null}}
 area.classList.toggle('nr-home-mode',active);
 if(!active){close();return;}
 const user=$('nomeUsuarioBarra').textContent.trim().split(/\s+/)[0]||'passageiro';$('nrHomeFirstName').textContent=user;
 if(uid&&gpsAccount!==uid&&!gpsBusy){gpsAccount=uid;position();}
}
const profile=$('nrPerfilPassageiro'),nav=area.querySelector('.nr2-nav'),shared=$('areaCompartilhaCliente'),ref=$('nrIndique'),logout=header.querySelector('.nerocar-logout');
drawer.append(profile,nav,$('nrBloqueiosAbrir'),ref,games,shared);
const exit=logout.cloneNode(true);exit.removeAttribute('onclick');exit.textContent='Sair da minha conta';exit.onclick=()=>{close();logout.click()};drawer.append(exit);
menu.onclick=()=>{if(!home())return;const push=$('nrPushClienteEstado');if(push)drawer.append(push);drawer.showModal();menu.setAttribute('aria-expanded','true')};
$('nrHomeMenuClose').onclick=close;drawer.addEventListener('close',()=>{menu.setAttribute('aria-expanded','false');if(home())menu.focus({preventScroll:true})});drawer.addEventListener('click',e=>{if(e.target===drawer){const b=drawer.getBoundingClientRect();if(e.clientX>b.right||e.clientY>b.bottom)close()}});
locate.onclick=()=>position(true);
const fav=$('nrFavAbrir'),wa=$('nrGrupoClientesAtalho');
for(const button of [fav,wa,games])button.addEventListener('click',close,true);
$('nrHomeFavorite').onclick=()=>fav.click();$('nrHomeGames').onclick=()=>games.click();
$('nrHomeShared').onclick=()=>{menu.click();if($('conteudoCompartilhaCliente').hidden)$('btnToggleCompartilhaCliente').click();shared.scrollIntoView({block:'nearest'})};
function updateGames(){const b=$('nrHomeGames');b.hidden=games.hidden;b.disabled=games.disabled}
new MutationObserver(updateGames).observe(games,{attributes:true,attributeFilter:['hidden','disabled']});updateGames();
const observer=new MutationObserver(sync);
for(const el of [area,request,ride,payment,form])observer.observe(el,{attributes:true,attributeFilter:['class','hidden']});
new MutationObserver(sync).observe($('nomeUsuarioBarra'),{childList:true,characterData:true,subtree:true});
area.classList.add('nr-home-ready');sync();
})();
