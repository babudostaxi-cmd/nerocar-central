/* Nerocar — private professional driver photo; independent from game avatars. */
(function(){
"use strict";
const $=id=>document.getElementById(id), make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const btn=(text,cls,fn)=>{const b=make("button",cls,text);b.type="button";b.addEventListener("click",fn);return b;};
const rpc=async(name,args)=>{const {data,error}=await db.rpc(name,args);if(error)throw Error(error.message||"Não foi possível concluir.");return data||{};};
const validPhoto=s=>typeof s==="string"&&s.length<=275000&&/^[A-Za-z0-9+/]+={0,2}$/.test(s);
function picture(target,b64,alt="Foto de perfil"){
 target.replaceChildren();
 if(validPhoto(b64)){const img=make("img","nr-foto-img");img.alt=alt;img.src="data:image/jpeg;base64,"+b64;img.addEventListener("error",()=>{target.replaceChildren(make("span","nr-foto-placeholder","👤"));});target.append(img);}
 else target.append(make("span","nr-foto-placeholder","👤"));
}
const isPassenger=()=>$("nrFotoPerfil")?.dataset.nrFotoRole==="passenger";
const selfRPC=()=>isPassenger()?"nerocar_foto_cliente":"nerocar_foto_perfil";
const labels={active:"Foto cadastrada",none:"Sem foto cadastrada",pending:"Aguardando aprovação",approved:"Foto aprovada",rejected:"Foto não aprovada"};
async function compress(file){
 if(!file||file.size<1||file.size>12*1024*1024||file.type&&!file.type.startsWith("image/"))throw Error("Selecione uma imagem de até 12 MB.");
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error("Não foi possível abrir a imagem. Use JPG, PNG ou WebP."));image.src=url;});
  const w=image.naturalWidth,h=image.naturalHeight,side=Math.min(w,h);
  if(side<80)throw Error("Escolha uma foto mais nítida (mínimo de 80 × 80 pixels).");
  const canvas=document.createElement("canvas");canvas.width=canvas.height=512;
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Não foi possível preparar a foto.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,512,512);ctx.drawImage(image,(w-side)/2,(h-side)/2,side,side,0,0,512,512);
  for(const quality of [.85,.75,.65,.55,.45,.35]){
   const data=canvas.toDataURL("image/jpeg",quality).split(",")[1];
   if(validPhoto(data)&&data.length<=273064)return data;
  }
  throw Error("A foto é muito grande. Escolha outra imagem.");
 }finally{URL.revokeObjectURL(url);}
}
let selfUid=null,selfEpoch=0,selfLoadSeq=0,selfData=null,selected=null,selfBusy=false;
function selfPaint(data){
 const ui=$("nrFotoPerfil");if(!ui)return;
 selfData=data;ui.hidden=false;
 $("nrFotoStatus").textContent=labels[data.status]||labels.none;
 $("nrFotoStatus").dataset.status=data.status||"none";
 $("nrFotoDetalhe").textContent=data.status==="active"?"Sua foto está salva e aparecerá ao motorista durante a corrida.":isPassenger()?"Envie uma foto do rosto. A atualização é imediata.":data.status==="pending"?(data.has_approved?"Sua foto aprovada continua visível enquanto a nova é analisada.":"A administração precisa aprovar a foto antes de exibi-la aos passageiros."):data.status==="rejected"?"Envie outra foto nítida do seu rosto.":data.status==="approved"?"Sua foto foi aprovada e será exibida durante a sua corrida.":"Envie uma foto recente do rosto, com boa iluminação.";
 picture($("nrFotoPreview"),selected||data.pending_photo||data.approved_photo);
 if($("nrFotoAvatar"))picture($("nrFotoAvatar"),data.approved_photo);
 $("nrFotoEnviar").disabled=!selected||selfBusy;$("nrFotoArquivo").disabled=selfBusy;
 $("nrFotoRemover").hidden=!(data.pending_photo||data.approved_photo);
 $("nrFotoRemover").disabled=selfBusy;
}
function selfClear(){
 selfEpoch++;selfLoadSeq++;selfUid=null;selfData=null;selected=null;selfBusy=false;
 if($("nrFotoPerfil")){$("nrFotoPerfil").hidden=true;$("nrFotoPerfil").open=false;$("nrFotoArquivo").value="";$("nrFotoMensagem").textContent="";$("nrFotoConfirmarRemocao").hidden=true;$("nrFotoConfirmarExcluir").disabled=false;picture($("nrFotoPreview"),null);}
 if($("nrFotoAvatar"))picture($("nrFotoAvatar"),null);
}
async function selfLoad(uid){
 if(!$("nrFotoPerfil")||!uid)return;
 if(selfUid!==uid){selfClear();selfUid=uid;}const ticket=selfEpoch,seq=++selfLoadSeq;
 $("nrFotoPerfil").hidden=false;if(!selfData)selfPaint({status:"none"});
 try{const data=await rpc(selfRPC(),{p_action:"get"});if(ticket===selfEpoch&&seq===selfLoadSeq&&selfUid===uid&&!selfBusy)selfPaint(data);}
 catch(e){if(ticket===selfEpoch)$("nrFotoMensagem").textContent=e.message;}
}
window.nrFotoPerfilCarregar=selfLoad;window.nrFotoPerfilLimpar=selfClear;
async function selfSubmit(b64){
 if(!selfUid||selfBusy||!validPhoto(b64))throw Error("Selecione uma foto válida.");
 const t=selfEpoch,uid=selfUid;selfLoadSeq++;selfBusy=true;
 if(selfData)selfPaint(selfData);$("nrFotoMensagem").textContent=isPassenger()?"Salvando foto…":"Enviando foto para aprovação…";
 try{const data=await rpc(selfRPC(),{p_action:"submit",p_photo:b64});
 if(t!==selfEpoch||uid!==selfUid)return;
 selected=null;$("nrFotoArquivo").value="";selfPaint(data);$("nrFotoMensagem").textContent=isPassenger()?"Foto de perfil salva!":"Foto enviada! Aguarde a aprovação da administração.";
 }finally{if(t===selfEpoch){selfBusy=false;if(selfData)selfPaint(selfData);}}
}
window.nrFotoEnviarCadastro=async file=>{
 if(!file)return;
 try{if(!selfUid&&window.nrFotoPerfilUid)await selfLoad(window.nrFotoPerfilUid);const b64=await compress(file);await selfSubmit(b64);$("nrFotoPerfil").open=true;const parent=$("nrFotoPerfil").parentElement?.closest("details");if(parent)parent.open=true;}
 catch(e){if($("nrFotoMensagem")){$("nrFotoPerfil").hidden=false;$("nrFotoPerfil").open=true;const parent=$("nrFotoPerfil").parentElement?.closest("details");if(parent)parent.open=true;$("nrFotoMensagem").textContent="Cadastro realizado; não foi possível enviar a foto. "+e.message;}}
};
if($("nrFotoPerfil")){
 $("nrFotoPerfil").addEventListener("toggle",()=>{if($("nrFotoPerfil").open&&selfUid&&!selfBusy)void selfLoad(selfUid);});
 $("nrFotoArquivo").addEventListener("change",async()=>{
  const file=$("nrFotoArquivo").files?.[0],t=selfEpoch;selected=null;
  if(selfData)selfPaint(selfData);if(!file)return;$("nrFotoMensagem").textContent="Preparando foto…";selfBusy=true;$("nrFotoEnviar").disabled=true;$("nrFotoArquivo").disabled=true;
  try{const result=await compress(file);if(t!==selfEpoch)return;selected=result;$("nrFotoMensagem").textContent=isPassenger()?"Confira a prévia e toque em Salvar foto.":"Confira a prévia e toque em Enviar para aprovação.";}
  catch(e){if(t===selfEpoch)$("nrFotoMensagem").textContent=e.message;}
  finally{if(t===selfEpoch){selfBusy=false;if(selfData)selfPaint(selfData);}}
 });
 $("nrFotoEnviar").onclick=async()=>{try{await selfSubmit(selected);}catch(e){$("nrFotoMensagem").textContent=e.message;}};
 $("nrFotoRemover").onclick=()=>{$("nrFotoConfirmarRemocao").hidden=false;};
 $("nrFotoCancelarRemocao").onclick=()=>{$("nrFotoConfirmarRemocao").hidden=true;};
 $("nrFotoConfirmarExcluir").onclick=async()=>{
  if(selfBusy||!selfUid)return;const t=selfEpoch;selfLoadSeq++;selfBusy=true;$("nrFotoConfirmarExcluir").disabled=true;
  try{const data=await rpc(selfRPC(),{p_action:"remove"});if(t!==selfEpoch)return;selected=null;$("nrFotoArquivo").value="";$("nrFotoConfirmarRemocao").hidden=true;selfPaint(data);$("nrFotoMensagem").textContent="Foto removida.";}
  catch(e){if(t===selfEpoch)$("nrFotoMensagem").textContent=e.message;}
  finally{if(t===selfEpoch){selfBusy=false;$("nrFotoConfirmarExcluir").disabled=false;if(selfData)selfPaint(selfData);}}
 };
 if(window.nrFotoPerfilUid)void selfLoad(window.nrFotoPerfilUid);
}
// Administration: status only on the list; images fetched only when reviewing a driver.
let adminEpoch=0,adminContext=null,adminLayer=null;
window.nrFotoAdminAtualizar=async kind=>{
 const buttons=()=>Array.from(document.querySelectorAll("[data-nr-foto-type]")).filter(b=>b.dataset.nrFotoType===kind);
 if(!buttons().length)return;
 try{const rows=await rpc("nerocar_foto_admin",{p_type:kind,p_action:"list"}),map=new Map((Array.isArray(rows)?rows:[]).map(r=>[String(r.id),r]));
 for(const b of buttons()){const status=map.get(b.dataset.nrFotoId)?.status||"none";b.textContent="📷 "+(labels[status]||labels.none);b.dataset.status=status;}}
 catch(e){for(const b of buttons())b.textContent="📷 Ver foto de perfil";}
};
function adminClose(){adminEpoch++;adminContext=null;if(adminLayer){adminLayer.remove();adminLayer=null;}}
window.nrFotoAdminFechar=adminClose;
function adminRender(data,t){
 if(t!==adminEpoch||!adminLayer||!adminContext)return;
 const area=adminLayer.querySelector(".nr-foto-admin-body");area.replaceChildren();
 area.append(make("h3","",data.name||"Motorista"),make("p","nr-foto-small",labels[data.status]||labels.none));
 const block=(label,photo)=>{const div=make("div","nr-foto-admin-item");div.append(make("strong","",label));const img=make("div","nr-foto-admin-image");picture(img,photo,label);div.append(img);area.append(div);};
 if(data.approved_photo)block("Foto aprovada atual",data.approved_photo);
 if(data.pending_photo)block("Nova foto para análise",data.pending_photo);
 if(!data.approved_photo&&!data.pending_photo)area.append(make("p","nr-foto-small","Nenhuma foto disponível."));
 const msg=make("p","nr-foto-small");msg.setAttribute("role","status");area.append(msg);
 const context=adminContext;
 if(data.pending_photo&&data.pending_id){
  const actions=make("div","nr-foto-actions");
  const apply=async decision=>{
   if(t!==adminEpoch||adminContext!==context)return;
   for(const b of actions.querySelectorAll("button"))b.disabled=true;
   try{const result=await rpc("nerocar_foto_admin",{p_type:context.kind,p_action:"review",p_id:context.id,p_revision:data.pending_id,p_decision:decision});if(t!==adminEpoch)return;adminRender(result,t);void window.nrFotoAdminAtualizar(context.kind);}
   catch(e){if(t===adminEpoch){msg.textContent=e.message;for(const b of actions.querySelectorAll("button"))b.disabled=false;}}
  };
  actions.append(btn("APROVAR FOTO","nr-foto-primary",()=>apply("approved")),btn("REPROVAR FOTO","nr-foto-danger",()=>apply("rejected")));area.append(actions);
 }
}
async function adminOpen(kind,id){
 adminClose();const t=adminEpoch;adminContext={kind,id};
 adminLayer=make("div","nr-foto-admin-layer");const panel=make("section","nr-foto-admin-panel");panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-label","Revisar foto de perfil");
 const header=make("div","nr-foto-admin-head");const close=btn("×","nr-foto-x",adminClose);close.setAttribute("aria-label","Fechar análise da foto");header.append(make("h2","","Foto de perfil"),close);const area=make("div","nr-foto-admin-body","Carregando foto…");panel.append(header,area);adminLayer.append(panel);document.body.append(adminLayer);
 adminLayer.addEventListener("click",e=>{if(e.target===adminLayer)adminClose();});
 try{adminRender(await rpc("nerocar_foto_admin",{p_type:kind,p_action:"get",p_id:id}),t);}catch(e){if(t===adminEpoch)area.textContent=e.message;}
}
if($("menuCategorias")){
 document.addEventListener("click",e=>{const b=e.target.closest?.("[data-nr-foto-type]");if(b&&!b.disabled)void adminOpen(b.dataset.nrFotoType,b.dataset.nrFotoId);});
 document.addEventListener("keydown",e=>{if(adminLayer&&e.key==="Escape"){e.preventDefault();adminClose();}});
}
// Assigned driver: passenger's optional photo, only during an accepted ride.
let clientRideKey="",clientRideEpoch=0,clientRideVersion=null,clientRideImage=null,clientRideLast=0,clientRideBusy=false;
function clientRideClear(){
 clientRideEpoch++;clientRideKey="";clientRideVersion=null;clientRideImage=null;clientRideLast=0;clientRideBusy=false;
 const box=$("nrFotoClienteCorrida");if(box){box.hidden=true;picture($("nrFotoClienteFace"),null);}
}
window.nrFotoClienteCorridaLimpar=clientRideClear;
function clientRidePaint(){
 const box=$("nrFotoClienteCorrida");if(!box)return;
 box.hidden=!clientRideImage;picture($("nrFotoClienteFace"),clientRideImage,"Foto do passageiro");
}
window.nrFotoClienteCorridaAtualizar=(id,status)=>{
 if(!$("nrFotoClienteCorrida"))return;
 if(status!=="accepted"||!id){clientRideClear();return;}
 const key=String(id);
 if(key!==clientRideKey){clientRideClear();clientRideKey=key;}
 if(clientRideBusy||Date.now()-clientRideLast<15000)return;
 clientRideBusy=true;clientRideLast=Date.now();const t=clientRideEpoch;
 void rpc("nerocar_foto_cliente_corrida",{p_ride:id,p_known:clientRideVersion}).then(data=>{
  if(t!==clientRideEpoch||key!==clientRideKey)return;
  if(!data.id){clientRideVersion=null;clientRideImage=null;}
  else if(!data.unchanged){clientRideImage=validPhoto(data.photo)?data.photo:null;clientRideVersion=clientRideImage?data.id:null;}
  clientRidePaint();
 }).catch(()=>{if(t===clientRideEpoch){clientRideVersion=null;clientRideImage=null;clientRidePaint();}}).finally(()=>{if(t===clientRideEpoch)clientRideBusy=false;});
};
// Passenger: only own accepted ride, never cache persistent data.
let rideKey="",rideEpoch=0,rideVersion=null,rideImage=null,rideLast=0,rideBusy=false;
function passengerClear(){rideEpoch++;rideKey="";rideVersion=null;rideImage=null;rideLast=0;rideBusy=false;$("nrFotoMotoristaViagem")?.remove();}
window.nrFotoPassageiroLimpar=passengerClear;
function passengerPaint(){
 const target=$("dadosMotorista");if(!target||!rideKey)return;
 let box=$("nrFotoMotoristaViagem");
 if(!box){box=make("div","nr-foto-passenger");box.id="nrFotoMotoristaViagem";const face=make("div","nr-foto-passenger-face");const line=make("div","nr-foto-passenger-info");line.append(make("strong","","Foto do motorista"),make("small",""));box.append(face,line);target.prepend(box);}
 const face=box.querySelector(".nr-foto-passenger-face");picture(face,rideImage,"Foto aprovada do motorista");
 box.querySelector("small").textContent=rideImage?"✓ Foto aprovada pela Nerocar":"Foto ainda não disponível";
}
window.nrFotoPassageiroAtualizar=(id,token,status,driver)=>{
 if(status!=="accepted"||!id||!token||!driver){passengerClear();return;}
 const key=id+"|"+driver;
 if(key!==rideKey){passengerClear();rideKey=key;}
 passengerPaint();
 if(rideBusy||Date.now()-rideLast<15000)return;
 rideBusy=true;rideLast=Date.now();const t=rideEpoch;
 void rpc("nerocar_foto_corrida",{p_ride:id,p_token:token,p_known:rideVersion}).then(data=>{
  if(t!==rideEpoch||key!==rideKey)return;
  if(!data.id){rideVersion=null;rideImage=null;}
  else if(!data.unchanged){rideImage=validPhoto(data.photo)?data.photo:null;rideVersion=rideImage?data.id:null;}
  passengerPaint();
 }).catch(()=>{if(t===rideEpoch){rideVersion=null;rideImage=null;passengerPaint();}}).finally(()=>{if(t===rideEpoch)rideBusy=false;});
};
})();
