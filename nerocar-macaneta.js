/* Nerocar Maçaneta — medição auxiliar, independente das corridas oficiais. */
(function(root){
'use strict';
const dist=(a,b)=>{const r=Math.PI/180,x=(b[1]-a[1])*r*Math.cos((a[0]+b[0])*r/2),y=(b[0]-a[0])*r;return 6371000*Math.hypot(x,y);};
const fare=(t,m,w)=>Math.round(Math.max(+t.minimo,+t.bandeirada+m*(+t.por_km)/1000+w*(+t.por_min_espera)/60)*100)/100;
class Meter{
 constructor(t={}){this.m=+t.metros||0;this.s=+t.segundos||0;this.w=+t.espera_segundos||0;this.reset();}
 reset(){this.prev=null;this.anchor=null;}
 sample(p,now=Date.now()){
  const c=p.coords,a=[c.latitude,c.longitude],t=p.timestamp,acc=c.accuracy;
  if(!a.every(Number.isFinite)||!Number.isFinite(acc)||acc<=0||acc>25||!Number.isFinite(t)||now-t>15000||t>now+3000){this.reset();return 'GPS impreciso ou desatualizado • medição suspensa';}
  if(!this.prev){this.prev={a,t,acc};this.anchor=this.prev;return 'GPS conectado • medindo percurso';}
  const dt=(t-this.prev.t)/1000;if(dt<=0)return 'Aguardando nova posição';
  if(dt>15){this.reset();this.prev={a,t,acc};this.anchor=this.prev;return 'Sinal retomado • intervalo sem cobrança';}
  const step=dist(this.prev.a,a),delta=dist(this.anchor.a,a),threshold=Math.max(5,Math.min(18,(acc+this.anchor.acc)*.65));
  if(step/dt>45||delta>2500){this.reset();return 'Salto de GPS descartado';}
  this.s+=dt;
  if(Number.isFinite(c.speed)&&c.speed>=0&&c.speed<.8&&step<Math.max(8,acc*1.2)){this.w+=dt;this.anchor={a,t,acc};}
  else if(delta>=threshold){this.m+=delta;this.anchor={a,t,acc};}
  this.prev={a,t,acc};return 'GPS conectado • medindo percurso';
 }
 values(){return {metros:Math.floor(this.m),segundos:Math.floor(this.s),espera_segundos:Math.min(Math.floor(this.s),Math.floor(this.w))};}
}
const api={Meter,fare,dist};if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}root.NerocarMacCore=api;
const $=id=>document.getElementById(id),money=v=>Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),clock=s=>[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':'),err=e=>e?.message||'Não foi possível concluir.';
const css=document.createElement('style');css.textContent=`
#nrMacPanel{position:fixed;inset:0;z-index:9998;background:#101113;color:#f7f7f7;padding:12px;overflow:auto;overscroll-behavior:contain;font-family:system-ui,sans-serif}
#nrMacPanel[hidden]{display:none!important}#nrMacPanel *{box-sizing:border-box}
#nrMacPanel .mac-wrap{max-width:620px;margin:auto;display:grid;gap:10px}
#nrMacPanel .mac-top,#nrMacPanel .mac-row{display:flex;gap:8px;align-items:center;justify-content:space-between}
#nrMacPanel h2,#nrMacPanel h3,#nrMacPanel p{margin:0}
#nrMacPanel h2{font-size:20px;color:#ffd000}#nrMacPanel small{color:#c8c8c8}
#nrMacPanel .mac-box{background:#1c1e22;border:1px solid #3a3c42;border-radius:14px;padding:12px;display:grid;gap:8px}
#nrMacPanel .mac-meter{text-align:center;background:#151515;border-color:#6c5c16}
#nrMacValue{font-size:clamp(37px,10vw,60px);font-weight:900;line-height:1.15;letter-spacing:-2px;color:#ffd000;font-variant-numeric:tabular-nums}
#nrMacPanel .mac-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;text-align:center}#nrMacPanel .mac-stats strong{display:block;font-size:17px}
#nrMacPanel button,#nrMacPanel input,#nrMacPanel select{font:inherit;border-radius:9px;padding:10px;min-width:0;min-height:42px;margin:0}
#nrMacPanel button{border:1px solid #5a5c62;background:#2e3136;color:white;font-weight:750;width:auto;cursor:pointer}
#nrMacPanel button:disabled{opacity:.5;cursor:default}#nrMacPanel button.mac-yellow{background:#ffd000;color:#141414;border-color:#ffd000;flex:1}
#nrMacPanel input,#nrMacPanel select{width:100%;background:#111;color:#fff;border:1px solid #51545a}
#nrMacPanel .mac-map{height:clamp(260px,45vh,440px);border-radius:12px;overflow:hidden;background:#222}
#nrMacPanel .mac-list{display:grid;gap:6px}#nrMacPanel .mac-item{padding:9px;border-bottom:1px solid #444;display:grid;gap:4px}
#nrMacPanel .mac-item button{font-size:.9em}#nrMacPanel [hidden]{display:none!important}
#nrMacPanel .mac-note{font-size:12px;color:#babbc0}
#nrMacConfirm{position:fixed;inset:0;z-index:10001;background:#000b;display:grid;place-items:center;padding:18px}
#nrMacConfirm .mac-box{width:100%;max-width:360px;box-shadow:0 12px 32px #0008}
#nrMacConfirm h3{font-size:20px}
#nrMacConfirm .mac-row button{flex:1}
#nrMacConfirmYes.mac-danger{background:#bc262e;color:#fff;border-color:#bc262e}
#nrMacReceiptText{width:100%;min-height:180px;background:#101113;color:#fff;border:1px solid #51545a;border-radius:8px;padding:10px;font:inherit;resize:vertical}#nrMacAdmin input[type=checkbox]{width:auto}
`;document.head.append(css);
if($('nrMacAtalho'))driver();
if($('nrMacAdmin'))admin();
function driver(){
 const panel=document.createElement('section');panel.id='nrMacPanel';panel.hidden=true;panel.setAttribute('aria-label','Nerocar Maçaneta');
 panel.innerHTML=`<div class="mac-wrap"><header class="mac-top"><h2>◉ NEROCAR MAÇANETA</h2><button id="nrMacClose">← Voltar</button></header>
 <div class="mac-box mac-meter"><small>VALOR ESTIMADO DA CORRIDA</small><div id="nrMacValue">R$ 0,00</div><div class="mac-stats"><div><small>Distância</small><strong id="nrMacKm">0,00 km</strong></div><div><small>Tempo medido</small><strong id="nrMacTime">00:00:00</strong></div><div><small>Espera</small><strong id="nrMacWait">00:00</strong></div></div></div>
 <div id="nrMacSetup" class="mac-box"><label>Destino (opcional)<input id="nrMacDest" maxlength="300" placeholder="Rua, número e cidade"></label><label>Origem da corrida<select id="nrMacSource"><option>WhatsApp</option><option>Telefone</option><option>Rua</option><option>Particular</option></select></label><p id="nrMacRates" class="mac-note">Consultando tarifas…</p><button class="mac-yellow" id="nrMacStart" disabled>INICIAR TAXÍMETRO</button></div>
 <div id="nrMacControl" class="mac-box" hidden><div class="mac-row"><button id="nrMacPause">Pausar</button><button id="nrMacFinish" class="mac-yellow">FINALIZAR</button></div><button id="nrMacCancel">Cancelar corrida</button></div>
 <p id="nrMacStatus" role="status" aria-live="polite">Aguardando</p><div id="nrMacMap" class="mac-map" hidden></div><div class="mac-row" id="nrMacNav" hidden><button id="nrMacCenter">Centralizar</button><small id="nrMacRouteInfo"></small></div>
 <div class="mac-box"><div class="mac-row"><h3>Histórico externo</h3><button id="nrMacReload">Atualizar</button></div><div class="mac-row"><input id="nrMacFrom" type="date" aria-label="Data inicial"><input id="nrMacTo" type="date" aria-label="Data final"></div><p id="nrMacTotal"></p><div id="nrMacHistory" class="mac-list"></div></div><p class="mac-note">Estimativa auxiliar por GPS; não substitui instrumento metrológico homologado. Não altera fila, ranking ou repasses.</p></div>`;
 panel.insertAdjacentHTML('beforeend',`<div id="nrMacConfirm" role="dialog" aria-modal="true" aria-labelledby="nrMacConfirmTitle" hidden><div class="mac-box"><h3 id="nrMacConfirmTitle"></h3><p id="nrMacConfirmText"></p><textarea id="nrMacReceiptText" readonly hidden aria-label="Recibo digital"></textarea><div class="mac-row"><button type="button" id="nrMacConfirmNo">Não</button><button type="button" id="nrMacConfirmYes" class="mac-yellow">Sim</button></div></div></div>`);
 document.body.append(panel);
 let uid=null,trip=null,tariff=null,meter=null,watch=null,paused=true,saving=false,lastSave=0,map=null,marker=null,line=null,dest=null,fix=null,matcher=null,requests=null,mapJob=null,epoch=0,opening=false,ending=false,decision=null,receiptText=null;
 const status=t=>{$('nrMacStatus').textContent=t;},data=async q=>{const r=await q;if(r.error)throw r.error;return r.data;};
 function render(){const v=meter?.values()||{metros:0,segundos:0,espera_segundos:0};$('nrMacValue').textContent=money(trip?fare(trip,v.metros,v.espera_segundos):0);$('nrMacKm').textContent=(v.metros/1000).toFixed(2).replace('.',',')+' km';$('nrMacTime').textContent=clock(v.segundos);$('nrMacWait').textContent=clock(v.espera_segundos);$('nrMacSetup').hidden=!!trip;$('nrMacControl').hidden=!trip;$('nrMacStart').disabled=!tariff?.ativo||!!trip;$('nrMacPause').textContent=paused?'Retomar':'Pausar';}
 function localKey(){return 'nr_mac_'+uid+'_'+trip?.id;}
 function checkpoint(){if(!trip||!meter)return;try{localStorage.setItem(localKey(),JSON.stringify(meter.values()));}catch{}}
 async function bounded(q){const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000);try{return await data(q.abortSignal(ctl.signal));}finally{clearTimeout(timer);}}
 async function sync(final='ativa'){
  if(!trip||!meter||saving)return false;saving=true;const id=trip.id;
  try{const payload=final==='cancelada'?{status:final}:{...meter.values(),status:final};
   let row=await bounded(db.from('nerocar_mac_corridas').update(payload).eq('id',id).eq('status','ativa').select('*').maybeSingle());
   if(!row&&final!=='ativa'){row=await bounded(db.from('nerocar_mac_corridas').select('*').eq('id',id).eq('status',final).maybeSingle());}
   if(!row)throw Error('Registro já encerrado ou indisponível. Atualize a Maçaneta.');
   if(trip?.id!==id)return false;trip=row;lastSave=Date.now();return true;
  }catch(e){status('Não salvo: '+err(e)+' • tente novamente.');return false;}finally{saving=false;}
 }
 function stop(){paused=true;if(watch!==null){navigator.geolocation.clearWatch(watch);watch=null;}meter?.reset();checkpoint();render();}
 function resetNav(){epoch++;line?.setMap(null);marker?.setMap(null);line=marker=dest=fix=null;matcher=typeof NerocarRouteFollow!=='undefined'?new NerocarRouteFollow.Tracker():null;requests=typeof NerocarRouteFollow!=='undefined'?new NerocarRouteFollow.Requests():null;$('nrMacRouteInfo').textContent='';}
 async function mapInit(a){$('nrMacMap').hidden=false;$('nrMacNav').hidden=false;if(map)return map;if(!mapJob)mapJob=nrMapCreate('nrMacMap',a,18).then(m=>map=m).catch(e=>{mapJob=null;throw e;});return mapJob;}
 async function follow(p){
  const g=epoch,a=[p.coords.latitude,p.coords.longitude];if(!a.every(Number.isFinite)||p.coords.accuracy>50)return;
  fix={a,time:p.timestamp,accuracy:p.coords.accuracy};try{await mapInit(a);if(g!==epoch||!trip||paused)return;
   const m=matcher?.sample(fix);const pos=m?.matched?m.a:a;if(!marker)marker=new google.maps.Marker({map,position:nrLL(pos),title:'Seu veículo',zIndex:100,icon:{path:google.maps.SymbolPath.FORWARD_CLOSED_ARROW,scale:6,fillColor:'#ffd000',fillOpacity:1,strokeColor:'#171717',strokeWeight:2,rotation:m?.heading??p.coords.heading??0}});else{marker.setPosition(nrLL(pos));const icon=marker.getIcon();marker.setIcon({...icon,rotation:m?.heading??p.coords.heading??0});}map.panTo(nrLL(pos));
   if(!trip.destino||!requests||!requests.due(!!line,m))return;
   const req=requests;req.start();let ok=false;$('nrMacRouteInfo').textContent=line?'Recalculando rota…':'Calculando rota…';
   try{const {Route}=await google.maps.importLibrary('routes');const {routes}=await Route.computeRoutes({origin:nrLL(a),destination:dest?nrLL(dest):trip.destino,travelMode:'DRIVING',routingPreference:'TRAFFIC_UNAWARE',polylineQuality:'HIGH_QUALITY',fields:['path','distanceMeters','durationMillis']});if(g!==epoch||paused)return;const r=routes?.[0];if(!r?.path?.length)throw Error('Rota indisponível');matcher.reset(r.path);line?.setMap(null);line=new google.maps.Polyline({map,path:r.path,strokeColor:'#ffd000',strokeWeight:12,strokeOpacity:1,clickable:false});const tail=r.path[r.path.length-1];dest=[typeof tail.lat==='function'?tail.lat():tail.lat,typeof tail.lng==='function'?tail.lng():tail.lng];const snap=matcher.sample(fix);if(snap?.matched)marker.setPosition(nrLL(snap.a));$('nrMacRouteInfo').textContent='Ao destino: '+(r.distanceMeters/1000).toFixed(1)+' km • '+Math.ceil(r.durationMillis/60000)+' min';ok=true;}catch(e){if(g===epoch)$('nrMacRouteInfo').textContent='Rota indisponível • nova tentativa automática';}finally{req.finish(ok);}
  }catch(e){if(g===epoch)$('nrMacRouteInfo').textContent='Mapa indisponível; medição GPS independente.';}
 }
 function resume(){if(!trip||!paused||ending)return;if(!navigator.geolocation){status('GPS indisponível');return;}meter.reset();paused=false;watch=navigator.geolocation.watchPosition(p=>{if(paused||!trip)return;status(meter.sample(p));checkpoint();render();follow(p);if(Date.now()-lastSave>12000)sync();},()=>{meter.reset();status('GPS indisponível • nenhuma distância cobrada até retomar.');},{enableHighAccuracy:true,maximumAge:0,timeout:12000});render();}
 async function history(){if(!uid)return;try{let q=db.from('nerocar_mac_corridas').select('*').eq('motorista_user_id',uid).neq('status','ativa').order('iniciado_em',{ascending:false}).limit(200);const f=$('nrMacFrom').value,t=$('nrMacTo').value;if(f)q=q.gte('iniciado_em',f+'T00:00:00-03:00');if(t)q=q.lt('iniciado_em',t+'T23:59:59.999-03:00');const rows=await data(q);$('nrMacTotal').textContent=rows.length+' registro(s) • Total: '+money(rows.reduce((s,x)=>s+(x.status==='finalizada'?+x.valor:0),0));const list=$('nrMacHistory');list.replaceChildren();for(const x of rows){const item=document.createElement('div');item.className='mac-item';const txt=document.createElement('strong');txt.textContent=money(x.valor)+' • '+(x.metros/1000).toFixed(2)+' km';const meta=document.createElement('small');meta.textContent=new Date(x.iniciado_em).toLocaleString('pt-BR')+' • '+x.origem_solicitacao+' • '+x.status+(x.destino?' • '+x.destino:'');item.append(txt,meta);if(x.status==='finalizada'){const b=document.createElement('button');b.textContent='Compartilhar recibo digital';b.onclick=()=>receipt(x);item.append(b);}list.append(item);}}catch(e){$('nrMacHistory').textContent=err(e);}}
 async function receipt(x){const text='NEROCAR MAÇANETA\nRecibo auxiliar de corrida externa\nID: '+x.id+'\nMotorista: '+x.motorista_nome+'\nData: '+new Date(x.iniciado_em).toLocaleString('pt-BR')+'\nDestino: '+(x.destino||'Não informado')+'\nDistância: '+(x.metros/1000).toFixed(2)+' km\nTempo medido: '+clock(x.segundos)+'\nEspera: '+clock(x.espera_segundos)+'\nValor estimado: '+money(x.valor)+'\nNão comprova pagamento nem substitui documento fiscal.';try{if(navigator.share)await navigator.share({title:'Nerocar Maçaneta',text});else if(navigator.clipboard){await navigator.clipboard.writeText(text);status('Registro copiado.');}else showReceipt(text);}catch(e){if(e.name!=='AbortError')showReceipt(text);}}
 async function open(){if(opening)return;opening=true;panel.hidden=false;try{const s=await db.auth.getSession();const id=s.data?.session?.user?.id;if(!id)throw Error('Faça login.');if(uid&&uid!==id){stop();trip=meter=null;resetNav();}uid=id;tariff=await data(db.from('nerocar_mac_tarifa').select('*').eq('id',1).single());$('nrMacRates').textContent=tariff.ativo?'Inicial '+money(tariff.bandeirada)+' • '+money(tariff.por_km)+'/km • '+money(tariff.por_min_espera)+'/min parado • mínimo '+money(tariff.minimo):'Aguardando habilitação e tarifas do ADM.';const row=await data(db.from('nerocar_mac_corridas').select('*').eq('motorista_user_id',uid).eq('status','ativa').maybeSingle());trip=row;if(row){meter=new Meter(row);try{const c=JSON.parse(localStorage.getItem(localKey())||'null');if(c&&Number.isFinite(c.metros)&&Number.isFinite(c.segundos)&&Number.isFinite(c.espera_segundos)&&c.metros>=row.metros&&c.segundos>=row.segundos&&c.espera_segundos>=row.espera_segundos&&c.espera_segundos<=c.segundos)meter=new Meter(c);}catch{}status('Corrida recuperada • toque em Retomar.');}else{meter=null;status('Pronto para iniciar.');}render();await history();}catch(e){status(err(e));}finally{opening=false;}}
 $('nrMacAtalho').onclick=open;$('nrMacClose').onclick=()=>{if(ending)return;hideDecision();stop();if(trip)sync();panel.hidden=true;};
 $('nrMacStart').onclick=async()=>{if(trip||!tariff?.ativo||opening)return;opening=true;$('nrMacStart').disabled=true;try{trip=await data(db.from('nerocar_mac_corridas').insert({destino:$('nrMacDest').value.trim(),origem_solicitacao:$('nrMacSource').value}).select('*').single());meter=new Meter(trip);resetNav();render();resume();}catch(e){status(err(e));}finally{opening=false;render();}};
 $('nrMacPause').onclick=()=>{if(paused)resume();else{stop();sync();status('Pausado • nenhuma cobrança durante a pausa.');}};
 function hideDecision(){$('nrMacConfirm').hidden=true;decision=null;receiptText=null;}
 function ask(cancel){if(!trip||ending)return;decision=cancel?'cancel':'finish';receiptText=null;$('nrMacReceiptText').hidden=true;$('nrMacConfirmTitle').textContent=cancel?'Cancelar corrida?':'Finalizar corrida?';$('nrMacConfirmText').textContent=cancel?'A corrida será encerrada sem cobrança.':'O valor estimado será salvo no histórico.';$('nrMacConfirmNo').textContent='Não, voltar';$('nrMacConfirmYes').textContent=cancel?'Sim, cancelar':'Sim, finalizar';$('nrMacConfirmYes').classList.toggle('mac-danger',cancel);$('nrMacConfirm').hidden=false;}
 async function finish(cancel){
  if(!trip||ending)return;const id=trip.id;ending=true;hideDecision();stop();
  const buttons=['nrMacFinish','nrMacCancel','nrMacPause','nrMacClose'];for(const k of buttons)$(k).disabled=true;
  status(cancel?'Cancelando corrida…':'Finalizando corrida…');
  try{
   const deadline=Date.now()+14000;while(saving&&Date.now()<deadline)await new Promise(r=>setTimeout(r,100));
   if(!trip||trip.id!==id)return;
   if(saving){status('Salvamento demorou. Tente novamente.');return;}
   if(await sync(cancel?'cancelada':'finalizada')){
    const row=trip;try{localStorage.removeItem(localKey());}catch{}trip=meter=null;resetNav();$('nrMacMap').hidden=true;$('nrMacNav').hidden=true;render();
    status(cancel?'Corrida cancelada com sucesso.':'Corrida finalizada e salva.');history();if(!cancel)receipt(row);
   }
  }finally{ending=false;for(const k of buttons)$(k).disabled=false;}
 }
 $('nrMacConfirmNo').onclick=hideDecision;
 $('nrMacConfirmYes').onclick=()=>{if(decision==='cancel'||decision==='finish'){const cancel=decision==='cancel';return finish(cancel);}if(decision==='receipt'&&receiptText){const input=$('nrMacReceiptText');input.focus();input.select();if(navigator.clipboard?.writeText)navigator.clipboard.writeText(receiptText).then(()=>status('Recibo copiado.')).catch(()=>status('Selecione e copie o recibo.'));else{try{if(document.execCommand('copy'))status('Recibo copiado.');}catch{}}}};
 function showReceipt(text){decision='receipt';receiptText=text;$('nrMacConfirmTitle').textContent='Recibo digital';$('nrMacConfirmText').textContent='Copie o recibo para compartilhar.';$('nrMacReceiptText').value=text;$('nrMacReceiptText').hidden=false;$('nrMacConfirmNo').textContent='Fechar';$('nrMacConfirmYes').textContent='Copiar';$('nrMacConfirmYes').classList.remove('mac-danger');$('nrMacConfirm').hidden=false;}
 $('nrMacFinish').onclick=()=>ask(false);$('nrMacCancel').onclick=()=>ask(true);$('nrMacReload').onclick=history;$('nrMacFrom').onchange=history;$('nrMacTo').onchange=history;$('nrMacCenter').onclick=()=>{if(map&&fix){map.panTo(nrLL(matcher?.result?.a||fix.a));map.setZoom(18);}};
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&trip&&!paused){stop();sync();status('Aplicativo em segundo plano • medição pausada. Retome ao voltar.');}});
 db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){hideDecision();stop();trip=meter=null;uid=null;resetNav();panel.hidden=true;}});
}
function admin(){
 const e=$('nrMacAdmin');e.innerHTML=`<summary><strong>◉ NEROCAR MAÇANETA — tarifas externas</strong></summary><div style="padding:10px 0;display:grid;gap:8px"><p class="small">Configuração independente das tarifas oficiais; viagens em andamento mantêm os valores do início.</p><form id="nrMacAdminForm"><label><input name="ativo" type="checkbox"> Habilitar Maçaneta</label><label>Bandeirada (R$)<input name="bandeirada" type="number" min="0" max="1000" step=".01" required></label><label>Valor por km (R$)<input name="por_km" type="number" min="0" max="1000" step=".01" required></label><label>Valor por minuto de espera (R$)<input name="por_min_espera" type="number" min="0" max="100" step=".01" required></label><label>Valor mínimo (R$)<input name="minimo" type="number" min="0" max="1000" step=".01" required></label><button class="primary" type="submit">Salvar configuração Maçaneta</button></form><p id="nrMacAdminMsg" role="status"></p><button id="nrMacAdminHistory" class="neutral" type="button">Consultar histórico externo</button><div id="nrMacAdminRows"></div></div>`;
 const form=$('nrMacAdminForm'),msg=$('nrMacAdminMsg');let loaded=false;
 async function load(){if(!admPode('tarifas'))return;msg.textContent='Carregando…';const {data,error}=await db.from('nerocar_mac_tarifa').select('*').eq('id',1).single();if(error){msg.textContent=err(error);return;}form.elements.ativo.checked=data.ativo;for(const k of ['bandeirada','por_km','por_min_espera','minimo'])form.elements[k].value=data[k];for(const x of form.elements)x.disabled=!admPode('tarifas',true);loaded=true;msg.textContent='Configuração carregada.';}
 e.addEventListener('toggle',()=>{if(e.open)load();});form.onsubmit=async event=>{event.preventDefault();if(!loaded||!admPode('tarifas',true))return;const d={ativo:form.elements.ativo.checked};for(const k of ['bandeirada','por_km','por_min_espera','minimo'])d[k]=Number(form.elements[k].value);if(d.ativo&&d.por_km<=0){msg.textContent='Defina uma tarifa positiva por km.';return;}if(!confirm('Salvar somente as tarifas da Maçaneta?'))return;const {data,error}=await db.from('nerocar_mac_tarifa').update(d).eq('id',1).select('id').single();msg.textContent=error?err(error):'Tarifas da Maçaneta salvas!';};
 $('nrMacAdminHistory').onclick=async()=>{const box=$('nrMacAdminRows');box.textContent='Consultando…';if(!admPode('historico')){box.textContent='Sem permissão para histórico.';return;}const {data,error}=await db.from('nerocar_mac_corridas').select('*').neq('status','ativa').order('iniciado_em',{ascending:false}).limit(100);if(error){box.textContent=err(error);return;}box.replaceChildren();for(const r of data){const p=document.createElement('p');p.className='small';p.textContent=new Date(r.iniciado_em).toLocaleString('pt-BR')+' • '+r.motorista_nome+' • '+(r.metros/1000).toFixed(2)+' km • '+money(r.valor)+' • '+r.status;box.append(p);}if(!data.length)box.textContent='Nenhuma corrida externa.';};
}
})(typeof window!=='undefined'?window:globalThis);
