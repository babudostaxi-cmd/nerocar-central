/* Nerocar Games Chat — ephemeral, authenticated, media loaded on demand. */
(function(){
"use strict";
const E=(tag,cls,t)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(t!==undefined)x.textContent=t;return x;};
const B=(t,cls,fn)=>{const x=E("button",cls,t);x.type="button";x.addEventListener("click",fn);return x;};
const rpc=async(p_action,p={})=>{const {data,error}=await db.rpc("nerocar_games_chat",{p_action,...p});if(error)throw Error(error.message||"Falha de conexão.");return data;};
const markedRPC=async(name,p)=>{const {data,error}=await db.rpc(name,p);if(error)throw Error(error.message||"Falha de conexão.");return data;};
const fmt=t=>new Date(t).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"});
const avatar=["😎","🤠","🦊","🤖","🦁","🐺","🥷","👾"];
const kindLabel={text:"Mensagem",photo:"Foto",video:"Vídeo",audio:"Áudio",location:"Localização"};
const mimeTypes=new Set(["image/jpeg","audio/webm","audio/mp4","audio/ogg","audio/mpeg","audio/wav","video/webm","video/mp4"]);
function decode(data){if(!data||!mimeTypes.has(data.mime)||typeof data.data!=="string"||data.data.length>5600000)throw Error("Formato inválido.");const s=atob(data.data),bytes=new Uint8Array(s.length);for(let i=0;i<s.length;i++)bytes[i]=s.charCodeAt(i);return URL.createObjectURL(new Blob([bytes],{type:data.mime}));}
function mediaButton(m,admin,alive,register){const box=E("div","ngc-media"),load=B("Abrir "+(kindLabel[m.kind]||"mídia").toLowerCase(),"ngc-tool",async()=>{
 load.disabled=true;try{const r=await rpc(admin?"admin_media":"media",{p_id:m.id});if(!alive())return;const u=decode(r);register(u);const node=E(m.kind==="photo"?"img":m.kind==="video"?"video":"audio","ngc-viewer");node.src=u;if(m.kind==="photo"){node.alt="Foto enviada no chat";node.loading="lazy";}else{node.controls=true;node.preload="metadata";if(m.kind==="video")node.playsInline=true;}box.replaceChildren(node);}catch(e){if(alive()){box.append(E("small","ngc-error",e.message));load.disabled=false;}}
 });box.append(load,E("small","ngc-muted",Math.ceil((m.bytes||0)/1024)+" KB"));return box;}
function locationBlock(m){const c=E("div","ngc-location");const lat=Number(m.lat),lon=Number(m.lon);if(Number.isFinite(lat)&&Number.isFinite(lon)){const a=E("a","","📍 Ver localização compartilhada");a.href="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(lat+","+lon);a.target="_blank";a.rel="noopener noreferrer";c.append(a,E("small","ngc-muted",lat.toFixed(5)+", "+lon.toFixed(5)));}return c;}
function read64(file){return new Promise((resolve,reject)=>{const f=new FileReader();f.onerror=()=>reject(Error("Não foi possível abrir o arquivo."));f.onload=()=>resolve(String(f.result).split(",")[1]);f.readAsDataURL(file);});}
async function photo(file){if(!file||file.size>15*1024*1024)throw Error("Selecione uma foto de até 15 MB.");const url=URL.createObjectURL(file);
 try{const im=new Image();im.src=url;await new Promise((r,j)=>{if(im.complete&&im.naturalWidth)r();else{im.onload=r;im.onerror=()=>j(Error("Foto não suportada."));}});const c=document.createElement("canvas"),scale=Math.min(1,960/Math.max(im.naturalWidth,im.naturalHeight));c.width=Math.max(1,Math.round(im.naturalWidth*scale));c.height=Math.max(1,Math.round(im.naturalHeight*scale));const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);
 for(const q of [.82,.7,.55,.4]){const b=await new Promise(r=>c.toBlob(r,"image/jpeg",q));if(b&&b.size<=524288)return b;}throw Error("Foto muito grande.");}finally{URL.revokeObjectURL(url);}
}
function duration(file,kind){return new Promise((res,rej)=>{const n=document.createElement(kind==="video"?"video":"audio"),url=URL.createObjectURL(file);let done=false;const end=(err)=>{if(done)return;done=true;clearTimeout(tm);n.removeAttribute("src");URL.revokeObjectURL(url);err?rej(err):res();};const tm=setTimeout(()=>end(Error("Não foi possível verificar a duração da mídia.")),8000);n.preload="metadata";n.onloadedmetadata=()=>end(Number.isFinite(n.duration)&&n.duration<=61?null:Error("Escolha uma mídia com duração de até 60 segundos."));n.onerror=()=>end(Error("Formato de mídia não suportado."));n.src=url;});}
function inferMime(file,kind){let mime=String(file.type||"").split(";")[0].toLowerCase();if(mime==="audio/x-wav")mime="audio/wav";if(mime==="audio/x-m4a")mime="audio/mp4";if(!mime){const ext=String(file.name||"").split(".").pop().toLowerCase();mime=({mp3:"audio/mpeg",m4a:"audio/mp4",wav:"audio/wav",ogg:"audio/ogg",mp4:kind+"/mp4",webm:kind+"/webm"})[ext]||"";}return mime;}
if(document.getElementById("nrGamesAtalho")){
 const root=E("section","ngc-chat"),head=E("div","ngc-head"),title=E("div");
 title.append(E("h3","","Chat geral"),E("small","ngc-muted","Oficiais e reservas • limpa às 03h30"));const sync=B("↻","ngc-tool",()=>refresh());sync.setAttribute("aria-label","Atualizar chat");head.append(title,sync);
 const status=E("p","ngc-status","Conectando…");status.setAttribute("role","status");
 const older=B("Carregar anteriores","ngc-tool",()=>refresh(true));older.hidden=true;
 const list=E("div","ngc-list");list.setAttribute("role","log");list.setAttribute("aria-live","off");
 const replyBox=E("div","ngc-context");replyBox.hidden=true;const draftBox=E("div","ngc-context");draftBox.hidden=true;
 const controls=E("div","ngc-composer"),toolbar=E("div","ngc-tools"),form=E("form","ngc-form"),input=E("textarea","ngc-input");input.rows=2;input.maxLength=1000;input.placeholder="Digite uma mensagem…";input.setAttribute("aria-label","Mensagem");const send=B("Enviar","ngc-primary",()=>submit());form.append(input,send);form.addEventListener("submit",ev=>{ev.preventDefault();void submit();});
 const dialog=E("div","ngc-confirm");dialog.hidden=true;
 const mentionChips=E("div","ngc-mark-chips");mentionChips.hidden=true;
 const mentionPanel=E("div","ngc-mention-panel");mentionPanel.hidden=true;
 const mentionHead=E("div","ngc-mention-head"),mentionSearch=E("input","ngc-input");mentionSearch.type="search";mentionSearch.placeholder="Buscar apelido";mentionSearch.maxLength=40;mentionSearch.setAttribute("aria-label","Buscar motorista");
 const mentionResults=E("div","ngc-mention-results");mentionResults.setAttribute("aria-label","Motoristas disponíveis para marcar");
 const markButton=B("@ Marcar","ngc-tool ngc-mark-button",()=>{if(!mentionPanel.hidden)hideMention();else openMention("",null,true);});
 mentionHead.append(E("strong","","Marcar motorista"),B("×","ngc-tool",()=>hideMention()));mentionPanel.append(mentionHead,mentionSearch,mentionResults);
 const recordingPanel=E("div","ngc-recording"),recordingHead=E("div","ngc-recording-head"),recordingLabel=E("span","ngc-recording-label","Gravando áudio"),recordingClock=E("time","ngc-recording-clock","00:00 / 01:00"),recordingWave=E("div","ngc-recording-wave"),waveHint=E("small","ngc-recording-hint","");
 recordingPanel.hidden=true;recordingWave.setAttribute("aria-hidden","true");recordingClock.setAttribute("aria-label","Tempo de gravação, limite de um minuto");
 const waveBars=Array.from({length:32},()=>E("span","ngc-wave-bar"));recordingWave.append(...waveBars);recordingHead.append(recordingLabel,recordingClock);recordingPanel.append(recordingHead,recordingWave,waveHint);
 toolbar.append(markButton);controls.append(replyBox,draftBox,mentionChips,recordingPanel,toolbar,mentionPanel,form,dialog);root.append(head,status,older,list,controls);
 let active=false,epoch=0,timer=null,epochClear="",refreshing=false,busy=false,rows=[],nodes=new Map(),reply=null,draft=null,pickerUntil=0,recorder=null,stream=null,recordTimer=null,mediaGeneration=0,pages=1,marked=[],mentionSeq=0,mentionTimer=null,mentionToken=null,requestingMic=false,waveContext=null,waveSource=null,waveAnalyser=null,waveTimer=null,sendAfterRecording=false,sendStopTimer=null;
 const show=(t="",err=false)=>{status.textContent=t;status.classList.toggle("ngc-error",err);};
 const alive=t=>active&&epoch===t;
 const clearURLs=node=>{if(node?.urls)for(const url of node.urls)URL.revokeObjectURL(url);};
 function resetRows(){for(const n of nodes.values())clearURLs(n);nodes.clear();rows=[];list.replaceChildren();}
 function clearDraft(){draft=null;draftBox.replaceChildren();draftBox.hidden=true;}
 function clearReply(){reply=null;replyBox.replaceChildren();replyBox.hidden=true;}
 function paintMentions(){mentionChips.replaceChildren();mentionChips.hidden=!marked.length;for(const m of marked){const b=B("@"+m.name+" ×","ngc-chip ngc-selected-mention",()=>{marked=marked.filter(x=>x.id!==m.id);paintMentions();});b.setAttribute("aria-label","Remover marcação de "+m.name);mentionChips.append(b);}}
 function hideMention(){mentionPanel.hidden=true;mentionSeq++;clearTimeout(mentionTimer);mentionTimer=null;mentionToken=null;mentionResults.replaceChildren();}
 function clearMentions(){marked=[];paintMentions();hideMention();}
 function addMention(m,replaceToken=false){
  if(!active||!m?.id||!m?.name)return;
  if(marked.some(x=>x.id===m.id)){hideMention();return;}
  if(marked.length>=5){show("Você pode marcar até 5 motoristas por mensagem.",true);return;}
  marked.push({id:m.id,name:m.name});paintMentions();
  if(replaceToken&&mentionToken){const {start,end,value}=mentionToken;if(input.value.slice(start,end)===value){input.value=input.value.slice(0,start)+input.value.slice(end);input.setSelectionRange?.(start,start);}}
  hideMention();input.focus();
 }
 async function searchMentions(q){const t=epoch,n=++mentionSeq;mentionResults.replaceChildren(E("small","ngc-muted","Buscando motoristas…"));try{const people=await markedRPC("nerocar_games_chat_people",{p_search:q.trim()});if(!alive(t)||n!==mentionSeq||mentionPanel.hidden)return;mentionResults.replaceChildren();
   const options=(Array.isArray(people)?people:[]).filter(p=>!marked.some(x=>x.id===p.id));if(!options.length){mentionResults.append(E("small","ngc-muted","Nenhum motorista encontrado."));return;}
   for(const p of options){const b=B("@"+p.name,"ngc-mention-person",()=>addMention(p,true));const av=E("span","ngc-avatar",avatar[(Number(p.avatar)||1)-1]||avatar[0]);const copy=E("span","ngc-mention-person-copy");copy.append(E("strong","","@"+p.name),E("small","ngc-muted",p.online?"● Na sala":"Fora da sala"));b.replaceChildren(av,copy);mentionResults.append(b);}
  }catch(e){if(alive(t)&&n===mentionSeq&&!mentionPanel.hidden)mentionResults.replaceChildren(E("small","ngc-error",e.message));}}
 function openMention(q="",token=null,focus=false){if(!active)return;mentionToken=token;mentionPanel.hidden=false;mentionSearch.value=q;if(focus)mentionSearch.focus();clearTimeout(mentionTimer);mentionSeq++;mentionTimer=setTimeout(()=>void searchMentions(q),120);}
 mentionSearch.addEventListener("input",()=>{clearTimeout(mentionTimer);mentionSeq++;mentionTimer=setTimeout(()=>void searchMentions(mentionSearch.value),180);});
 input.addEventListener("input",()=>{const end=input.selectionStart??input.value.length,match=input.value.slice(0,end).match(/(?:^|\s)@([^@\n]{0,20})$/);if(match){const value="@"+match[1];openMention(match[1],{start:end-value.length,end,value},false);}else if(mentionToken)hideMention();});
 // Measure the microphone signal; never route it to the speakers.
 function openWaveContext(){try{const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)return;waveContext=new AudioCtx();waveContext.resume()?.catch(()=>{});}catch{waveContext=null;}}
 function closeWave(){
  clearInterval(waveTimer);waveTimer=null;
  try{waveSource?.disconnect();}catch{}try{waveAnalyser?.disconnect();}catch{}
  waveSource=null;waveAnalyser=null;
  const ctx=waveContext;waveContext=null;if(ctx&&ctx.state!=="closed")try{ctx.close()?.catch(()=>{});}catch{}
  recordingPanel.hidden=true;recordingClock.textContent="00:00 / 01:00";waveHint.textContent="";
  for(const bar of waveBars)bar.style?.setProperty("height","3px");
 }
 function startWave(st){
  const started=Date.now(),history=new Array(waveBars.length).fill(0);
  recordingPanel.hidden=false;recordingClock.textContent="00:00 / 01:00";
  let samples=null;
  if(waveContext){try{waveAnalyser=waveContext.createAnalyser();waveAnalyser.fftSize=1024;waveSource=waveContext.createMediaStreamSource(st);waveSource.connect(waveAnalyser);samples=new Uint8Array(waveAnalyser.fftSize);waveContext.resume()?.catch(()=>{});}catch{waveAnalyser=null;}}
  const update=()=>{
   const seconds=Math.min(60,Math.floor((Date.now()-started)/1000));
   recordingClock.textContent=String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0")+" / 01:00";
   if(!waveAnalyser||!samples||waveContext?.state!=="running"){waveHint.textContent="Visualização indisponível • gravação em andamento";return;}
   try{
    waveAnalyser.getByteTimeDomainData(samples);
    let sum=0,peak=0;for(const sample of samples){const v=Math.abs((sample-128)/128);sum+=v*v;peak=Math.max(peak,v);}
    const level=Math.min(1,Math.max(Math.sqrt(sum/samples.length)*3,peak*.65));
    history.shift();history.push(level);for(let i=0;i<waveBars.length;i++)waveBars[i].style?.setProperty("height",(3+Math.round(history[i]*37))+"px");
    waveHint.textContent="Fale perto do microfone";
   }catch{waveAnalyser=null;waveHint.textContent="Visualização indisponível • gravação em andamento";}
  };
  update();waveTimer=setInterval(update,80);
 }
 function releaseRecording(discard=true){mediaGeneration++;requestingMic=false;sendAfterRecording=false;clearTimeout(sendStopTimer);sendStopTimer=null;send.disabled=busy;clearTimeout(recordTimer);recordTimer=null;if(recorder&&recorder.state!=="inactive"){if(discard)recorder.onstop=null;try{recorder.stop();}catch{}}recorder=null;stream?.getTracks().forEach(t=>t.stop());stream=null;closeWave();recBtn.disabled=false;recBtn.textContent="🎙 Áudio";}
 function stop(){if(!active)return;active=false;epoch++;clearInterval(timer);timer=null;refreshing=false;busy=false;pickerUntil=0;releaseRecording();resetRows();clearDraft();clearReply();clearMentions();input.value="";dialog.hidden=true;dialog.replaceChildren();epochClear="";pages=1;root.remove();}
 function setReply(m){reply=m;replyBox.replaceChildren(E("span","","Respondendo a "+m.name+": "+(m.body||kindLabel[m.kind]||"Mensagem")),B("×","ngc-tool",clearReply));replyBox.hidden=false;input.focus();}
 function setDraft(kind,file,mime){draft={kind,file,mime};draftBox.replaceChildren(E("span","",kindLabel[kind]+" pronta • "+Math.ceil(file.size/1024)+" KB"),B("×","ngc-tool",clearDraft));draftBox.hidden=false;}
 function askDelete(m){dialog.replaceChildren(E("strong","","Excluir para todos?"),E("p","ngc-muted",m.mine?"A mensagem será ocultada para todos.":"Informe o motivo. O Super ADM poderá julgar e restaurar a mensagem."));const reason=E("input","ngc-input");reason.placeholder="Motivo da exclusão";reason.maxLength=180;if(!m.mine)dialog.append(reason);const actions=E("div","ngc-tools");actions.append(B("Cancelar","ngc-tool",()=>{dialog.hidden=true;dialog.replaceChildren();}),B("Excluir para todos","ngc-danger",async()=>{if(!m.mine&&reason.value.trim().length<3){reason.focus();show("Informe o motivo da exclusão.",true);return;}dialog.hidden=true;await action("delete",{p_id:m.id,p_body:reason.value.trim()});}));dialog.append(actions);dialog.hidden=false;dialog.scrollIntoView({block:"nearest",behavior:"smooth"});}
 async function action(name,args){if(!active||busy)return;const t=epoch;busy=true;try{await rpc(name,args);if(alive(t)){await refresh();if(name==="appeal")show("Revisão solicitada ao Super ADM.");}}catch(e){if(alive(t))show(e.message,true);}finally{if(alive(t))busy=false;}}
 function chatProfileTarget(node,id,name){
  if(!id||typeof window.nrGamesOpenProfile!=="function")return node;
  node.className+=" ng-profile-link";node.tabIndex=0;node.setAttribute("role","button");node.setAttribute("aria-label","Ver perfil de "+(name||"Motorista"));node.title="Ver perfil de "+(name||"Motorista");
  const open=e=>{e?.stopPropagation?.();window.nrGamesOpenProfile(id,node);};
  node.addEventListener("click",open);node.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open(e);}});
  return node;
 }
 function renderMessage(m){
  const card=E("article","ngc-message"+(m.mine?" ngc-mine":"")+(m.deleted?" ngc-deleted":"")+(m.mentioned_me&&!m.deleted?" ngc-mentioned-me":""));const h=E("div","ngc-msghead");const face=E("span","ngc-avatar",avatar[(Number(m.avatar)||1)-1]||avatar[0]),sender=E("strong","",m.name||"Motorista");if(!m.deleted&&m.sender_member){chatProfileTarget(face,m.sender_member,m.name);chatProfileTarget(sender,m.sender_member,m.name);}h.append(face,sender,E("time","ngc-muted",fmt(m.at)));card.append(h);
  const rec={element:card,signature:JSON.stringify(m),urls:[]};const isAlive=()=>active&&nodes.get(m.id)===rec&&Date.parse(m.expires)>Date.now();
  if(m.deleted){card.append(E("p","ngc-muted",m.verdict==="justa"?"Mensagem excluída • decisão do Super ADM":"Mensagem excluída para todos"));if(m.can_appeal&&!m.verdict){if(m.appealed)card.append(E("small","ngc-muted","Revisão solicitada"));else card.append(B("Solicitar revisão","ngc-tool",()=>action("appeal",{p_id:m.id})));}return rec;}
  if(m.mentioned_me)card.append(E("span","ngc-mentioned-label","@ Você foi marcado"));
  if(Array.isArray(m.mentions)&&m.mentions.length){const tags=E("div","ngc-message-mentions");for(const tag of m.mentions)tags.append(chatProfileTarget(E("span","ngc-mention-tag","@"+tag.name),tag.id,tag.name));card.append(tags);}
  if(m.reply)card.append(E("blockquote","ngc-reply",m.reply.name+": "+m.reply.body));
  if(m.body&&m.body!==(m.mentions||[]).map(z=>"@"+z.name).join(" "))card.append(E("p","ngc-content",m.body));
  if(m.kind==="location")card.append(locationBlock(m));else if(["photo","audio","video"].includes(m.kind))card.append(mediaButton(m,false,isAlive,u=>rec.urls.push(u)));
  if(m.verdict==="injusta")card.append(E("small","ngc-restored","✓ Restaurada pelo Super ADM"));
  const reaction=E("div","ngc-reactions");for(const r of m.reactions||[]){reaction.append(B(r.emoji+" "+r.count,"ngc-chip"+(r.mine?" ngc-picked":""),()=>action("react",{p_id:m.id,p_emoji:r.emoji})));}card.append(reaction);
  const actions=E("details","ngc-message-actions");actions.append(E("summary","","Opções ▾"));const choices=E("div","ngc-tools");
  choices.append(B("Responder","ngc-tool",()=>setReply(m)));
  if(!m.mine&&m.sender_member)choices.append(B("@ Marcar pessoa","ngc-tool",()=>addMention({id:m.sender_member,name:m.name})));
  for(const em of ["👍","😂","❤️","🔥","👏"])choices.append(B(em,"ngc-chip",()=>action("react",{p_id:m.id,p_emoji:em})));
  if(!m.verdict)choices.append(B("Excluir para todos","ngc-danger",()=>askDelete(m)));
  actions.append(choices);card.append(actions);return rec;
 }
 function render(next,olderLoad=false){const atEnd=list.scrollHeight-list.scrollTop-list.clientHeight<90;const oldHeight=list.scrollHeight;const oldScroll=list.scrollTop;const ids=new Set(next.map(m=>m.id));for(const [id,n] of nodes){if(!ids.has(id)){clearURLs(n);n.element.remove();nodes.delete(id);}}
  for(const m of next){let n=nodes.get(m.id);if(!n||n.signature!==JSON.stringify(m)){if(n){clearURLs(n);n.element.remove();}n=renderMessage(m);nodes.set(m.id,n);}}
  const els=next.map(m=>nodes.get(m.id).element);for(let i=0;i<els.length;i++){if(list.children[i]!==els[i])list.insertBefore(els[i],list.children[i]||null);}
  if(!next.length)list.replaceChildren(E("p","ngc-empty","Nenhuma mensagem. Inicie a conversa!"));else for(const x of list.querySelectorAll(".ngc-empty"))x.remove();
  if(olderLoad)list.scrollTop=oldScroll+list.scrollHeight-oldHeight;else if(atEnd||!rows.length)list.scrollTop=list.scrollHeight;
  rows=next;
 }
 async function refresh(previous=false){if(!active||refreshing)return;const t=epoch;refreshing=true;try{
  const x=await rpc("list");if(!alive(t))return;const reset=epochClear&&epochClear!==x.clear_at;if(reset){resetRows();clearReply();pages=1;}epochClear=x.clear_at;
  if(previous&&!reset)pages=Math.min(pages+1,10);
  let fresh=x.rows||[],next=fresh,hasMore=fresh.length===60;
  for(let page=1;page<pages&&hasMore;page++){const earlier=await rpc("list",{p_before:next[0].at});if(!alive(t))return;if(earlier.clear_at!==epochClear){resetRows();pages=1;epochClear=earlier.clear_at;next=[];hasMore=false;break;}fresh=earlier.rows||[];next=[...fresh,...next];hasMore=fresh.length===60;}
  render(next,previous&&!reset);older.hidden=!hasMore||pages>=10;if(!recorder&&!requestingMic&&!draft)show("Chat conectado • limpeza às 03h30");
 }catch(e){if(alive(t)){resetRows();show(e.message,true);}}finally{if(alive(t))refreshing=false;}}
 async function submit(){if(!active||busy)return;if(requestingMic){show("Aguarde a autorização do microfone.");return;}if(recorder){if(sendAfterRecording)return;const r=recorder,t=epoch;sendAfterRecording=true;send.disabled=true;recBtn.disabled=true;show("Finalizando gravação para enviar…");clearTimeout(recordTimer);recordTimer=null;sendStopTimer=setTimeout(()=>{if(alive(t)&&recorder===r&&sendAfterRecording){releaseRecording();show("Não foi possível finalizar o áudio. Grave novamente.",true);}},8000);try{if(r.state!=="inactive")r.stop();}catch(e){releaseRecording();show("Não foi possível finalizar a gravação.",true);}return;}const body=input.value.trim(),file=draft,targets=marked.map(x=>x.id);if(!body&&!file&&!targets.length){show("Digite uma mensagem ou selecione uma mídia.",true);return;}const t=epoch;busy=true;send.disabled=true;try{let p={p_kind:file?.kind||"text",p_body:body,p_reply:reply?.id||null};if(file){show("Enviando mídia…");p.p_mime=file.mime;p.p_media=await read64(file.file);}if(!alive(t))return;if(targets.length)await markedRPC("nerocar_games_chat_send_marked",{...p,p_mentions:targets});else await rpc("send",p);if(alive(t)){input.value="";clearDraft();clearReply();clearMentions();await refresh();}}catch(e){if(alive(t))show(e.message,true);}finally{if(alive(t)){busy=false;send.disabled=false;}}}
 function choose(source){
  if(!active||busy||recorder||requestingMic)return;
  pickerUntil=Date.now()+(source==="camera"?600000:120000);
  const f=inputs[source];f.value="";f.click();
 }
 const inputs={};
 for(const [source,kind,accept,label] of [["camera","photo","image/*","📷"],["photo","photo","image/*","🖼 Foto"],["video","video","video/*","🎥 Vídeo"],["audio","audio","audio/*","🎵 Arquivo"]]){
  const f=E("input");f.type="file";f.accept=accept;f.hidden=true;inputs[source]=f;
  if(source==="camera"){
   // Android WebView exposes this capture hint as FileUploadNeeded.isCaptureEnabled.
   // The native APK routes that request to Camera.TakePicture, not to the gallery.
   f.setAttribute("capture","environment");
   const camera=B(label,"ngc-tool ngc-camera",()=>choose(source));camera.setAttribute("aria-label","Abrir câmera do celular");camera.title="Tirar foto";form.prepend(camera);toolbar.append(f);
  }else toolbar.append(B(label,"ngc-tool",()=>choose(source)),f);
  f.addEventListener("cancel",()=>{pickerUntil=0;});
  f.addEventListener("change",async()=>{pickerUntil=0;let file=f.files?.[0];if(!file||!active)return;const t=epoch;try{show("Preparando "+kindLabel[kind].toLowerCase()+"…");if(kind==="photo")file=await photo(file);else{if(file.size>(kind==="audio"?2097152:4194304))throw Error("Limite: "+(kind==="audio"?"2 MB de áudio":"4 MB de vídeo")+".");await duration(file,kind);}const mime=kind==="photo"?"image/jpeg":inferMime(file,kind);if(!mimeTypes.has(mime)||!mime.startsWith(kind==="photo"?"image/":kind+"/"))throw Error("Formato não suportado.");if(alive(t)){setDraft(kind,file,mime);show("Mídia pronta. Toque em Enviar.");}}catch(e){if(alive(t))show(e.message,true);}});
 }
 const recBtn=B("🎙 Áudio","ngc-tool",async()=>{
  if(!active||busy||requestingMic||sendAfterRecording)return;
  if(recorder){if(recorder.state==="recording")recorder.stop();return;}
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){show("Gravação indisponível neste aparelho. Use Arquivo para enviar um áudio.",true);return;}
  const t=epoch,g=++mediaGeneration;requestingMic=true;recBtn.disabled=true;pickerUntil=Date.now()+30000;
  // Start the context during the tap to respect mobile autoplay restrictions.
  show("Aguardando microfone…");openWaveContext();
  try{
   const st=await navigator.mediaDevices.getUserMedia({audio:true});
   if(!alive(t)||g!==mediaGeneration){st.getTracks().forEach(x=>x.stop());return;}
   pickerUntil=0;requestingMic=false;recBtn.disabled=false;stream=st;
   const mime=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(m=>MediaRecorder.isTypeSupported(m));
   const r=mime?new MediaRecorder(st,{mimeType:mime,audioBitsPerSecond:64000}):new MediaRecorder(st);recorder=r;const chunks=[];
   r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   r.onstop=()=>{
    st.getTracks().forEach(x=>x.stop());
    if(!alive(t)||g!==mediaGeneration||recorder!==r)return;
    const autoSend=sendAfterRecording;sendAfterRecording=false;clearTimeout(sendStopTimer);sendStopTimer=null;clearTimeout(recordTimer);recordTimer=null;recorder=null;stream=null;closeWave();recBtn.disabled=false;send.disabled=false;recBtn.textContent="🎙 Áudio";
    const mime=String(r.mimeType||chunks[0]?.type||"").split(";")[0];const file=new Blob(chunks,{type:mime});
    if(file.size>2097152||!mimeTypes.has(mime)||!file.size){show("Áudio inválido ou acima de 2 MB.",true);return;}
    setDraft("audio",file,mime);if(autoSend){show("Enviando áudio…");void submit();}else show("Áudio pronto. Toque em Enviar.");
   };
   r.onerror=()=>{if(alive(t)&&g===mediaGeneration){releaseRecording();show("Não foi possível gravar áudio.",true);}};
   r.start();recBtn.textContent="⏹ Parar";show("Gravando áudio… toque em Enviar para finalizar e enviar (máx. 60 s).");recordTimer=setTimeout(()=>{if(r.state==="recording")r.stop();},60000);startWave(st);
  }catch(e){if(!alive(t)||g!==mediaGeneration)return;pickerUntil=0;releaseRecording();show(e?.name==="NotAllowedError"?"Permita o microfone nas configurações do aplicativo.":"Microfone não disponível. Use Arquivo para escolher um áudio.",true);}
 });toolbar.prepend(recBtn);
 toolbar.append(B("📍 Localização","ngc-tool",()=>{dialog.replaceChildren(E("strong","","Compartilhar sua localização atual?"),E("p","ngc-muted","Todos os motoristas no chat poderão ver a posição. Envie somente se desejar."));const a=E("div","ngc-tools");a.append(B("Cancelar","ngc-tool",()=>{dialog.hidden=true;}),B("Compartilhar","ngc-primary",()=>{dialog.hidden=true;if(!navigator.geolocation){show("Localização indisponível.",true);return;}const t=epoch;pickerUntil=Date.now()+25000;show("Obtendo localização…");navigator.geolocation.getCurrentPosition(p=>{pickerUntil=0;if(alive(t))void action("send",{p_kind:"location",p_lat:p.coords.latitude,p_lon:p.coords.longitude,p_body:""});},()=>{pickerUntil=0;if(alive(t))show("Não foi possível obter a localização.",true);},{enableHighAccuracy:false,timeout:20000,maximumAge:0});}));dialog.append(a);dialog.hidden=false;dialog.scrollIntoView({block:"nearest"});}));
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&pickerUntil)setTimeout(()=>{pickerUntil=0;},1500);});
 window.nrGamesChat={mount(parent){parent.append(root);if(active)return;active=true;epoch++;send.disabled=false;show("Conectando…");void refresh();timer=setInterval(()=>{if(active&&!document.hidden&&!busy)void refresh();},4000);},stop,keepOnBackground:()=>active&&Date.now()<pickerUntil};
}
const adminList=document.getElementById("nrChatAdminLista");
if(adminList){
 const msg=document.getElementById("nrChatAdminMsg");let seq=0,timer=null,urls=[],busy=false,clearAt=0;
 const clear=()=>{for(const url of urls)URL.revokeObjectURL(url);urls=[];adminList.replaceChildren();};
 const allowed=()=>typeof admPerfil!=="undefined"&&admPerfil?.nivel==="super_admin"&&admPerfil.ativo&&!admPerfil.alterar_senha;
 const stop=()=>{seq++;clearInterval(timer);timer=null;clear();msg.textContent="";busy=false;clearAt=0;};
 async function load(){if(!allowed()||busy)return;const t=seq;busy=true;msg.textContent="Consultando exclusões…";try{const r=await rpc("admin_list");if(t!==seq||!allowed())return;clear();clearAt=Date.parse(r.clear_at);const rows=r.rows||[];msg.textContent=rows.length+" exclusão(ões) neste ciclo • limpeza às 03h30";if(!rows.length)adminList.append(E("p","ngc-empty","Nenhuma exclusão aguardando análise."));
  for(const m of rows){const card=E("article","ngc-admin-card");card.append(E("h3","",m.sender_real+" ("+m.name+")"),E("small","ngc-muted","Excluída por "+m.deleted_real+" ("+m.deleted_name+") às "+fmt(m.removed_at)),E("p","ngc-content","Motivo: "+m.reason));if(m.appealed)card.append(E("strong","ngc-restored","⚑ Autor solicitou revisão"));if(Array.isArray(m.mentions)&&m.mentions.length){const tags=E("div","ngc-message-mentions");for(const tag of m.mentions)tags.append(E("span","ngc-mention-tag","@"+tag.name));card.append(tags);}if(m.body)card.append(E("blockquote","ngc-reply",m.body));if(m.kind==="location")card.append(locationBlock(m));else if(["photo","audio","video"].includes(m.kind))card.append(mediaButton(m,true,()=>t===seq&&allowed()&&Date.parse(m.expires)>Date.now(),u=>urls.push(u)));
   if(m.verdict)card.append(E("p","",m.verdict==="justa"?"✓ Exclusão considerada justa":"✓ Exclusão considerada injusta • mensagem restaurada"),E("small","ngc-muted",m.review_note||""));
   else{const note=E("textarea","ngc-input");note.placeholder="Observação do Super ADM (opcional)";note.maxLength=500;const bar=E("div","ngc-tools");const judge=async verdict=>{if(!allowed()||busy||seq!==t)return;busy=true;try{await rpc("review",{p_id:m.id,p_kind:verdict,p_body:note.value.trim()});if(seq===t){busy=false;await load();}}catch(e){if(seq===t)msg.textContent=e.message;}finally{if(seq===t)busy=false;}};
    bar.append(B("Justa • manter excluída","ngc-danger",()=>judge("justa")),B("Injusta • restaurar","ngc-primary",()=>judge("injusta")));card.append(note,bar);}
   adminList.append(card);
  }
 }catch(e){if(t===seq)msg.textContent=e.message;}finally{if(t===seq)busy=false;}}
 window.nrChatAdminAbrir=()=>{stop();if(allowed()){void load();timer=setInterval(()=>{if(!allowed()||document.getElementById("categoriaChatGames").classList.contains("hidden"))stop();else if(clearAt&&Date.now()>=clearAt){clear();clearAt=0;void load();}},4000);}};
 window.nrChatAdminFechar=stop;
 document.getElementById("nrChatAdminAtualizar").addEventListener("click",()=>load());
}
})();
