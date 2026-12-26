/* Nerocar Games — isolated from trip, queue and repasse logic. */
(function(){
 "use strict";
 const shortcut=document.getElementById("nrGamesAtalho");
 if(!shortcut)return;
 const clientMode=shortcut.dataset.ngRole==="passenger";
 const chatAllowed=()=>!clientMode&&data?.me?.role!=="passenger";
 const gameNames={velha:"Jogo da velha",damas:"Damas brasileiras",domino:"Dominó",conecta4:"Conecte 4"};
 const gameIcons={velha:"✕○",damas:"♛",domino:"⚃",conecta4:"●"};
 const gameName=g=>gameNames[g]||gameNames.velha;
 const gameRules={
  velha:["Objetivo: alinhe 3 símbolos iguais na horizontal, vertical ou diagonal.","Toque em uma casa vazia na sua vez. Cada jogador coloca X ou O.","Se as nove casas forem preenchidas sem uma linha vencedora, haverá empate. O tempo é de 20 segundos por jogada; ao terminar, passa a vez."],
  damas:["Objetivo: capture todas as peças do adversário ou deixe-o sem jogadas.","Peças comuns andam uma casa na diagonal para frente e capturam tanto para frente quanto para trás.","A captura é obrigatória. Havendo várias opções, é preciso capturar a maior quantidade possível de peças, continuando com a mesma peça até completar a sequência.","A dama percorre quantas casas livres quiser na diagonal, nos dois sentidos. Ao capturar, pode parar em uma casa livre depois da peça adversária, respeitando a maior sequência.","As peças capturadas ficam no tabuleiro até o fim da sequência. A peça comum só vira dama se terminar a jogada na última fileira.","Há empate por três repetições da mesma posição ou 20 jogadas consecutivas de dama por jogador sem captura nem movimento de peça comum. O tempo é de 45 segundos por jogada; ao terminar, a máquina realiza uma jogada legal."],
  domino:["Mesa de quatro cadeiras: com 2, 3 ou 4 jogadores, cada um recebe sete pedras; sobram 14, 7 ou 0 no monte.","Com pelo menos dois sentados, a rodada inicia automaticamente em 30 segundos. Quem sentar depois acompanha a mesa e joga somente na rodada seguinte.","Objetivo: seja o primeiro a jogar todas as suas sete peças.","Escolha uma peça que combine com uma das pontas da mesa, depois toque em Esquerda ou Direita. A primeira peça pode ser qualquer uma.","Se não houver encaixe, compre do monte; se o monte estiver vazio, passe a vez. Se todos ficarem bloqueados, ganha quem somar menos pontos nas pedras restantes; valores iguais dão empate. O tempo é de 40 segundos; ao terminar, a máquina joga, compra ou passa conforme as regras."],
  conecta4:["Objetivo: coloque quatro peças da sua cor em linha, horizontal, vertical ou diagonal.","Toque em uma coluna: sua peça cai na posição livre mais baixa.","Não é possível jogar numa coluna cheia. Se o tabuleiro encher sem vencedor, haverá empate. O tempo é de 30 segundos; ao terminar, a máquina escolhe uma coluna disponível."]
 };
 function rulebook(game=null){
  const book=el("details","ng-rulebook");book.append(el("summary","",game?"📖 Como jogar • "+gameName(game):"📖 Instruções dos jogos"));
  const list=el("div","ng-rules-list");
  for(const g of game?[game]:Object.keys(gameNames)){const card=el("article","ng-rule-card");if(!game)card.append(el("h4","",gameIcons[g]+" "+gameName(g)));for(const p of gameRules[g]||gameRules.velha)card.append(el("p","",p));list.append(card);}
  if(!game)list.append(el("small","ng-muted","Escolha uma modalidade e sente em uma mesa. No Dominó a rodada começa automaticamente; nos demais jogos o adversário aceita o desafio. Não há apostas. Se sair durante uma partida, ela poderá ser retomada."));
  book.append(list);return book;
 }
 let selectedPiece=null,selectionKey="",selectedGame=null;
 const avatars=[
  {icon:"😎",name:"Piloto",color:"#e9b940"},
  {icon:"🤠",name:"Estradeiro",color:"#c19362"},
  {icon:"🦊",name:"Raposa",color:"#f48852"},
  {icon:"🤖",name:"Robô",color:"#6ecdd5"},
  {icon:"🦁",name:"Leão",color:"#f4c34b"},
  {icon:"🐺",name:"Lobo",color:"#a4b6d4"},
  {icon:"🥷",name:"Ninja",color:"#8b86e2"},
  {icon:"👾",name:"Pixel",color:"#c488f7"}
 ];
 const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
 const button=(label,cls,fn)=>{const b=el("button",cls,label);b.type="button";b.addEventListener("click",fn);return b;};
 const pane=el("section","ng-panel");pane.setAttribute("role","dialog");pane.setAttribute("aria-modal","true");pane.setAttribute("aria-label","Nerocar Games");
 const overlay=el("div","ng-overlay");overlay.hidden=true;
 const header=el("header","ng-header");
 const brand=el("div","ng-brand"),brandTitle=el("h2","","Sala de jogos");brand.append(el("span","ng-brand-small","NEROCAR GAMES"),brandTitle);
 const close=button("×","ng-close",()=>closeCurrent());close.setAttribute("aria-label","Fechar jogos");
 const audioTools=el("div","ng-audio-tools"),audioToggle=button("🔊","ng-audio-toggle",()=>{muted=!muted;if(!muted&&vol===0)vol=35;saveAudio();muted?stopAudio():startAudio();});
 audioToggle.setAttribute("aria-label","Ativar ou silenciar som");
 const bars=el("span","ng-audio-bars");bars.setAttribute("aria-hidden","true");for(let j=0;j<4;j++)bars.append(el("i",""));
 const volumeInput=el("input","ng-audio-volume");volumeInput.type="range";volumeInput.min="0";volumeInput.max="100";volumeInput.step="5";volumeInput.setAttribute("aria-label","Volume dos jogos");volumeInput.title="Volume dos jogos";
 volumeInput.addEventListener("input",()=>{vol=+volumeInput.value;muted=vol===0;saveAudio();muted?stopAudio():startAudio();});
 audioTools.append(audioToggle,bars,volumeInput);header.append(brand,audioTools,close);
 const notice=el("p","ng-notice");notice.setAttribute("role","status");notice.setAttribute("aria-live","polite");
 const body=el("div","ng-body");pane.append(header,notice,body);
 const rankLayer=el("div","ng-rank-layer");rankLayer.hidden=true;
 const rankPanel=el("section","ng-panel ng-rank-popup");rankPanel.setAttribute("role","dialog");rankPanel.setAttribute("aria-modal","true");rankPanel.setAttribute("aria-label","Ranking Nerocar Games");
 const rankHeader=el("header","ng-header ng-rank-popup-header");
 const rankTitle=el("div","ng-brand");rankTitle.append(el("span","ng-brand-small","NEROCAR GAMES"),el("h2","","🏆 Ranking"));
 const rankClose=button("×","ng-close ng-rank-close",()=>closeRanking());rankClose.setAttribute("aria-label","Fechar ranking");
 rankHeader.append(rankTitle,rankClose);
 const rankBody=el("div","ng-body ng-rank-popup-body");rankPanel.append(rankHeader,rankBody);rankLayer.append(rankPanel);
 const profileLayer=el("div","ng-profile-layer");profileLayer.hidden=true;
 const profilePanel=el("section","ng-panel ng-profile-popup");profilePanel.setAttribute("role","dialog");profilePanel.setAttribute("aria-modal","true");profilePanel.setAttribute("aria-label","Perfil do jogador");
 const profileHeader=el("header","ng-header ng-profile-header"),profileBrand=el("div","ng-brand"),profileTitle=el("h2","","Perfil do jogador");
 profileBrand.append(el("span","ng-brand-small","NEROCAR GAMES"),profileTitle);
 const profileBack=button("‹","ng-close ng-profile-back",()=>openDirectory(null,directoryQuery));profileBack.hidden=true;profileBack.setAttribute("aria-label","Voltar à lista de perfis");
 const profileClose=button("×","ng-close",()=>closeProfile());profileClose.setAttribute("aria-label","Fechar perfil");
 const profileBody=el("div","ng-body ng-profile-body");
 const profileFooter=el("div","ng-profile-match-footer");profileFooter.hidden=true;
 const profileReturn=button("‹ Voltar à partida","ng-primary ng-profile-return",()=>closeProfile());profileReturn.setAttribute("aria-label","Voltar à partida sem sair do jogo");profileFooter.append(profileReturn);
 profileHeader.append(profileBack,profileBrand,profileClose);profilePanel.append(profileHeader,profileBody,profileFooter);profileLayer.append(profilePanel);
 const resultLayer=el("div","ng-finale-layer");resultLayer.hidden=true;resultLayer.setAttribute("role","dialog");resultLayer.setAttribute("aria-modal","true");resultLayer.setAttribute("aria-label","Resultado da partida");
 overlay.append(pane,rankLayer,profileLayer,resultLayer);document.body.append(overlay);
 let enabled=false,opened=false,joined=false,waiting=false,inFlight=false,pending=null,lastRankAt=0,epoch=0,timer=null,data=null,ranking=null,view="room",lastDraw="",currentMatch="",msg="",rankMode="weekly",resignConfirm=false,nicknameDraft=null,rankVisible=false,rankOffered=false,rankTab=null,pendingResignId=null;
 let lastFullGame="",matchReactionsOpen=false;
 let finaleKey="",finaleDismissed="",finaleBusy=false,finaleError="",finaleAction=null,finaleMessage=null;
 let profileVisible=false, profileSeq=0, profileOrigin=null, profileMode="", profileSearchTimer=null, directoryQuery="";
 const allowed=()=>enabled&&(typeof window.nrGamesWorkAllowed==="function"?window.nrGamesWorkAllowed():["waiting","outside"].includes(typeof nrEstadoFila!=="undefined"?nrEstadoFila:null)&&!document.body.classList.contains("modo-corrida")&&!document.getElementById("conta")?.classList.contains("hidden")&&(document.getElementById("nrRepReceber")?.classList.contains("hidden")!==false));
 // Arena audio (original synthesized sounds) and match-only extras.
 let vol=35,muted=false,ctx=null,gain=null,music=null,step=0,voices=new Set();
 try{const p=JSON.parse(localStorage.getItem("ng-audio")||"null");if(p&&Number.isFinite(p.vol)){vol=Math.max(0,Math.min(100,p.vol));muted=!!p.muted;}}catch(_){}
 const soundOK=()=>opened&&!document.hidden&&view!=="chat"&&!muted&&vol>0;
 function saveAudio(){try{localStorage.setItem("ng-audio",JSON.stringify({vol,muted}));}catch(_){}}
 function audioUI(){volumeInput.value=String(vol);audioToggle.textContent=muted||!vol?"🔇":"🔊";audioToggle.setAttribute("aria-pressed",String(!muted&&vol>0));audioTools.classList.toggle("ng-sounding",!!music&&soundOK());if(gain)gain.gain.setTargetAtTime(muted?0:vol/100*.25,ctx.currentTime,.025);}
 function note(f,t,d,type="triangle",a=.2){if(!soundOK()||ctx?.state!=="running")return;try{const o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(a,t+.015);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g);g.connect(gain);voices.add(o);o.onended=()=>{voices.delete(o);o.disconnect();g.disconnect();};o.start(t);o.stop(t+d+.03);}catch(_){}}
 function fx(k){if(!soundOK()||ctx?.state!=="running")return;const p={open:[392,523.25,659.25,783.99],start:[523.25,659.25,783.99],move:[659.25,523.25],win:[523.25,659.25,783.99,1046.5],loss:[392,329.63,261.63],draw:[440,523.25],meme:[587.33,880,698.46],tick:[880],medal:[523.25,659.25,783.99,1046.5,1318.51],invite:[440,660,880]};(p[k]||p.move).forEach((f,i)=>note(f,ctx.currentTime+.02+i*.11,(k==="win"||k==="medal")?.38:.2,"triangle",.28));}
 function beat(){if(!soundOK()||ctx?.state!=="running")return;const n=[261.63,329.63,392,493.88,293.66,349.23,440,523.25,220,329.63,440,493.88,196,293.66,392,440],i=step++%n.length,t=ctx.currentTime+.02;note(n[i],t,.36,"triangle",.085);if(i%4===0)note(n[i]/2,t,.66,"sine",.15);if(i%2===1)note(n[i]*2,t+.11,.12,"sine",.035);}
 function startAudio(opening=false){if(!soundOK()){audioUI();return;}try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;if(!ctx){ctx=new C();gain=ctx.createGain();gain.gain.value=vol/100*.25;gain.connect(ctx.destination);}audioUI();Promise.resolve(ctx.resume()).then(()=>{if(!soundOK()||ctx.state!=="running")return;if(!music){step=0;beat();music=setInterval(beat,410);}if(opening)fx("open");audioUI();}).catch(()=>{});}catch(_){}}
 function stopAudio(){clearInterval(music);music=null;for(const o of voices){try{o.stop();}catch(_){}}voices.clear();audioUI();}
 function matchFx(prev,m,me){if(!m)return;if(m.status==="invited"&&prev?.id!==m.id)fx("invite");else if(m.status==="playing"&&(prev?.id!==m.id||prev?.status!=="playing"))fx("start");else if(m.status==="finished"&&prev?.id===m.id&&prev.status==="playing"){const k=m.winner===me?.id?"win":m.winner?"loss":"draw";fx(k);}else if(m.status==="playing"&&prev?.id===m.id&&(prev.board!==m.board||prev.turn!==m.turn||JSON.stringify(prev.game_state)!==JSON.stringify(m.game_state)))fx("move");}
 audioUI();
  // Medals per modality use the server's finished-match data and persisted acknowledgements.
 const medalTiers=[{n:1,name:"Bronze",icon:"🥉",color:"bronze"},{n:5,name:"Prata",icon:"🥈",color:"silver"},{n:10,name:"Ouro",icon:"🥇",color:"gold"},{n:50,name:"Diamante",icon:"💎",color:"diamond"},{n:100,name:"Mestre",icon:"👑",color:"master"}];
 const medalWins=(stats,g)=>Math.max(0,Math.trunc(Number(stats?.[g]?.wins)||0));
 const highestMedal=w=>medalTiers.filter(t=>w>=t.n).slice(-1)[0]||null;
 let medalStats=null,medalPending=[],medalChecked=0,medalBusy=false,medalDirty=true,medalPopup=null,medalTimer=null,medalAck=false;
 function removeMedalPopup(){clearTimeout(medalTimer);medalTimer=null;if(medalPopup)medalPopup.node.remove();medalPopup=null;}
 function resetMedals(){removeMedalPopup();medalStats=null;medalPending=[];medalChecked=0;medalBusy=false;medalDirty=true;medalAck=false;}
 function canShowMedal(){return resultLayer.hidden&&opened&&joined&&allowed()&&!document.hidden&&view!=="chat"&&!rankVisible&&!profileVisible&&!!data?.me&&(!("nickname" in data.me)||!!data.me.nickname);}
 function medalCard(g,wins){
  const card=el("article","ng-modality-medal-card"),header=el("div","ng-modality-medal-header");header.append(el("strong","",gameIcons[g]+" "+gameName(g)),el("small","",wins+" "+(wins===1?"vitória":"vitórias")));card.append(header);
  const row=el("div","ng-modality-medal-row");
  for(const t of medalTiers){const earned=wins>=t.n,chip=el("div","ng-modality-medal ng-medal-"+t.color+(earned?" ng-medal-unlocked":" ng-medal-locked"));chip.setAttribute("aria-label",t.name+": "+t.n+" vitórias — "+(earned?"conquistada":"bloqueada"));chip.append(el("span","ng-modality-medal-icon",t.icon),el("strong","",t.name),el("small","",t.n+" V"));row.append(chip);}
  card.append(row);
  const next=medalTiers.find(t=>wins<t.n),prev=highestMedal(wins),progress=el("div","ng-modality-medal-progress"),track=el("div","ng-modality-medal-track"),fill=el("i","");
  const pct=next?Math.min(100,Math.max(0,(wins-(prev?.n||0))/(next.n-(prev?.n||0))*100)):100;fill.style.width=pct+"%";track.append(fill);progress.append(track,el("small","",next?(next.n-wins)+" "+(next.n-wins===1?"vitória":"vitórias")+" para "+next.name:"Todas as medalhas conquistadas!"));card.append(progress);return card;
 }
 function medalCollection(stats){const section=el("section","ng-modality-medals");section.append(heading("Medalhas por jogo","20 conquistas"),el("p","ng-muted","Cada modalidade tem 5 medalhas independentes, com base nas vitórias."));if(!stats){section.append(el("p","ng-muted","Carregando suas conquistas…"));return section;}for(const g of Object.keys(gameNames))section.append(medalCard(g,medalWins(stats,g)));return section;}
 function applyMedalResult(r){medalStats=r.stats||{};medalPending=Array.isArray(r.pending)?r.pending.filter(a=>Object.prototype.hasOwnProperty.call(gameNames,a.game)&&medalTiers.some(t=>t.n===Number(a.threshold))):[];}
 async function refreshMedals(force=false){
  if(force)medalDirty=true;
  if(!opened||!joined||!data?.me||medalBusy||medalAck||document.hidden)return;
  if(!medalDirty&&Date.now()-medalChecked<20000)return;
  medalDirty=false;medalBusy=true;medalChecked=Date.now();const sid=epoch,who=data.me.id,old=JSON.stringify(medalStats);
  try{const {data:r,error}=await db.rpc("nerocar_games_medalhas_modalidades",{p_game:null,p_threshold:null});if(sid!==epoch||who!==data?.me?.id)return;if(error||!r?.ok)return;applyMedalResult(r);if(view!=="chat"&&old!==JSON.stringify(medalStats))draw(true);else maybeShowMedal();}
  catch(_){}finally{if(sid===epoch)medalBusy=false;}
 }
 async function confirmMedal(){
  if(!medalPopup||medalAck)return;
  const {award}=medalPopup,sid=epoch,who=data?.me?.id;removeMedalPopup();medalAck=true;medalPending=medalPending.filter(a=>a.game!==award.game||Number(a.threshold)!==Number(award.threshold));
  try{const {data:r,error}=await db.rpc("nerocar_games_medalhas_modalidades",{p_game:award.game,p_threshold:Number(award.threshold)});if(sid!==epoch||who!==data?.me?.id)return;if(!error&&r?.ok){applyMedalResult(r);medalChecked=Date.now();}else medalChecked=0;}catch(_){if(sid===epoch)medalChecked=0;}
  finally{if(sid===epoch){medalAck=false;if(opened&&view!=="chat")draw(true);maybeShowMedal();}}
 }
 function maybeShowMedal(){
  if(!canShowMedal()){if(medalPopup)removeMedalPopup();return;}
  if(medalPopup||medalAck||!medalPending.length)return;
  const award=medalPending[0],tier=medalTiers.find(t=>t.n===Number(award.threshold));if(!tier)return;
  const pop=el("div","ng-medal-toast ng-medal-"+tier.color);pop.setAttribute("role","status");pop.setAttribute("aria-live","polite");
  const confetti=el("div","ng-medal-confetti");confetti.setAttribute("aria-hidden","true");for(let i=0;i<16;i++){const p=el("i","");p.style.setProperty("--x",((i*37)%100)+"%");p.style.setProperty("--d",(i%5)*.1+"s");p.style.setProperty("--r",((i%2?-1:1)*((i*43)%180))+"deg");confetti.append(p);}
  const emblem=el("span","ng-medal-toast-icon",tier.icon),copy=el("div","ng-medal-toast-copy");copy.append(el("small","","NOVA MEDALHA"),el("strong","",tier.name+" • "+gameName(award.game)),el("span","",tier.n+" "+(tier.n===1?"vitória":"vitórias")+" conquistadas!"));
  const ok=button("✓","ng-medal-toast-close",()=>{void confirmMedal();});ok.setAttribute("aria-label","Confirmar e fechar aviso de medalha");pop.append(confetti,emblem,copy,ok);pane.append(pop);medalPopup={node:pop,award};
  fx("medal");medalTimer=setTimeout(()=>{if(canShowMedal())void confirmMedal();else removeMedalPopup();},7200);
 }
 const memes={gps:["👑","Aqui quem manda sou eu"],turbo:["🔥","Respeita o pai que eu tô aqui"],calma:["😎","Você é juvenil"],recalculando:["😂","Precisa melhorar muito pra ficar ruim."],quase:["⏳","Joga logo o cabra enrolado"],respeita:["🔥","Respeita o pai que eu tô aqui"],boa:["👑","Aqui quem manda sou eu"],revanche:["⏳","Joga logo o cabra enrolado"]};
 // Server-synchronised clock and four-seat Domino rooms.
 let clockAnchor=null,clockInterval=null,clockWarn="",clockRequested="",idlePhraseKey="",lobbyAnchors=new Map(),groupSeen=new Set(),groupChoice=null,groupKey="",groupCooldown=0,groupReactionMatch="";
 const gameActive=g=>!!g&&["playing","paused","invited"].includes(g.status);
 const groupSeat=()=>data?.group_tables?.find(t=>t.seats?.some(s=>s.player?.id===data.me?.id));
 function updateClockSnapshot(r){const m=gameActive(r.group_match)?r.group_match:r.match;const c=m?.clock;const now=performance.now();clockAnchor=c?{id:m.id,revision:c.revision,at:now,remaining:Number(c.remaining_ms)||0,elapsed:Number(c.elapsed_ms)||0,running:!!c.running&&!m.paused,limit:Number(c.limit_ms)||1}:null;
  lobbyAnchors=new Map((r.group_tables||[]).filter(t=>t.start_ms!=null).map(t=>[t.id,{ms:Number(t.start_ms)||0,at:now}]));
  const g=r.group_match;if(g?.id!==groupReactionMatch){groupReactionMatch=g?.id||"";groupSeen=new Set();groupCooldown=0;}for(const item of g?.reactions||[]){const id=item.sender+"|"+item.at;if(groupSeen.has(id))continue;groupSeen.add(id);if(item.sender!==r.me?.id&&memes[item.code]&&view==="group"){fx("meme");const pop=el("div","ng-arena-reaction-pop");pop.setAttribute("role","status");pop.append(el("b","",memes[item.code][0]+" "+memes[item.code][1]),el("small","",g.players.find(p=>p.id===item.sender)?.name||"Jogador"));pane.append(pop);setTimeout(()=>pop.remove(),3200);}}
 }
 function clockSeconds(ms){const n=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");}
 function remainingFor(m){const c=m?.clock;if(!c)return null;return Math.max(0,clockAnchor?.id===m.id&&clockAnchor.revision===c.revision?clockAnchor.remaining-(clockAnchor.running?performance.now()-clockAnchor.at:0):Number(c.remaining_ms)||0);}
 function clockCard(m){const c=m.clock;if(!c)return el("p","ng-muted","Temporizador sincronizando…");const card=el("div","ng-turn-clock");card.dataset.clockMatch=m.id;const line=el("div","ng-clock-line");line.append(el("span","","⏱ Tempo da jogada"),el("strong","ng-clock-digits",clockSeconds(remainingFor(m))));const progress=el("div","ng-clock-track");progress.append(el("i","ng-clock-fill"));const foot=el("div","ng-clock-foot");foot.append(el("small","ng-clock-total","Partida: "+clockSeconds(c.elapsed_ms)),el("small","ng-clock-status",m.paused?"Pausado":m.status==="finished"?"Finalizado":"Ao vivo"));card.append(line,progress,foot);
  if(c.auto){const txt=c.auto==="pass"?"⏭ Tempo encerrado — passou a vez.":"🤖 Tempo encerrado — a máquina jogou.";card.append(el("small","ng-clock-auto",txt));}return card;
 }
 function refreshClockDisplay(){if(!opened||!joined||!data||document.hidden)return;const now=performance.now();
  for(const n of body.querySelectorAll("[data-start-table]")){const a=lobbyAnchors.get(Number(n.dataset.startTable));if(!a)continue;const left=Math.max(0,a.ms-(now-a.at));n.textContent=left>0?"Começa em "+clockSeconds(left):"Iniciando…";if(left===0&&!inFlight&&!document.hidden){const key="table:"+n.dataset.startTable+":"+Math.round(a.at+a.ms);if(clockRequested!==key){clockRequested=key;void request("state",{},true);}}}
  const m=view==="group"?data.group_match:view==="match"?data.match:null;if(!m?.clock)return;
  const c=m.clock,left=remainingFor(m),a=clockAnchor&&clockAnchor.id===m.id&&clockAnchor.revision===c.revision?clockAnchor:null;
  const elapsed=a?a.elapsed+(a.running?now-a.at:0):Number(c.elapsed_ms)||0;
  const running=m.status==="playing"&&!m.paused&&c.running,own=view==="group"?m.turn===m.my_slot:m.turn===(m.x?.id===data.me.id?"X":"O");
  for(const n of body.querySelectorAll("[data-clock-match]")){if(n.dataset.clockMatch!==m.id)continue;const d=n.querySelector(".ng-clock-digits"),f=n.querySelector(".ng-clock-fill"),total=n.querySelector(".ng-clock-total");if(d)d.textContent=m.status==="finished"?"00:00":clockSeconds(left);if(f)f.style.width=Math.max(0,Math.min(100,left/(Number(c.limit_ms)||1)*100))+"%";if(total)total.textContent="Partida: "+clockSeconds(elapsed);n.classList.toggle("ng-clock-urgent",running&&left<=10000);}
  if(running&&own&&left>0&&left<=Math.max(5000,(Number(c.limit_ms)||0)*.35)){const tag=m.id+":"+c.revision;if(idlePhraseKey!==tag){idlePhraseKey=tag;const pop=el("div","ng-arena-reaction-pop ng-idle-phrase");pop.setAttribute("role","status");pop.append(el("b","",pickFinalePhrase("idle")));pane.append(pop);setTimeout(()=>pop.remove(),2600);}}
  if(running&&own&&left>0&&left<=5000){const k=m.id+":"+c.revision+":"+Math.ceil(left/1000);if(k!==clockWarn){clockWarn=k;fx("tick");}}
  if(running&&left===0&&!inFlight&&!document.hidden){const k=m.id+":"+c.revision;if(clockRequested!==k){clockRequested=k;void request("state",{},true);}}
 }
 function resetClocks(){clearInterval(clockInterval);clockInterval=null;clockAnchor=null;clockWarn="";clockRequested="";lobbyAnchors=new Map();groupSeen=new Set();groupChoice=null;groupKey="";groupCooldown=0;groupReactionMatch="";}
 function renderGroupTables(){
  const desks=data.group_tables||[],mine=groupSeat(),me=data.me.id,active=gameActive(data.group_match)&&!data.group_match.spectator,normal=data.match&&["invited","playing"].includes(data.match.status),blocked=!!data.must_resume||normal;
  body.append(heading("Mesas de Dominó",desks.length+" mesas · 4 lugares"),el("p","ng-muted","Com 2 ou mais jogadores, a mesa começa automaticamente em 30 segundos. Chegou durante o jogo? Sente e assista até a próxima rodada."));
  if(mine&&gameActive(data.group_match))body.append(button(data.group_match.spectator?"👀 Assistir à partida":"Voltar à partida","ng-primary ng-resume",()=>setView("group")));
  const grid=el("div","ng-group-table-grid");
  for(const t of [...desks].sort((a,b)=>Number(b.id===mine?.id)-Number(a.id===mine?.id)||a.id-b.id)){
   const count=t.seats.filter(s=>s.player).length,playing=["playing","paused","invited"].includes(t.status),self=t.seats.some(s=>s.player?.id===me),card=el("section","ng-group-table"+(self?" ng-group-table-mine":""));
   const top=el("div","ng-table-cap");top.append(el("h3","","Mesa "+String(t.id).padStart(2,"0")),el("span","ng-chip",count+"/4"));card.append(top);
   const table=el("div","ng-four-seats ng-four-seats-clear");
   for(let i=0;i<4;i++){const s=t.seats[i],seat=el("div","ng-four-seat ng-four-seat-"+i);if(s.player){seat.append(portrait(s.player,"ng-small"),profileName(s.player),el("small","",s.player.id===me?(s.spectator?"Você • espectador":"Você"):s.spectator?"Aguardando":playing?"Jogando":"Pronto"));}
    else{const empty=el("span","ng-empty-chair","Cadeira "+(i+1)+" · vaga");seat.append(empty);const b=button(playing?"👀 Sentar e assistir":"＋ SENTAR","ng-seat-button ng-four-seat-cta",()=>request("group_sit",{p_cell:s.id}));b.setAttribute("aria-label","Sentar na cadeira "+(i+1)+" da mesa "+t.id+(playing?" para assistir":""));b.disabled=!!(active||blocked||self||waiting);seat.append(b);}table.append(seat);}
   card.append(table);
   if(t.start_ms!=null){const start=el("div","ng-group-start","Começa em "+clockSeconds(t.start_ms));start.dataset.startTable=String(t.id);card.append(start);}
   else card.append(el("p","ng-muted",playing?t.status==="paused"?"⏸ Partida pausada":"● Partida em andamento":count<2?"Aguardando mais jogadores":"Preparando partida…"));
   if(self){const actions=el("div","ng-actions");if(playing)actions.append(button(data.group_match?.spectator?"Assistir":"Partida","ng-primary",()=>setView("group")));if(!active)actions.append(button("Levantar","ng-secondary",()=>request("group_stand")));card.append(actions);}
   grid.append(card);
  }
  body.append(grid);
 }
 let dominoReactionsOpen=false;
 function dominoChainLayout(raw,left){
  const chain=Array.isArray(raw)?raw:[],items=[];let current=Number(left),row=0,col=0,forward=true;
  for(let i=0;i<chain.length;i++){
   const n=Number(chain[i]),a=Math.floor(n/7),b=n%7;
   const from=b===current&&a!==current?b:a,to=b===current&&a!==current?a:b;current=to;
   // Leave a full empty lane between rows. The vertical corner touches the
   // outer half of the returning tile from above, instead of crowding the row.
   const turn=chain.length>5&&col===5, x=chain.length<=5?col*2:turn?(forward?10:0):forward?col*2:9-col*2;
   items.push({from,to,x,y:row,vertical:turn,reverse:!forward&&!turn});
   if(turn){row+=2;col=0;forward=!forward;}else col++;
  }
  return {items,cols:chain.length<=5?Math.max(2,chain.length*2):11,rows:Math.max(1,...items.map(p=>p.y+(p.vertical?2:1)))};
 }
 function traditionalDominoChain(m){
  const wrap=el("div","ng-domino-felt-chain");const {items,cols,rows}=dominoChainLayout(m.chain,m.left);
  if(!items.length){wrap.append(el("span","ng-domino-empty","Mesa vazia"));return wrap;}
  const grid=el("div","ng-domino-snake");grid.style.setProperty("--cols",String(cols));grid.style.setProperty("--rows",String(rows));grid.setAttribute("role","group");grid.setAttribute("aria-label","Fileira de pedras na mesa");
  for(const p of items){const n=el("span","ng-domino-path-tile"+(p.vertical?" ng-domino-path-turn":""));const ends=p.reverse?[p.to,p.from]:[p.from,p.to];n.append(dominoPipFace(ends[0]),dominoPipFace(ends[1]));n.setAttribute("role","img");n.setAttribute("aria-label","Pedra "+p.from+" e "+p.to);n.style.gridColumn=(p.x+1)+" / span "+(p.vertical?1:2);n.style.gridRow=(p.y+1)+" / span "+(p.vertical?2:1);grid.append(n);}
  wrap.append(grid);return wrap;
 }
 function dominoSeat(p,position,m){
  const c=el("div","ng-domino-place ng-domino-place-"+position+(m.status==="playing"&&p.slot===m.turn?" ng-domino-place-turn":"")+(p.id===data.me.id?" ng-domino-place-me":""));
  c.append(portrait(p,"ng-small"),profileName(p,p.id===data.me.id?"Você":p.name||"Jogador"));
  const stones=el("div","ng-domino-backs");stones.setAttribute("aria-label",String(p.count)+" pedras na mão");for(let i=0;i<Math.min(7,Number(p.count)||0);i++)stones.append(el("i"));c.append(stones,el("small","ng-domino-count",String(p.count)+" pedras"+(p.ready===false?" · ausente":"")));return c;
 }
 // Persistent result layer: background polling never restarts the animation.
 function turnBanner(mine,paused,rival,spectator=false){const mode=paused?"paused":spectator?"watch":mine?"mine":"other";const n=el("div","ng-turn-banner ng-turn-"+mode);n.setAttribute("role","status");n.append(el("span","ng-turn-icon",paused?"Ⅱ":spectator?"👁":mine?"⚡":"⏳"));const copy=el("div","ng-turn-copy");copy.append(el("strong","",paused?"PARTIDA PAUSADA":spectator?"ASSISTINDO":mine?"SUA VEZ DE JOGAR!":"VEZ DO ADVERSÁRIO"),el("small","",paused?"Aguarde a reconexão":spectator?"Vez de "+rival:mine?"Faça sua jogada":"Aguarde "+rival+" jogar"));n.append(copy);return n;}
 function rematchAvailable(m){if(!m?.x||!m?.o||data?.must_resume)return false;const rival=m.x.id===data.me.id?m.o.id:m.x.id;return (data.tables||[]).some(d=>d.seats.every(s=>s.status==="free"&&s.player&&s.ready!==false)&&d.seats.some(s=>s.player?.id===data.me.id)&&d.seats.some(s=>s.player?.id===rival));}
 const resultPhrases={"win":["Aqui quem manda sou eu","Respeita o pai que eu tô aqui","Você é juvenil","Respeita o pai, que o campeão chegou!","Aprendeu ou quer outra aula?","O patrão da arena tá on!","Chora não, juvenil!"],"loss":["Precisa melhorar muito pra ficar ruim.","Você é juvenil","Hoje você só serviu de treinamento!","Que vergonha, meu patrão!","Jogou muito... mal!","Pede revanche e tenta passar menos vergonha!","Hoje não foi sua vez!","Precisa melhorar muito pra ficar ruim!"],"draw":["Deu empate! Quero ver na revanche!","Ninguém manda aqui ainda!","Agora quero ver quem decide!"],"idle":["Joga logo o cabra enrolado","Tá esperando uma corrida cair?","Vai lutar ou ficar estacionado?","Acorda, motorista!","Até a fila da Nerocar anda mais rápido!"],"start":["Aqui é Nerocar! Bora lutar!","Respeita a turma! A batalha começou!","Aqui quem manda sou eu","Respeita o pai que eu tô aqui"]};
 const lastResultPhrase={};function pickFinalePhrase(kind){const pool=resultPhrases[kind];const options=pool.filter(p=>p!==lastResultPhrase[kind]);const phrase=options[Math.floor(Math.random()*options.length)]||pool[0];lastResultPhrase[kind]=phrase;return phrase;}
 function resetFinale(){finaleKey="";finaleDismissed="";finaleBusy=false;finaleError="";finaleAction=null;finaleMessage=null;resultLayer.hidden=true;resultLayer.replaceChildren();syncModalLayers();}
 function dismissFinale(){finaleDismissed=finaleKey;resultLayer.hidden=true;syncModalLayers();maybeShowMedal();}
 function startFinaleRematch(m){if(finaleBusy||!rematchAvailable(m))return;finaleBusy=true;finaleError="";syncFinale();void request("rematch",{p_target:m.id});}
 function syncFinale(){const group=view==="group",m=group?data?.group_match:view==="match"?data?.match:null;
  if(!opened||!joined||!m||m.status!=="finished"||m.spectator||rankVisible||profileVisible){resultLayer.hidden=true;if(!m||m.status!=="finished"){finaleBusy=false;finaleError="";}syncModalLayers();return;}
  const key=(group?"group:":"match:")+m.id;if(key===finaleDismissed){resultLayer.hidden=true;syncModalLayers();return;}
  if(key!==finaleKey){finaleKey=key;finaleBusy=false;finaleError="";const kind=m.winner===data.me.id?"win":m.winner?"loss":"draw";
   resultLayer.className="ng-finale-layer ng-finale-"+kind;const card=el("div","ng-finale-card"),confetti=el("div","ng-finale-confetti");confetti.setAttribute("aria-hidden","true");if(kind==="win")for(let i=0;i<30;i++){const c=el("i");c.style.setProperty("--x",((i*37)%100)+"%");c.style.setProperty("--delay",((i%7)*.08)+"s");c.style.setProperty("--drift",((i%5-2)*42)+"px");confetti.append(c);}
   card.append(el("div","ng-finale-emblem",kind==="win"?"🏆":kind==="loss"?"💔":"🤝"),el("div","ng-finale-kicker",kind==="win"?"PARABÉNS!":kind==="loss"?"NÃO FOI DESSA VEZ!":"DEU EMPATE!"),el("h2","ng-finale-title",kind==="win"?"VOCÊ VENCEU!":kind==="loss"?"VOCÊ PERDEU!":"EMPATE!"),el("p","ng-finale-phrase",pickFinalePhrase(kind)),el("span","ng-finale-game",gameName(group?"domino":m.game)));
   if(group){const winner=m.players?.find(p=>p.id===m.winner);if(kind==="loss"&&winner)card.append(el("p","ng-finale-detail",winner.name+" venceu a rodada."));finaleAction=button("↻ CONTINUAR NA MESA","ng-finale-primary",dismissFinale);finaleMessage=el("p","ng-finale-message","A próxima rodada começa automaticamente quando a mesa estiver pronta.");}
   else{finaleAction=button("↻ JOGAR REVANCHE","ng-finale-primary",()=>startFinaleRematch(m));finaleMessage=el("p","ng-finale-message");}
   finaleMessage.setAttribute("role","status");card.append(finaleAction,finaleMessage,button(group?"Ver mesa":"Ver tabuleiro","ng-finale-secondary",dismissFinale),button("Voltar à sala","ng-finale-secondary",()=>{dismissFinale();setView("room");}));resultLayer.replaceChildren(confetti,card);resultLayer.hidden=false;syncModalLayers();
  }
  if(!group&&finaleAction){const same=rematchAvailable(m);finaleAction.disabled=finaleBusy||!same;finaleAction.textContent=finaleBusy?"⏳ PREPARANDO REVANCHE…":"↻ JOGAR REVANCHE";finaleMessage.textContent=finaleBusy?"Aguarde a confirmação…":finaleError||(!same?"Os dois jogadores precisam estar livres na mesma mesa.":"");}
  resultLayer.hidden=false;syncModalLayers();
 }
 function renderGroupMatch(){
  const m=data.group_match;if(!m){body.append(el("p","ng-empty","Nenhuma partida de Dominó nesta mesa."),button("Voltar às mesas","ng-secondary",()=>setView("room")));return;}
  const match=el("section","ng-group-match ng-domino-full-game");const state=m.status,finished=state==="finished",spectator=!!m.spectator,playing=state==="playing",mine=!spectator&&m.turn===m.my_slot,revision=m.clock?.revision;
  const toolbar=el("div","ng-domino-toolbar");
  const status=el("div","ng-group-state",spectator?"👀 Assistindo · próxima rodada":finished?(m.winner===data.me.id?"🏆 Você venceu!":m.winner?"🏆 "+(m.players.find(p=>p.id===m.winner)?.name||"Jogador")+" venceu!":"🤝 Empate!") :state==="cancelled"?"Partida encerrada sem pontuação":state==="paused"?"⏸ Partida pausada":mine?"Sua vez!":"Vez de "+(m.players.find(p=>p.slot===m.turn)?.name||"outro jogador"));toolbar.append(playing||state==="paused"?turnBanner(mine,state==="paused",m.players.find(p=>p.slot===m.turn)?.name||"outro jogador",spectator):status);
  if(playing||state==="paused"||finished)toolbar.append(clockCard(m));match.append(toolbar);
  const felt=el("div","ng-domino-felt");
  const sorted=[...m.players].sort((a,b)=>a.slot-b.slot),at=sorted.findIndex(p=>p.id===data.me.id),players=at<0?sorted:[...sorted.slice(at),...sorted.slice(0,at)];
  const positions=players.length===2?["bottom","top"]:players.length===3?["bottom","left","top"]:["bottom","left","top","right"];
  players.forEach((p,i)=>felt.append(dominoSeat(p,positions[i],m)));
  const center=el("div","ng-domino-felt-center");const mark=el("div","ng-domino-felt-brand","NEROCAR");mark.setAttribute("aria-hidden","true");center.append(mark,traditionalDominoChain(m));
  const pile=el("div","ng-domino-pile");pile.append(el("i","ng-domino-pile-stone"),el("span","","Monte · "+m.pile_count));center.append(pile);felt.append(center);match.append(felt);
  const board=el("div","ng-domino-tray");
  if(!spectator){const k=m.id+"|"+revision;if(groupKey!==k){groupKey=k;groupChoice=null;}const hand=m.hand||[],left=Number(m.left),right=Number(m.right),fits=(n,e)=>e===-1||Math.floor(n/7)===e||n%7===e,can=playing&&mine&&!waiting;
   board.append(el("strong","ng-domino-tray-label","Suas pedras"));const row=el("div","ng-domino-hand");for(const n of hand){const b=button("","ng-domino-button"+(groupChoice===n?" ng-domino-selected":""),()=>{groupChoice=n;draw(true);});b.append(dominoTile(n));b.disabled=!can||!fits(n,left)&&!fits(n,right);row.append(b);}board.append(row);
   const actions=el("div","ng-actions"),play=p=>{groupChoice=null;void request("group_move",{p_target:m.id,p_cell:p,p_avatar:revision});};
   if(can&&groupChoice!==null&&hand.includes(groupChoice)){const a=button("← Esquerda","ng-primary",()=>play(groupChoice*2+1)),b=button("Direita →","ng-primary",()=>play(groupChoice*2+2));a.disabled=!fits(groupChoice,left);b.disabled=!fits(groupChoice,right);actions.append(a,b);}
   if(can&&!hand.some(n=>fits(n,left)||fits(n,right)))actions.append(button(m.pile_count?"Comprar pedra":"Passar vez","ng-primary",()=>play(m.pile_count?1000:1001)));board.append(actions);}
  else board.append(el("p","ng-muted","Aguarde a próxima rodada. As mãos dos jogadores ficam ocultas."));
  match.append(board);
  if(playing){const section=el("details","ng-arena-reactions ng-domino-reactions");section.open=dominoReactionsOpen;section.addEventListener("toggle",()=>{dominoReactionsOpen=section.open;});section.append(el("summary","","😜 Reações da mesa"));
   const recent=el("div","ng-arena-recent");for(const item of m.reactions||[]){const r=memes[item.code];if(!r)continue;const card=el("div","ng-arena-meme"+(item.sender===data.me.id?" ng-arena-meme-mine":""));card.append(el("span","ng-arena-emoji",r[0]),el("span","ng-arena-meme-copy",r[1]),el("small","",item.sender===data.me.id?"Você":m.players.find(p=>p.id===item.sender)?.name||"Jogador"));recent.append(card);}if(recent.childElementCount)section.append(recent);
   if(!spectator){const grid=el("div","ng-arena-reaction-grid");Object.entries(memes).slice(0,5).forEach(([code,r],i)=>{const b=button(r[0]+" "+r[1],"ng-arena-reaction-choice",()=>{groupCooldown=Date.now()+5000;fx("meme");void request("group_react",{p_target:m.id,p_cell:i+1});});b.disabled=waiting||Date.now()<groupCooldown;grid.append(b);});section.append(grid);}else section.append(el("p","ng-muted","Somente os jogadores podem enviar reações."));match.append(section);}
  const t=(data.group_tables||[]).find(t=>t.id===m.table);if((finished||state==="cancelled")&&t?.start_ms!=null){const timer=el("div","ng-group-start","Próxima partida em "+clockSeconds(t.start_ms));timer.dataset.startTable=String(t.id);match.append(timer);}
  if(state==="paused"&&!spectator){match.append(el("p","ng-muted","A partida retoma quando todos estiverem disponíveis."));if(resignConfirm)match.append(button("Confirmar encerramento sem pontos","ng-danger",()=>{resignConfirm=false;request("group_cancel",{p_target:m.id});}),button("Continuar aguardando","ng-secondary",()=>{resignConfirm=false;draw(true);}));else match.append(button("Encerrar sem pontuar","ng-secondary",()=>{resignConfirm=true;draw(true);}));}
  const bottom=el("div","ng-actions");if(spectator||finished||state==="cancelled")bottom.append(button("Levantar da mesa","ng-secondary",()=>request("group_stand")));if(bottom.childElementCount)match.append(bottom);body.append(match);
 }
 let arena=null,arenaId="",reading=false,sending=false,seq=0,feedback="",cooldown=0,seen=new Set();
 function resetArena(){arena=null;arenaId="";reading=false;sending=false;seq++;feedback="";cooldown=0;seen=new Set();}
 async function arenaRefresh(m,code=null){
  if(!m||!opened||!joined||view!=="match"||!["invited","playing","finished"].includes(m.status))return;
  if(arenaId!==m.id){resetArena();arenaId=m.id;}
  if(code&&(sending||Date.now()<cooldown)||!code&&(reading||sending))return;
  if(code)sending=true;else reading=true;const ticket=++seq,sid=epoch,id=m.id,old=JSON.stringify(arena);
  if(code){feedback="Enviando…";draw(true);}
  try{const response=await db.rpc("nerocar_games_arena",{p_match:id,p_reaction:code});if(sid!==epoch||id!==arenaId||ticket!==seq)return;
   if(response.error||!response.data?.ok){if(code)feedback=response.data?.message||"Não foi possível enviar. Tente novamente.";return;}
   const r=response.data;arena={score:r.score,reactions:r.reactions||[]};
   for(const item of arena.reactions){const k=item.sender+"|"+item.at;if(seen.has(k))continue;seen.add(k);if(item.sender!==data?.me?.id&&memes[item.code]&&view==="match"){fx("meme");const pop=el("div","ng-arena-reaction-pop");pop.setAttribute("role","status");pop.append(el("b","",memes[item.code][0]+" "+memes[item.code][1]),el("small","",(item.sender===m.x.id?m.x.name:m.o.name)||"Adversário"));pane.append(pop);setTimeout(()=>pop.remove(),3200);}}
   if(seen.size>60)seen=new Set(arena.reactions.map(i=>i.sender+"|"+i.at));
   if(code){feedback=r.accepted?"Enviado!":"Aguarde 5 segundos entre provocações.";cooldown=Date.now()+5000;if(r.accepted)fx("meme");}
  }catch(_){if(code&&sid===epoch&&id===arenaId)feedback="Conexão instável. Tente novamente.";}
  finally{if(sid===epoch&&id===arenaId){if(code)sending=false;else reading=false;if(view==="match"&&(code||old!==JSON.stringify(arena)))draw(true);if(code)setTimeout(()=>{if(sid===epoch&&id===arenaId&&view==="match")draw(true);},5100);}}
 }
 function liveStats(m,mark){const s=m.game_state||{},g=m.game||"velha",count=(b,c)=>Array.from(b||"").filter(v=>v.toUpperCase()===c).length;
  if(g==="damas"){const b=s.board,taken=Array.isArray(s.taken)?s.taken:[],pending=c=>taken.filter(i=>b?.[Number(i)-1]?.toUpperCase()===c).length;return {x:b?12-count(b,"O")+pending("O"):null,o:b?12-count(b,"X")+pending("X"):null,label:"Capturas"};}
  if(g==="domino"){const own=Array.isArray(s.hand)?s.hand.length:null,other=s.other_count!=null&&Number.isFinite(+s.other_count)?+s.other_count:null;return {x:mark==="X"?own:other,o:mark==="O"?own:other,label:"Peças na mão (menos é melhor)"};}
  const b=g==="conecta4"?s.board:m.board;return {x:b?count(b,"X"):null,o:b?count(b,"O"):null,label:g==="conecta4"?"Fichas no tabuleiro":"Símbolos no tabuleiro"};
 }
 function arenaScore(m,mark){const score=arenaId===m.id?arena?.score:null,live=liveStats(m,mark),box=el("section","ng-arena-score"),head=el("div","ng-arena-score-heading");head.append(el("strong","","PLACAR AO VIVO"),el("span","ng-arena-live",m.status==="finished"?"● Finalizado":m.paused?"● Pausado":m.status==="playing"?"● Em jogo":"● Convite"));box.append(head);
  const row=el("div","ng-arena-score-row");function side(p,key){const c=el("div","ng-arena-score-side ng-arena-side-"+key);c.append(el("span","",p?.name||"Jogador"),el("strong","ng-arena-number",score?String(score[key]):"—"),el("small","","vitórias"));return c;}
  const middle=el("div","ng-arena-score-center");middle.append(el("strong","",score?String(score.draws):"—"),el("small","","Empates"));row.append(side(m.x,"x"),middle,side(m.o,"o"));box.append(row,el("p","ng-arena-caption","Histórico entre os dois neste jogo"));
  if(m.status!=="invited"){const d=el("div","ng-arena-live-stats");d.append(el("b","ng-arena-stat-x",live.x==null?"—":String(live.x)),el("span","",live.label),el("b","ng-arena-stat-o",live.o==null?"—":String(live.o)));box.append(d);}if(m.clock)box.append(clockCard(m));if(medalStats){const w=medalWins(medalStats,m.game||"velha"),t=highestMedal(w),next=medalTiers.find(a=>w<a.n);const line=el("div","ng-medal-current");line.append(el("span","",t?t.icon+" "+t.name:"🏅 Minha medalha"),el("small","",next?w+"/"+next.n+" vitórias para "+next.name:"Coleção completa"));box.append(line);}return box;
 }
 function arenaReactions(m){const section=el("details","ng-arena-reactions ng-match-reactions");section.open=matchReactionsOpen;section.addEventListener("toggle",()=>{matchReactionsOpen=section.open;});section.append(el("summary","","😜 Provocações"));
  const recent=el("div","ng-arena-recent");for(const item of arenaId===m.id?arena?.reactions||[]:[]){const r=memes[item.code];if(!r)continue;const p=item.sender===m.x.id?m.x:m.o,card=el("div","ng-arena-meme"+(item.sender===data.me.id?" ng-arena-meme-mine":""));card.append(el("span","ng-arena-emoji",r[0]),el("span","ng-arena-meme-copy",r[1]),el("small","",item.sender===data.me.id?"Você":p.name||"Adversário"));recent.append(card);}
  if(recent.childElementCount)section.append(recent);else section.append(el("p","ng-arena-reaction-hint","Toque numa frase para enviar ao adversário."));
  const grid=el("div","ng-arena-reaction-grid");for(const [code,r] of Object.entries(memes).slice(0,5)){const b=button(r[0]+" "+r[1],"ng-arena-reaction-choice",()=>arenaRefresh(m,code));b.disabled=sending||Date.now()<cooldown||!!m.paused;grid.append(b);}section.append(grid);const hint=el("small","ng-arena-feedback",arenaId===m.id&&feedback?feedback:"Uma provocação a cada 5 segundos.");hint.setAttribute("role","status");section.append(hint);return section;
 }
 const showMessage=(text="",bad=false)=>{msg=text;notice.textContent=text;notice.classList.toggle("ng-error",bad);notice.hidden=!text;};
 function profileTarget(node,p){
  if(!p?.id)return node;
  node.className+=" ng-profile-link";node.tabIndex=0;node.setAttribute("role","button");node.setAttribute("aria-label","Ver perfil de "+(p.name||"Jogador"));
  node.title="Ver perfil de "+(p.name||"Jogador");
  const go=e=>{e?.stopPropagation?.();void openProfile(p.id,node);};
  node.addEventListener("click",go);
  node.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();go(e);}});
  return node;
 }
 function profileName(p,label=p?.name||"Jogador"){return profileTarget(el("strong","",label),p);}
 function portrait(p,size="",clickable=true){const a=avatars[(Number(p?.avatar)||1)-1]||avatars[0];const v=el("span","ng-avatar "+size,a.icon);v.style.setProperty("--ng-accent",a.color);v.setAttribute("aria-label",a.name);return clickable?profileTarget(v,p):v;}
 const IDLE_GRACE_MS=60000;
 let lastServerContact=0,hiddenAt=0,workLostAt=0,exitNotice="";
 const cameraDraft=()=>!!window.nrGamesChat?.keepOnBackground();
 function timeoutExpired(now=Date.now()){return !!(joined&&lastServerContact&&now-lastServerContact>=IDLE_GRACE_MS||opened&&workLostAt&&now-workLostAt>=IDLE_GRACE_MS);}
 function checkGrace(){if(!opened)return false;if(!allowed()){stop("Partida pausada para priorizar a corrida.");return false;}if(timeoutExpired()&&!cameraDraft()){stop("Sala desconectada após 60 segundos sem resposta. Sua partida foi preservada.");return false;}return true;}
 function status(){if(!allowed()&&window.nrBattleActive)window.nrBattleStop?.();if(!allowed()&&window.nrRunnerActive)window.nrRunnerStop?.();shortcut.disabled=!allowed();if(allowed())workLostAt=0;else if(opened)stop("Partida pausada para priorizar a corrida.");}
 window.nrGamesConnectionLost=()=>{if(opened&&!workLostAt)workLostAt=Date.now();};
 function configure(v){enabled=!!v;shortcut.hidden=!enabled;status();}
 function syncModalLayers(){
  pane.inert=rankVisible||profileVisible||!resultLayer.hidden;pane.setAttribute("aria-hidden",String(pane.inert));
  rankPanel.inert=profileVisible;rankPanel.setAttribute("aria-hidden",String(profileVisible));
 }
 function displayRanking(visible){
  rankVisible=!!visible;rankLayer.hidden=!rankVisible;syncModalLayers();
  if(rankVisible&&!profileVisible)rankClose.focus();
 }
 function showProfileLayer(origin,mode){
  if(!opened||!joined||!allowed()||!data?.me)return false;
  if(!profileVisible)profileOrigin=origin||document.activeElement;
  profileVisible=true;profileMode=mode;profileLayer.hidden=false;profileSeq++;
  const duringMatch=view==="match"&&data.match?.status==="playing";
  profileFooter.hidden=!duringMatch;
  profileClose.setAttribute("aria-label",duringMatch?"Fechar perfil e voltar à partida":"Fechar perfil");
  clearTimeout(profileSearchTimer);profileSearchTimer=null;syncModalLayers();profileBody.scrollTop=0;
  return true;
 }
 function closeProfile(focus=true){
  if(!profileVisible)return false;
  profileSeq++;clearTimeout(profileSearchTimer);profileSearchTimer=null;profileVisible=false;profileMode="";profileLayer.hidden=true;profileBody.replaceChildren();profileBack.hidden=true;profileFooter.hidden=true;syncModalLayers();
  const former=profileOrigin;profileOrigin=null;
  if(focus){
   if(former?.isConnected)former.focus();
   else if(rankVisible)rankClose.focus();
   else if(view==="match"&&data?.match?.status==="playing"){
    (body.querySelector(".ng-cell:not(:disabled)")||body.querySelector(".ng-match-profile-link")||close).focus();
   }else close.focus();
  }
  return true;
 }
 function profileLoading(text){profileBody.replaceChildren(el("p","ng-empty",text));}
 async function openProfile(id,origin=null,fromDirectory=false){
  if(!id||!showProfileLayer(origin,"profile"))return;
  const t=profileSeq;profileTitle.textContent="Perfil do jogador";profileBack.hidden=!fromDirectory;profileClose.focus();profileLoading("Carregando perfil…");
  try{
   const {data:result,error}=await db.rpc("nerocar_games_profile",{p_target:id});
   if(t!==profileSeq||!profileVisible||profileMode!=="profile")return;
   if(error||!result?.ok)throw Error(result?.message||"Não foi possível carregar o perfil.");
   renderPublicProfile(result.player,result.stats);
  }catch(e){if(t===profileSeq&&profileVisible){const msg=el("p","ng-empty",e.message||"Perfil indisponível.");profileBody.replaceChildren(msg,button("Tentar novamente","ng-secondary",()=>openProfile(id,origin,fromDirectory)));}}
 }
 function openDirectory(origin=null,initial=""){
  if(!showProfileLayer(origin,"directory"))return;
  profileTitle.textContent="Perfis dos jogadores";profileBack.hidden=true;directoryQuery=initial;
  const search=el("input","ng-profile-search");search.type="search";search.placeholder="Buscar pelo apelido…";search.maxLength=40;search.value=initial;search.setAttribute("aria-label","Buscar perfil por apelido");
  const results=el("div","ng-profile-directory");results.setAttribute("role","list");
  profileBody.replaceChildren(search,results);
  async function load(){
   const seq=++profileSeq,needle=search.value.trim();directoryQuery=needle;results.replaceChildren(el("p","ng-empty","Buscando jogadores…"));
   try{
    const {data:people,error}=await db.rpc("nerocar_games_people",{p_search:needle});
    if(seq!==profileSeq||!profileVisible||profileMode!=="directory")return;
    if(error)throw Error("Não foi possível buscar os jogadores.");
    const own=data?.me,list=Array.isArray(people)?people.slice():[];
    if(own&&(!needle||String(own.name||"").toLocaleLowerCase("pt-BR").includes(needle.toLocaleLowerCase("pt-BR"))))list.unshift({...own,online:true});
    results.replaceChildren();
    if(!list.length){results.append(el("p","ng-empty","Nenhum jogador encontrado."));return;}
    for(const p of list){
     const item=button("","ng-profile-directory-item",()=>openProfile(p.id,null,true));
     item.setAttribute("aria-label","Ver perfil de "+p.name);
     const info=el("span","ng-player-copy");info.append(el("strong","",p.name+(p.id===own?.id?" (você)":"")),el("small",p.online?"ng-online":"ng-muted",p.online?"● Na sala":"Fora da sala"));
     item.append(portrait(p,"ng-small",false),info,el("span","ng-profile-arrow","›"));results.append(item);
    }
   }catch(e){if(seq===profileSeq&&profileVisible)results.replaceChildren(el("p","ng-empty",e.message||"Busca indisponível."));}
  }
  search.addEventListener("input",()=>{profileSeq++;clearTimeout(profileSearchTimer);profileSearchTimer=setTimeout(load,200);});
  profileClose.focus();void load();
 }
 window.nrGamesOpenProfile=(id,origin)=>{void openProfile(id,origin);};
 function closeRanking(){
  if(!rankVisible)return;
  displayRanking(false);draw(true);rankTab?.focus();
 }
 // Closing the chat is navigation, not a departure from the game room.
 function closeChat(focus=true){
  if(!opened||!joined||view!=="chat")return false;
  setView("room");
  if(focus)body.querySelector('.ng-tab[aria-pressed="true"]')?.focus();
  return true;
 }
 function closeCurrent(){
  if(!resultLayer.hidden){dismissFinale();return;}
  if(closeProfile())return;
  if(rankVisible){closeRanking();return;}
  if(closeChat())return;
  if(view==="group"&&data?.group_match){selectedGame="domino";setView("room");return;}
  if(view==="match"&&data?.match){setView("room");return;}
  stop();shortcut.focus();
 }
 function stop(reason=""){
  if(window.nrBattleActive)window.nrBattleStop?.();if(window.nrRunnerActive)window.nrRunnerStop?.();
  if(!opened&&!joined)return;
  if(reason)exitNotice=reason;lastServerContact=0;hiddenAt=0;workLostAt=0;
  stopAudio();resetArena();resetMedals();resetClocks();resetFinale();pane.querySelectorAll(".ng-arena-celebrate,.ng-arena-reaction-pop").forEach(n=>n.remove());closeProfile(false);window.nrGamesChat?.stop();
  const wasJoined=joined;epoch++;opened=false;joined=false;waiting=false;inFlight=false;pending=null;lastRankAt=0;data=null;ranking=null;currentMatch="";resignConfirm=false;lastDraw="";view="room";nicknameDraft=null;pendingResignId=null;
  clearInterval(timer);timer=null;displayRanking(false);rankOffered=false;rankTab=null;rankBody.replaceChildren();rankBody.scrollTop=0;overlay.hidden=true;body.replaceChildren();showMessage("");
  shortcut.setAttribute("aria-expanded","false");
  if(wasJoined)Promise.resolve(db.rpc("nerocar_games",{p_action:"leave"})).catch(()=>{});
 }
 window.nrGamesConfigure=configure;
 window.nrGamesStatus=status;
 window.nrGamesStop=stop;
 function open(){
  if(!allowed()||window.nrBattleActive||window.nrRunnerActive)return;
  opened=true;joined=false;data=null;ranking=null;resignConfirm=false;selectedGame=null;view="room";lastDraw="";rankOffered=false;rankTab=null;displayRanking(false);rankBody.scrollTop=0;
  overlay.hidden=false;shortcut.setAttribute("aria-expanded","true");showMessage(exitNotice);exitNotice="";draw(true);startAudio(true);close.focus();
 }
 shortcut.addEventListener("click",open);
 overlay.addEventListener("click",e=>{if(e.target===overlay)closeCurrent();});
 rankLayer.addEventListener("click",e=>{if(e.target===rankLayer)closeRanking();});
 profileLayer.addEventListener("click",e=>{if(e.target===profileLayer)closeProfile();});
 document.addEventListener("keydown",e=>{if(opened&&e.key==="Escape"){e.preventDefault();closeCurrent();}});
 document.addEventListener("visibilitychange",()=>{
  if(!opened)return;
  if(document.hidden){
   if(!hiddenAt)hiddenAt=Date.now();
   stopAudio();
   // Keep the current table, match, profile and chat draft during brief backgrounding.
   // Heartbeats stop while hidden; the server expires presence after 60 seconds.
   return;
  }
  const keptDraft=cameraDraft();hiddenAt=0;
  if(!allowed()){stop("Partida pausada para priorizar a corrida.");return;}
  if(timeoutExpired()&&!keptDraft){stop("Sala desconectada após 60 segundos sem resposta. Sua partida foi preservada.");return;}
  if(keptDraft&&joined)lastServerContact=Date.now();
  startAudio();
  if(joined&&!inFlight)void request("state",{},true);
 });
 function start(initialView="room"){
  if(!allowed()||joined)return;
  view=initialView==="chat"&&chatAllowed()?"chat":"room";if(view==="chat")stopAudio();else startAudio();
  if(view==="chat")rankOffered=true;
  joined=true;lastServerContact=Date.now();showMessage(view==="chat"?"Conectando ao chat…":"Conectando à sala…");draw(true);void request("state");
  timer=setInterval(()=>{if(!checkGrace())return;if(joined&&!inFlight&&!document.hidden)void request(rankVisible&&Date.now()-lastRankAt>15000?"ranking":"state",{},true);},3000);
  clearInterval(clockInterval);clockInterval=setInterval(refreshClockDisplay,200);
 }
 async function request(action,params={},silent=false){
  if(!joined||!allowed())return;
  if(action==="move"||action==="group_move"){const m=action==="move"?data?.match:data?.group_match;if(m?.clock){if(params.p_avatar==null)params={...params,p_avatar:m.clock.revision};if(m.clock.running&&remainingFor(m)===0){action="state";params={};silent=true;}}}
  if(inFlight){if(!silent)pending={action,params};return;}
  inFlight=true;waiting=!silent;const token=epoch;if(waiting)draw();
  try{
   const response=action==="nickname"?await db.rpc("nerocar_games_set_nickname",{p_nickname:params.p_nickname}):await db.rpc("nerocar_games",{p_action:action,...params});
   if(token!==epoch||!joined){if(!joined)void db.rpc("nerocar_games",{p_action:"leave"});return;}
   if(response.error)throw new Error(response.error.message||"Falha de conexão");
   lastServerContact=Date.now();const r=response.data;
   if(!r?.ok){
    if(r?.blocked){stop();return;}
    showMessage(r?.message||"Não foi possível concluir.",true);if(action==="rematch")finaleError=r?.message||"Não foi possível iniciar a revanche.";return;
   }
   const m=r.match,g=r.group_match,prevGroup=data?.group_match;
   const justSuspended=data?.match?.status==="playing"&&r.pending_matches?.some(p=>p.id===data.match.id);
   if(m&&["invited","playing"].includes(m.status)&&(m.id!==currentMatch||(data?.match?.status==="invited"&&m.status==="playing"))){closeProfile(false);view="match";resignConfirm=false;rankOffered=true;displayRanking(false);}
   if(m?.status==="finished"&&!justSuspended&&(data?.match?.status==="playing"||action==="resign_suspended")){closeProfile(false);view="match";resignConfirm=false;rankOffered=true;displayRanking(false);}
   if(justSuspended){closeProfile(false);view="room";resignConfirm=false;rankOffered=true;displayRanking(false);}
   if(action==="resume"||action==="resign_suspended")pendingResignId=null;
   if(m?.id!==currentMatch){resignConfirm=false;selectedPiece=null;selectionKey="";}
   if(m&&["invited","playing"].includes(m.status)&&m.id!==currentMatch)selectedGame=m.game||"velha";
   currentMatch=m?.id||"";
   if(gameActive(g)&&(!prevGroup||prevGroup.id!==g.id||!gameActive(prevGroup)||action==="group_sit")){closeProfile(false);view="group";selectedGame="domino";rankOffered=true;displayRanking(false);resignConfirm=false;if(g.status==="playing")fx("start");}
   if(g&&["finished","cancelled"].includes(g.status)&&gameActive(prevGroup)&&prevGroup.id===g.id){view="group";selectedGame="domino";rankOffered=true;displayRanking(false);if(g.status==="finished"&&!g.spectator)fx(g.winner===r.me?.id?"win":g.winner?"loss":"draw");}
   if(view==="group"&&!g){view="room";selectedGame="domino";}
   const groupWin=g?.status==="finished"&&g.winner===r.me?.id&&(prevGroup?.id!==g.id||prevGroup?.status!=="finished");
   const medalWin=m?.status==="finished"&&m.winner===r.me?.id&&(data?.match?.id!==m.id||data?.match?.status!=="finished");matchFx(data?.match,m,r.me);data=r;updateClockSnapshot(r);void refreshMedals(medalWin||groupWin);if(view==="match"&&m){startAudio();void arenaRefresh(m);}
   if(action==="nickname"){nicknameDraft=null;showMessage("Apelido salvo.");}
   if(r.weekly){ranking={weekly:r.weekly,monthly:r.monthly||[],overall:r.overall,month_label:r.month_label||"",my_medals:r.my_medals||{},history:r.history||[],arcade_rank:r.arcade_rank||{}};lastRankAt=Date.now();}
   if(action!=="nickname"&&(!silent||msg==="Conectando à sala…"||msg==="Conexão instável. Reconectando…"))showMessage("");
   if(justSuspended)showMessage("Partida suspensa. O tabuleiro foi salvo e nenhum ponto foi alterado.");
  }catch(e){
   if(token===epoch&&joined){showMessage("Conexão instável. Reconectando…",true);if(action==="rematch")finaleError="Conexão instável. Tente novamente.";}
  }finally{
   if(token===epoch&&joined){if(action==="rematch")finaleBusy=false;inFlight=false;waiting=false;draw();if(pending){const next=pending;pending=null;void request(next.action,next.params);}}
  }
 }
 function setView(v){
  if(v==="match"&&data?.group_match&&(gameActive(data.group_match)||groupSeat()&&selectedGame==="domino"))v="group";
  if(v==="chat"&&!chatAllowed())return;
  if(v==="rank"){rankOffered=true;rankBody.scrollTop=0;displayRanking(true);draw(true);void request("ranking");return;}
  if(rankVisible)displayRanking(false);
  view=v;if(v==="chat")stopAudio();else startAudio();resignConfirm=false;showMessage("");draw(true);if(v==="match"&&data?.match)void arenaRefresh(data.match);
 }
 function playerTile(p,mark,active){
  const n=el("div","ng-player "+(mark==="X"?"ng-side-x":"ng-side-o")+(active?" ng-player-active":""));n.append(portrait(p));
  const b=el("div","ng-player-copy");b.append(profileName(p),el("span","ng-mark "+(mark==="X"?"ng-x":"ng-o"),mark+" · "+(p?.id===data.me.id?"Você":"Adversário")));
  if(p?.id){const profile=button("Ver perfil","ng-match-profile-link",()=>openProfile(p.id,profile));profile.setAttribute("aria-label","Consultar perfil de "+(p.name||"Jogador")+" sem sair do jogo");b.append(profile);}
  n.append(b);return n;
 }
 function heading(txt,extra){const h=el("div","ng-heading");h.append(el("h3","",txt));if(extra)h.append(el("span","ng-muted",extra));return h;}
 function renderOnline(){
  const list=Array.isArray(data.online_players)?data.online_players:[data.me,...(data.lobby||[])];
  const online=el("section","ng-online-section");
  const top=el("div","ng-online-head");
  const cap=el("div");cap.append(el("h3","","Jogadores online"),el("span","ng-muted","Na sala do jogo"));
  const count=el("span","ng-online-count");count.append(el("i","ng-live-dot"),el("strong","",String(list.length)+" online"));const tools=el("div","ng-profile-online-tools");const profiles=button("Perfis","ng-profile-directory-trigger",()=>openDirectory(profiles));profiles.setAttribute("aria-label","Ver perfis de todos os jogadores");tools.append(count,profiles);top.append(cap,tools);online.append(top);
  const grid=el("div","ng-roster");
  if(!list.length)grid.append(el("div","ng-empty","Nenhum jogador online na sala."));
  for(const p of list){
   const busy=p.status==="playing",invited=p.status==="invited",suspended=p.status==="suspended";
   const card=el("div","ng-roster-card"+(busy||invited||suspended?" ng-roster-busy":""));
   card.append(portrait(p,"ng-small"));
   const info=el("div","ng-player-copy");
   const name=profileName(p,p.name+(p.id===data.me.id?" (você)":""));
   info.append(name,el("span","ng-roster-status "+(busy?"ng-roster-playing":invited?"ng-roster-invited":suspended?"ng-roster-suspended":"ng-roster-available"),busy?"● Jogando • indisponível":invited?"● Em desafio":suspended?"● Partida pendente":"● Disponível"));
   if(p.table_id!=null)info.append(el("span","ng-seat-meta",(p.table_game==="domino"?"Dominó · ":"")+"Mesa "+String(p.table_id).padStart(2,"0")));
   else if(!busy&&!invited&&!suspended)info.append(el("span","ng-seat-meta","Na sala"));
   if(p.role==="reserve")info.append(el("span","ng-seat-meta","Conecta Drives"));else if(p.role==="passenger")info.append(el("span","ng-seat-meta","Passageiro"));
   card.append(info);grid.append(card);
  }
  online.append(grid);body.append(online);
 }
 function renderTables(){
  const desks=Array.isArray(data.tables)?data.tables:[],me=data.me.id;
  const mine=desks.find(d=>d.seats.some(s=>s.player?.id===me));
  const myMatch=data.match&&["invited","playing"].includes(data.match.status),blocked=!!data.must_resume;
  body.append(heading("Escolha uma mesa",desks.length+" mesas"),el("p","ng-muted",blocked?"As mesas ficam bloqueadas para você até resolver sua partida pendente.":"Sente em uma cadeira. Com os dois lugares ocupados, vocês podem se desafiar."));
  if(myMatch){const resume=button("Voltar à partida","ng-primary ng-resume",()=>setView("match"));body.append(resume);}
  const grid=el("div","ng-table-grid");
  for(const d of [...desks].sort((a,b)=>Number(b.id===mine?.id)-Number(a.id===mine?.id)||a.id-b.id)){
   const self=d.seats.find(s=>s.player?.id===me),other=d.seats.find(s=>s.player&&s.player.id!==me);
   const playing=d.seats.some(s=>s.status==="playing"),inviting=d.seats.some(s=>s.status==="invited"),occupied=d.seats.filter(s=>s.player).length;
   const locked=playing||inviting,paused=playing&&d.seats.some(s=>s.player&&s.ready===false);
   const tableReady=!locked&&occupied===2&&d.seats.every(s=>s.ready!==false);
   const card=el("section","ng-table"+(self?" ng-table-mine":"")+(locked?" ng-table-busy":""));
   const cap=el("div","ng-table-cap");
   cap.append(el("h3","","Mesa "+String(d.id).padStart(2,"0")),el("span","ng-chip"+(locked?" ng-chip-busy":tableReady?" ng-chip-ready":occupied===1?" ng-chip-waiting":""),paused?"Pausada":playing?"Em partida":inviting?"Em desafio":tableReady?"Pronta para jogar":occupied===1?"Aguardando":"Livre"));
   card.append(cap);
   const seats=el("div","ng-table-seats");
   d.seats.forEach((s,i)=>{
    const side=i===0?"ng-side-x":"ng-side-o",spot=el("div","ng-table-seat "+side);
    if(s.player){
     const active=s.status==="playing",invite=s.status==="invited",ready=s.ready!==false;
     const state=active?(ready?"Jogando":"Pausado"):invite?"Em desafio":ready?"Disponível":"Indisponível";
     spot.append(el("span","ng-chair-status "+(active||invite||!ready?"ng-chair-busy":"ng-chair-ready"),state));
     const chair=el("div","ng-chair ng-chair-occupied");chair.append(portrait(s.player,"ng-small"));spot.append(chair);
     const name=profileName(s.player);spot.append(name);
     if(s.player.id===me)spot.append(el("span","ng-chair-you","Você"));
    }else{
     spot.append(el("span","ng-chair-status","Vaga"));
     const chair=el("div","ng-chair ng-chair-empty");chair.setAttribute("aria-hidden","true");chair.append(el("i","ng-chair-back"),el("i","ng-chair-cushion"));spot.append(chair);
     if(locked||myMatch||blocked){spot.append(el("span","ng-seat-empty",locked?"Reservada":blocked?"Partida pendente":"Indisponível"));}
     else{
      const sit=button("＋ SENTAR","ng-seat-button ng-seat-cta",()=>request("sit",{p_cell:s.id}));
      sit.setAttribute("aria-label","Sentar na mesa "+d.id+", cadeira "+(i+1));spot.append(sit);
     }
    }
    seats.append(spot);
    if(i===0){const surface=el("div","ng-table-surface");surface.setAttribute("aria-hidden","true");const mini=el("div","ng-table-mini");for(let j=0;j<9;j++)mini.append(el("i",""));surface.append(mini);seats.append(surface);}
   });
   card.append(seats);
   if(playing)card.append(el("p","ng-table-status",paused?"Partida pausada. Os lugares estão reservados.":"Os dois estão jogando e não podem aceitar outro desafio."));
   else if(inviting)card.append(el("p","ng-table-status","Aguardando o aceite do desafio."));
   else if(self&&!myMatch&&!blocked){
    const actions=el("div","ng-actions");
    if(tableReady&&other){
     const g=selectedGame||"velha";
     const b=button("Desafiar · "+gameName(g),"ng-primary ng-gallery-challenge",()=>request(g==="velha"?"invite":"invite_"+g,{p_target:other.player.id}));b.disabled=waiting;card.append(b);
    }
    actions.append(button("Levantar","ng-secondary",()=>request("stand")));card.append(actions);
    if(!other)card.append(el("p","ng-muted","Você está disponível. Aguarde alguém sentar."));
    else if(!tableReady)card.append(el("p","ng-muted","Aguardando os dois ficarem disponíveis."));
   }else if(tableReady)card.append(el("p","ng-muted","Os dois estão disponíveis para se desafiarem."));
   grid.append(card);
  }
  body.append(grid);
 }
 function renderPending(){
  const pending=Array.isArray(data.pending_matches)?data.pending_matches:[];
  if(!pending.length)return false;
  const section=el("section","ng-pending-section"+(data.must_resume?" ng-pending-locked":""));
  section.append(heading("⏸ Partidas pendentes",pending.length+""));
  section.append(el("p","ng-muted",data.must_resume?"Você saiu de uma partida. Resolva-a antes de iniciar outro desafio. Não há prazo e as corridas têm prioridade.":"O adversário saiu da partida. Você pode jogar em outra mesa enquanto aguarda."));
  for(const p of pending){
   const rival=p.x?.id===data.me.id?p.o:p.x;
   const card=el("div","ng-pending-card");
   const top=el("div","ng-pending-top");top.append(portrait(rival,"ng-small"));
   const info=el("div","ng-player-copy");info.append(profileName(rival),el("span","ng-muted",p.locked?"Sua partida obrigatória":"Aguardando o adversário"));top.append(info);
   const mini=el("div","ng-pending-board");mini.setAttribute("aria-label","Tabuleiro salvo");
   if(!p.game||p.game==="velha"){for(const mark of (p.board||"---------"))mini.append(el("span",mark==="X"?"ng-x":mark==="O"?"ng-o":"",mark==="-"?"·":mark));top.append(mini);}else info.append(el("span","ng-game-label",gameName(p.game)));card.append(top);
   card.append(el("p","ng-muted",p.can_resume?"Os dois estão disponíveis. Retome de onde pararam.":"Aguarde os dois ficarem disponíveis. O tabuleiro e a vez estão salvos."));
   const actions=el("div","ng-actions");
   if(pendingResignId===p.id){
    actions.append(button("Confirmar derrota","ng-danger",()=>{pendingResignId=null;void request("resign_suspended",{p_target:p.id});}),button("Cancelar","ng-secondary",()=>{pendingResignId=null;draw(true);}));
    card.append(el("p","ng-muted","Ao desistir, a partida será concluída como derrota e contará para o histórico."));
   }else{
    const resume=button("▶ Retomar","ng-primary",()=>request("resume",{p_target:p.id}));resume.disabled=!p.can_resume;
    const resign=button("Desistir","ng-secondary",()=>{pendingResignId=p.id;draw(true);});resign.disabled=!p.can_resign;
    actions.append(resume,resign);
   }
   card.append(actions);section.append(card);
  }
  body.append(section);return true;
 }
 function gameArt(g){
  const art=el("div","ng-gallery-art ng-gallery-art-"+g);art.setAttribute("aria-hidden","true");
  if(g==="velha"){const board=el("div","ng-gallery-tic");for(const v of ["X","","O","","X","","O","","X"])board.append(el("i",v==="X"?"ng-gallery-x":v==="O"?"ng-gallery-o":"",v));art.append(board);}
  else if(g==="damas"){const board=el("div","ng-gallery-checker");for(let i=0;i<36;i++){const r=Math.floor(i/6),c=i%6,v=(r+c)%2===1;const sq=el("i",v?"ng-gallery-dark":"");if(v&&(r<2||r>3))sq.append(el("b",r<2?"ng-gallery-o":"ng-gallery-x"));board.append(sq);}art.append(board);}
  else if(g==="domino"){const dots=["","5","19","159","1379","13579","134679"];for(const pair of [[6,3],[3,5]]){const tile=el("span","ng-gallery-domino");for(const n of pair){const face=el("span","ng-gallery-domino-face");for(let i=1;i<=9;i++)face.append(el("i",dots[n].includes(String(i))?"ng-dot":""));tile.append(face);}art.append(tile);}}
  else {const board=el("div","ng-gallery-four");for(let i=0;i<42;i++){const r=Math.floor(i/7),c=i%7,on=r===5||r===4&&c>1&&c<6||r===3&&(c===2||c===4);board.append(el("i",on?((c+r)%2?"ng-gallery-x":"ng-gallery-o"):""));}art.append(board);}
  return art;
 }
 function gameGallery(){
  const section=el("section","ng-gallery");
  const banner=el("div","ng-gallery-brand");const logo=el("span","ng-gallery-logo","N");logo.setAttribute("aria-hidden","true");const brand=el("div","ng-gallery-brand-copy");brand.append(el("small","","NEROCAR"),el("strong","","GAMES"));banner.append(logo,brand);section.append(banner);
  section.append(el("h3","ng-gallery-heading","Escolha seu jogo"));
  const grid=el("div","ng-gallery-grid");const desc={velha:"Estratégia rápida",damas:"Capture as peças",domino:"2–4 jogadores",conecta4:"Alinhe quatro"};
  for(const g of ["velha","damas","domino","conecta4"]){const b=button("","ng-gallery-card ng-gallery-card-"+g,()=>{selectedGame=g;if(!joined)start("room");else{body.scrollTop=0;draw(true);}});b.setAttribute("aria-label",(!joined&&!clientMode?"Estou estacionado, jogar ":"Jogar ")+gameName(g));b.disabled=waiting;b.append(gameArt(g));const copy=el("span","ng-gallery-copy");copy.append(el("strong","",gameName(g)),el("small","",desc[g]));const go=el("span","ng-gallery-go","Jogar ›");go.setAttribute("aria-hidden","true");b.append(copy,go);grid.append(b);}
  const battle=button("","ng-gallery-card",async()=>{if(!allowed()||waiting||data?.must_resume||["playing","invited"].includes(data?.match?.status)||data?.group_match&&!data.group_match.spectator&&gameActive(data.group_match)){showMessage("Finalize sua partida antes de entrar no Battle.");return;}battle.disabled=true;try{if(!window.nrBattleOpen)await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="nerocar-battle.js?v=13";script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error("Battle indisponível"));};document.head.append(script);});if(!allowed()||!opened)return;stop();window.nrBattleOpen({db,allowed,onClose:open});}catch(e){showMessage("Não foi possível abrir o Nerocar Battle. Tente novamente.");}finally{battle.disabled=false;}});
  battle.style.cssText="grid-column:1/-1;min-height:92px;background:linear-gradient(110deg,#18293e,#293b5f);border:2px solid #ffd43b;color:white";const ba=el("span","","⚔️");ba.style.cssText="font-size:38px;padding:8px";const bc=el("span","ng-gallery-copy");bc.append(el("strong","","NEROCAR BATTLE"),el("small","","Batalha online • até 4 × 4 • 10 personagens"));battle.append(ba,bc,el("span","ng-gallery-go","Jogar ›"));grid.append(battle);
  const runner=button("","ng-gallery-card",async()=>{if(!allowed()||waiting||data?.must_resume||["playing","invited"].includes(data?.match?.status)||data?.group_match&&!data.group_match.spectator&&gameActive(data.group_match)){showMessage("Finalize sua partida antes de entrar no Rozemar Ligeirinho.");return;}runner.disabled=true;try{if(!window.nrRunnerOpen)await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="nerocar-runner.js?v=4";script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error("Rozemar Ligeirinho indisponível"));};document.head.append(script);});if(!allowed()||!opened)return;stop();window.nrRunnerOpen({db,allowed,onClose:open});}catch(e){showMessage("Não foi possível abrir o Rozemar Ligeirinho. Tente novamente.");}finally{runner.disabled=false;}});
  runner.style.cssText="grid-column:1/-1;min-height:92px;background:linear-gradient(125deg,#183c35,#172c41);border:2px solid #ffd43b;color:white";const ra=el("img");ra.src="rozemar-corrida.webp?v=1";ra.alt="Rozemar Ligeirinho";ra.style.cssText="width:76px;height:76px;object-fit:contain;flex:0 0 76px";const rc=el("span","ng-gallery-copy");rc.append(el("strong","","ROZEMAR LIGEIRINHO"),el("small","","Corredor infinito • dispute o recorde geral"));runner.append(ra,rc,el("span","ng-gallery-go","Jogar ›"));grid.append(runner);
  section.append(grid);return section;
 }
 function renderLobby(){
  if(!selectedGame)body.append(gameGallery());
  else{const row=el("div","ng-gallery-selected");row.append(gameArt(selectedGame));const text=el("div","ng-gallery-selected-copy");text.append(el("small","","JOGO ESCOLHIDO"),el("strong","",gameName(selectedGame)));row.append(text,button("Trocar jogo","ng-secondary",()=>{selectedGame=null;body.scrollTop=0;draw(true);}));body.append(row);}
  if(chatAllowed())body.append(button("💬 ABRIR CHAT GERAL","ng-chat-entry",()=>setView("chat")));
  body.append(rulebook(selectedGame));renderPending();renderOnline();if(selectedGame==="domino")renderGroupTables();else if(selectedGame)renderTables();
  else if(data.match&&["invited","playing"].includes(data.match.status))body.append(button("Voltar à partida","ng-primary ng-resume",()=>setView("match")));
 }
 const dominoPipPatterns=[[],[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]];
 function dominoPipFace(value,mini=false){const n=Math.max(0,Math.min(6,Math.trunc(Number(value)||0))),face=el("span",mini?"ng-domino-pip-face ng-domino-pip-mini":"ng-domino-half ng-domino-pip-face");const pattern=dominoPipPatterns[n];
  for(let i=1;i<=9;i++)face.append(el("i",pattern.includes(i)?"ng-domino-pip ng-domino-pip-on":"ng-domino-pip"));face.setAttribute("aria-hidden","true");return face;
 }
 function dominoTile(n){const a=Math.floor(n/7),b=n%7,t=el("span","ng-domino-tile ng-domino-pip-tile");t.append(dominoPipFace(a),dominoPipFace(b));t.setAttribute("role","img");t.setAttribute("aria-label","Pedra "+a+" e "+b);return t;}
 function dominoEnd(label,value){const t=el("span","ng-domino-end-label");t.append(el("span","",label));if(value<0)t.append(el("b","","—"));else{const f=dominoPipFace(value,true);f.removeAttribute("aria-hidden");f.setAttribute("role","img");f.setAttribute("aria-label",String(value)+" pintas");t.append(f);}return t;}
 function damasIsCapture(board,move,mark,taken){
  // Only server-approved moves are examined; a long king move across empty squares is not a capture.
  const from=Math.floor(move/100)-1,to=move%100-1;
  if(from<0||from>=64||to<0||to>=64||from===to)return false;
  const r=Math.floor(from/8),c=from%8,rr=Math.floor(to/8),cc=to%8;
  if(Math.abs(rr-r)!==Math.abs(cc-c))return false;
  const dr=Math.sign(rr-r),dc=Math.sign(cc-c),enemy=mark==="X"?"o":"x";
  for(let y=r+dr,x=c+dc;y!==rr;y+=dr,x+=dc){
   const at=y*8+x;
   if(board[at]?.toLowerCase()===enemy&&!taken.has(at+1))return true;
  }
  return false;
 }
 function arcadeBoard(m,mark,canMove){
  const g=m.game,s=m.game_state||{},area=el("div","ng-arcade");const key=m.id+"|"+m.turn+"|"+JSON.stringify(s);
  if(selectionKey!==key){selectionKey=key;selectedPiece=null;}
  const play=p=>{selectedPiece=null;void request("move",{p_target:m.id,p_cell:p});};
  if(g==="conecta4"){
   const b=s.board||"------------------------------------------",grid=el("div","ng-connect-board");
   grid.setAttribute("role","group");grid.setAttribute("aria-label","Tabuleiro Conecte 4");
   for(let i=0;i<42;i++){const col=i%7,cell=b[i],win=(s.winning||[]).includes(i+1),tile=button("","ng-connect-cell "+(cell==="X"?"ng-piece-x":cell==="O"?"ng-piece-o":"")+(win?" ng-piece-win":""),()=>play(col+1));tile.disabled=!canMove||b[col]!=="-";tile.setAttribute("aria-label","Coluna "+(col+1)+(cell==="-"?", vazia":", "+cell));grid.append(tile);}
   area.append(grid,el("p","ng-muted","Toque em uma coluna para soltar a peça. Alinhe quatro para vencer."));
  }else if(g==="damas"){
   const b=s.board||"-".repeat(64),legal=canMove?(s.legal||[]):[],forced=Number(s.forced||0),taken=new Set((s.taken||[]).map(Number)),modern=s.rules==="br64";
   if(forced&&canMove)selectedPiece=forced;
   const grid=el("div","ng-damas-board");grid.setAttribute("role","group");grid.setAttribute("aria-label","Tabuleiro de Damas");
   const sources=new Set(legal.map(p=>Math.floor(p/100))),targets=new Set(legal.filter(p=>Math.floor(p/100)===selectedPiece).map(p=>p%100));
   const captureSources=new Set(legal.filter(p=>damasIsCapture(b,p,mark,taken)).map(p=>Math.floor(p/100)));
   if(captureSources.size){
    const warning=el("div","ng-damas-capture-warning");warning.setAttribute("role","status");
    warning.style.cssText="display:flex;align-items:center;gap:10px;padding:11px 13px;margin:0 0 10px;border:1px solid #e9bb3a;border-radius:12px;background:#30270e;color:#ffe18a;text-align:left;line-height:1.4";
    const symbol=el("span","","⚠");symbol.setAttribute("aria-hidden","true");symbol.style.cssText="font-size:24px;line-height:1;flex-shrink:0";
    const message=el("div","");const title=el("strong","",forced?"Continue a captura!":"Captura obrigatória!");title.style.display="block";
    const detail=el("small","",forced?"Capture com a mesma pedra até completar a sequência.":captureSources.size===1?"Você tem uma pedra para capturar. Toque na pedra destacada.":"Você tem capturas disponíveis. Escolha uma das pedras destacadas.");detail.style.cssText="display:block;color:#e7d7a6;margin-top:3px;font-size:12px";
    message.append(title,detail);warning.append(symbol,message);area.append(warning);
   }
   for(let visual=0;visual<64;visual++){const i=mark==="O"?63-visual:visual,r=Math.floor(i/8),c=i%8,at=i+1,p=b[i],valid=targets.has(at),source=sources.has(at),captureSource=captureSources.has(at);
    const cell=button("","ng-damas-cell "+((r+c)%2?"ng-dark-square":"ng-light-square")+(valid?" ng-target":"")+(selectedPiece===at?" ng-selected-square":""),()=>{if(valid)play(selectedPiece*100+at);else if(source){selectedPiece=at;draw(true);}});
    cell.disabled=!canMove||(!source&&!valid);cell.setAttribute("aria-label","Casa "+at+(p!=="-"?", peça "+p:"")+(taken.has(at)?", capturada":captureSource?", captura obrigatória":source?", jogada disponível":""));if(captureSource&&selectedPiece!==at)cell.style.boxShadow="inset 0 0 0 4px #ffce00,inset 0 0 16px rgba(255,206,0,.3)";else if(modern&&source&&selectedPiece!==at)cell.style.boxShadow="inset 0 0 0 2px #e9bb3a";
    if(p&&p!=="-"){const piece=el("span","ng-damas-piece "+(p.toLowerCase()==="x"?"ng-piece-x":"ng-piece-o"),p===p.toUpperCase()?"♛":"");if(taken.has(at)){piece.style.opacity=".38";piece.style.filter="grayscale(.7)";}cell.append(piece);}else if(valid)cell.append(el("span","ng-damas-target",""));
    grid.append(cell);
   }
   area.append(grid,el("p","ng-muted",forced?"Continue a sequência obrigatória com a mesma peça.":modern?"Capture a maior quantidade possível de peças. A dama percorre toda a diagonal.":"Partida anterior: captura obrigatória, dama de alcance curto."));
  }else if(g==="domino"){
   const hand=Array.isArray(s.hand)?s.hand:[],chain=Array.isArray(s.chain)?s.chain:[],left=Number(s.left??-1),right=Number(s.right??-1),pile=Number(s.pile_count||0);
   const fits=(n,end)=>end===-1||Math.floor(n/7)===end||n%7===end;
   const stats=el("div","ng-domino-stats");stats.append(el("span","","Adversário: "+int(s.other_count)+" peças"),el("span","","Monte: "+pile));area.append(stats);
   const ends=el("div","ng-domino-ends");ends.append(dominoEnd("Esquerda",left),dominoEnd("Direita",right));area.append(ends);
   const row=el("div","ng-domino-chain");if(chain.length)for(const n of chain)row.append(dominoTile(n));else row.append(el("span","ng-muted","Mesa vazia • jogue a primeira peça"));area.append(row);
   area.append(el("strong","","Suas peças"));const h=el("div","ng-domino-hand");
   for(const n of hand){const tile=button("","ng-domino-button"+(selectedPiece===n?" ng-domino-selected":""),()=>{selectedPiece=n;draw(true);});tile.append(dominoTile(n));tile.disabled=!canMove||!fits(n,left)&&!fits(n,right);h.append(tile);}area.append(h);
   const actions=el("div","ng-actions"),has=hand.some(n=>fits(n,left)||fits(n,right));
   if(selectedPiece!==null&&hand.includes(selectedPiece)&&canMove){const a=button("← Esquerda","ng-primary",()=>play(selectedPiece*2+1));a.disabled=!fits(selectedPiece,left);const b=button("Direita →","ng-primary",()=>play(selectedPiece*2+2));b.disabled=!fits(selectedPiece,right);actions.append(a,b);}
   if(canMove&&!has){actions.append(button(pile?"Comprar peça":"Passar vez","ng-primary",()=>play(pile?1000:1001)));}
   area.append(actions,el("p","ng-muted","Encaixe uma peça em uma ponta. Se não houver encaixe, compre ou passe. Vence quem esvaziar a mão; no bloqueio, ganha quem tiver menos pontos."));
  }return area;
 }
 function renderMatch(){
  const m=data.match, me=data.me;
  if((!m||m.status==="finished"&&data.must_resume)&&renderPending()&&(data.must_resume||!m)){body.append(button("Voltar à sala","ng-secondary",()=>setView("room")));return;}
  if(m&&["invited","playing","finished"].includes(m.status)){
   const match=el("section","ng-match ng-arena-layout ng-match-stage");
   const x=playerTile(m.x,"X",m.status==="playing"&&m.turn==="X"),o=playerTile(m.o,"O",m.status==="playing"&&m.turn==="O");
   const players=el("div","ng-match-players ng-compact-players"),score=arenaId===m.id?arena?.score:null;const middle=el("div","ng-compact-score");middle.append(el("strong","",score?String(score.x)+" × "+String(score.o):"— × —"),el("small","","Vitórias"),el("small","",score?String(score.draws)+" empates":""));if(m.game==="damas"&&m.status==="playing"){const live=liveStats(m,m.x.id===me.id?"X":"O");middle.append(el("small","ng-capture-count",live.x+" × "+live.o+" capturas"));}players.append(x,middle,o);match.append(players);
   const myMark=m.x.id===me.id?"X":"O";
   if(m.status==="invited"){
    const incoming=m.o.id===me.id;
    match.append(el("h3","ng-turn",incoming?"Convite para jogar!":"Aguardando aceite…"),el("p","ng-muted",incoming?"Seu adversário está esperando você.":"O convite expira em 90 segundos."));
    const actions=el("div","ng-actions");
    if(incoming){actions.append(button("Aceitar","ng-primary",()=>request("accept",{p_target:m.id})),button("Recusar","ng-secondary",()=>request("decline",{p_target:m.id})));}else actions.append(button("Cancelar convite","ng-secondary",()=>request("cancel",{p_target:m.id})));
    match.append(actions);
   }else{
    const finished=m.status==="finished",myTurn=m.turn===myMark;const timing=el("div","ng-match-timing");
    let label;
    if(finished)label=m.winner===me.id?"🏆 Você venceu!":m.winner?"Boa partida! Seu adversário venceu.":"🤝 Empate!";
    else label=m.paused?"⏸ Partida pausada":myTurn?"Sua vez de jogar!":"Vez do adversário";
    timing.append(finished?el("h3","ng-turn ng-result",label):turnBanner(myTurn,!!m.paused,(myMark==="X"?m.o:m.x)?.name||"adversário"));if(m.clock)timing.append(clockCard(m));match.append(timing);
    if(m.paused&&!finished)match.append(el("p","ng-muted","Seu adversário está indisponível. A partida fica salva."));
    const playfield=el("div","ng-playfield");if(m.game&&m.game!=="velha"){playfield.append(arcadeBoard(m,myMark,!finished&&!waiting&&!m.paused&&myTurn));}else{
    const board=el("div","ng-board");board.setAttribute("role","group");board.setAttribute("aria-label","Tabuleiro do jogo da velha");
    for(let i=0;i<9;i++){
     const cell=m.board[i],win=(m.winning_line||[]).includes(i+1);
     const tile=button(cell==="-"?"":cell,"ng-cell "+(cell==="X"?"ng-x":cell==="O"?"ng-o":"")+(win?" ng-win":""),()=>request("move",{p_target:m.id,p_cell:i+1}));
     tile.disabled=finished||waiting||m.paused||!myTurn||cell!=="-";
     tile.setAttribute("aria-label","Casa "+(i+1)+(cell==="-"?", vazia":", "+cell));
     board.append(tile);
    }
    playfield.append(board);}match.append(playfield);
    const extras=el("div","ng-match-extras");if(!m.paused&&!finished)extras.append(arenaReactions(m));extras.append(rulebook(m.game||"velha"));match.append(extras);
    if(finished){
     const total=int(data.my_progress?.games);
     match.append(el("p","ng-score-note",data.my_progress&&total<=30?(total===30?"🎉 Júnior desbloqueado! Próxima partida vale pontos.":"Classificatória · "+total+"/30 partidas · Sem pontos no ranking"):(m.winner===me.id?"+3 pontos no ranking":m.winner?"0 ponto":"+1 ponto no ranking")));
     if(m.reason==="resigned")match.append(el("p","ng-muted","Partida encerrada por desistência."));
     if(Array.isArray(data.tables)){
      const rival=m.x.id===me.id?m.o.id:m.x.id;
      const same=data.tables.some(d=>d.seats.every(s=>s.status==="free"&&s.player&&s.ready!==false)&&d.seats.some(s=>s.player?.id===me.id)&&d.seats.some(s=>s.player?.id===rival));
      const actions=el("div","ng-actions ng-end-actions");const again=button("↻ Desafiar novamente","ng-primary",()=>request("rematch",{p_target:m.id}));
      again.disabled=!same||!!data.must_resume;if(!same||data.must_resume)again.setAttribute("aria-describedby","ng-rematch-hint");
      actions.append(again,button("Voltar à sala","ng-secondary",()=>setView("room")));match.append(actions);
      if(!same){const hint=el("p","ng-muted","Para repetir, os dois precisam estar livres e na mesma mesa.");hint.id="ng-rematch-hint";match.append(hint);}
     }
    }
    else {
     const actions=el("div","ng-actions");
     if(resignConfirm){actions.append(button("Confirmar desistência","ng-danger",()=>{resignConfirm=false;void request("resign",{p_target:m.id});}),button("Continuar","ng-secondary",()=>{resignConfirm=false;draw(true);}));}
     else actions.append(button("Desistir","ng-secondary",()=>{resignConfirm=true;draw(true);}));
     match.append(actions);
    }
   }
   body.append(match);
   return;
  }
  body.append(el("div","ng-empty","Você ainda não tem uma partida. Escolha uma mesa na sala."),button("Ir para a sala","ng-primary ng-resume",()=>setView("room")));
 }
 function renderNickname(first){
  const form=el("form","ng-intro");
  const label=el("label","","Seu apelido no jogo");label.htmlFor="ngNickname";
  const input=el("input","");input.id="ngNickname";input.type="text";input.required=true;input.maxLength=20;
  input.autocomplete="off";input.placeholder="Ex.: Rei da Velha";input.setAttribute("aria-describedby","ngNicknameHint");
  input.value=nicknameDraft??data.me.nickname??"";
  input.disabled=waiting;
  input.addEventListener("input",()=>{nicknameDraft=input.value;input.setCustomValidity("");});
  const hint=el("p","ng-muted","2 a 20 caracteres. Aparece nas partidas e no ranking. Não altera seu cadastro nem seus pontos.");hint.id="ngNicknameHint";
  const save=button(first?"Salvar e entrar no jogo":"Salvar apelido","ng-primary",()=>{});save.type="submit";
  form.addEventListener("submit",e=>{
   e.preventDefault();if(waiting)return;
   const value=input.value.normalize("NFC").trim().replace(/ +/g," ");
   if(!/^[\p{L}\p{N} _-]{2,20}$/u.test(value)||!/[\p{L}\p{N}]/u.test(value)){
    input.setCustomValidity("Use de 2 a 20 caracteres: letras, números, espaços, hífen ou sublinhado.");input.reportValidity();return;
   }
   nicknameDraft=value;void request("nickname",{p_nickname:value});
  });
  form.append(label,input,hint,save);body.append(form);
 }
 function renderAvatar(){
  if("nickname" in data.me)renderNickname(false);
  body.append(heading("Seu personagem","Escolha um avatar"));
  const grid=el("div","ng-avatars");
  avatars.forEach((a,i)=>{
   const c=button("","ng-avatar-option"+(data.me.avatar===i+1?" ng-selected":""),()=>request("avatar",{p_avatar:i+1}));
   c.setAttribute("aria-pressed",String(data.me.avatar===i+1));
   c.append(portrait({avatar:i+1}),el("strong","",a.name));grid.append(c);
  });
  body.append(grid);
 }
 const levels=[
  ["beginner","Iniciante",0,0,"•"],["junior","Júnior",30,0,"I"],
  ["competitor","Competidor",60,26,"II"],["professional","Profissional",150,51,"III"],
  ["king","Rei",200,80,"👑"],["supreme","Rei Supremo",350,91,"💎"],["nerocar","Rei Nerocar",500,100,"🏆"]
 ];
 const levelInfo=k=>levels.find(l=>l[0]===k)||levels[0];
 const int=v=>Math.max(0,Math.trunc(Number(v)||0));
 function levelBadge(k){const l=levelInfo(k);return el("span","ng-level-badge ng-level-"+l[0],l[4]+" · "+l[1]);}
 function ovrSmall(m){
  const row=el("div","ng-ovr-small");
  for(const [name,value,k] of [["Mês",m?.monthly_ovr,m?.monthly_level],["Geral",m?.ovr,m?.level]]){
   const l=levelInfo(k),cell=el("span","ng-ovr-chip ng-level-"+l[0],name+" "+int(value));cell.title="OVR "+name+" · "+l[1];row.append(cell);
  }return row;
 }
 function renderProgress(m,title="Minha carreira",own=true){
  const games=int(m.games),l=levelInfo(m.level),index=levels.indexOf(l);
  const profile=el("div","ng-progress-card "+(l[0]==="nerocar"?"ng-royal":""));
  const top=el("div","ng-progress-head");top.append(el("strong","",title),levelBadge(l[0]));profile.append(top);
  const boxes=el("div","ng-ovr-grid");
  for(const [name,value,k,detail] of [["OVR mensal",m.monthly_ovr,m.monthly_level,int(m.month_games)+" partidas no mês"],["OVR geral",m.ovr,m.level,games+" partidas na carreira"]]){
   const level=levelInfo(k),score=el("div","ng-ovr-box ng-level-"+level[0]);
   score.append(el("span","",name),el("strong","",String(int(value)).padStart(2,"0")),el("b","",level[1]),el("small","",detail));boxes.append(score);
  }profile.append(boxes);
  const next=levels[index+1];
  if(next){
   const remaining=Math.max(0,next[2]-games),needed=Math.max(0,next[3]-int(m.ovr));
   const goal=el("div","ng-next-level");goal.append(el("strong","","Próximo nível · "+next[1]),el("span","ng-muted",Math.min(games,next[2])+"/"+next[2]+" partidas"+(next[3]?" · OVR "+int(m.ovr)+"/"+next[3]:"")));
   const bar=el("div","ng-progress-track"),fill=el("div","ng-progress-fill ng-level-"+next[0]);fill.style.width=(Math.min(100,100*games/next[2]))+"%";bar.append(fill);goal.append(bar);
   goal.append(el("small","ng-muted",remaining?remaining+" partida(s) para desbloquear"+(needed?" e atingir OVR "+next[3]:""):needed?(own?"Aumente seu OVR geral para ":"OVR geral necessário: ")+next[3]:"Requisitos cumpridos."));profile.append(goal);
  }else profile.append(el("div","ng-unlocked-note","👑 Nível máximo da Nerocar"));
  if(games<30)profile.append(el("div","ng-qualifier","🔒 Fase classificatória · "+games+"/30. As partidas contam para o OVR e as medalhas, mas não pontuam no ranking."));
  else if(games===30)profile.append(el("div","ng-unlocked-note","✓ Júnior desbloqueado! A próxima partida já vale pontos."));
  else profile.append(el("div","ng-unlocked-note","✓ Ranking liberado · "+(games-30)+" partidas pontuáveis"));
  return profile;
 }
 function medalItems(m={}){
  const n=k=>int(m[k]),g=n("games"),w=n("wins"),s=n("best_streak"),ws=n("best_win_streak"),r=n("rivals"),t=n("monthly_titles");
  const goal=(v,max,unit)=>Math.min(v,max)+"/"+max+" "+unit;
  return [
   ["🥉","Invencível",s>=3,goal(s,3,"partidas invicto")],
   ["🥇","Lenda invicta",s>=10,goal(s,10,"partidas invicto")],
   ["🔥","Imparável",ws>=5,goal(ws,5,"vitórias seguidas")],
   ["⚡","Dominador",ws>=10,goal(ws,10,"vitórias seguidas")],
   ["⚔️","Desafiante",r>=10,goal(r,10,"adversários diferentes")],
   ["🛡️","Guerreiro",w>=25,goal(w,25,"vitórias")],
   ["🎖️","Veterano",g>=50,goal(g,50,"partidas")],
   ["💎","Centenário",g>=100,goal(g,100,"partidas")],
   ["🥉","Terceiro do mês",n("monthly_thirds")>=1,"3º lugar no mês encerrado"],
   ["🥈","Vice-campeão",n("monthly_seconds")>=1,"2º lugar no mês encerrado"],
   ["🏆","Campeão do mês",t>0,t?t+" título(s)"+(m.last_title?" · "+m.last_title:""):"1º lugar no mês encerrado"],
   ["👑","Bicampeão",t>=2,goal(t,2,"títulos mensais")],
   ["🌟","Tricampeão",t>=3,goal(t,3,"títulos mensais")],
   ["🐉","Lenda Nerocar",m.nerocar_achieved===true,"500 partidas e OVR geral 100"]
  ];
 }
 function medalIcons(m={}){
  const wrap=el("div","ng-rank-medals");
  const labels=medalItems(m||{});
  for(const [icon,label,earned] of labels)if(earned){const badge=el("span","",icon);badge.title=label;badge.setAttribute("aria-label",label);badge.setAttribute("role","img");wrap.append(badge);}
  return wrap;
 }
 function renderPublicProfile(p,m){
  m=m||{};const own=p.id===data?.me?.id;profileTitle.textContent=own?"Meu perfil":"Perfil do jogador";profileBody.replaceChildren();
  const hero=el("div","ng-profile-hero"+(m.level==="nerocar"?" ng-royal":""));
  const identity=el("div","ng-profile-identity");identity.append(el("h3","",p.name||"Jogador"),el("small","ng-muted",p.role==="reserve"?"Conecta Drives":p.role==="passenger"?"Passageiro":"Motorista oficial"),levelBadge(m.level));
  hero.append(portrait(p,"ng-profile-portrait",false),identity);profileBody.append(hero);
  const stats=el("div","ng-profile-stats");
  for(const [value,label,cls] of [[m.games,"Partidas",""],[m.wins,"Vitórias","ng-profile-win"],[m.draws,"Empates","ng-profile-draw"],[m.losses,"Derrotas","ng-profile-loss"],[m.best_streak,"Recorde invicto",""],[m.monthly_titles,"Títulos mensais",""]]){
   const card=el("div","ng-profile-stat "+cls);card.append(el("strong","",String(int(value))),el("span","",label));stats.append(card);
  }
  profileBody.append(stats,renderProgress(m,own?"Minha carreira":"Carreira",own));
  profileBody.append(heading("Por modalidade",""));const modes=el("div","ng-game-stats");for(const g of Object.keys(gameNames)){const st=m.by_game?.[g]||{};const card=el("div","ng-game-stat");card.append(el("strong","",gameIcons[g]+" "+gameName(g)),el("small","ng-muted",int(st.games)+" partidas • "+int(st.wins)+" V • "+int(st.draws)+" E • "+int(st.losses)+" D"),el("span","",highestMedal(int(st.wins))?highestMedal(int(st.wins)).icon+" "+highestMedal(int(st.wins)).name:"Primeira vitória a conquistar"));modes.append(card);}profileBody.append(modes,medalCollection(m.by_game||{}));
  const achievements=el("div","ng-achievements");
  for(const [icon,label,done] of [["🏅","1 vitória",int(m.wins)>=1],["🏆","5 vitórias",int(m.wins)>=5],["👑","10 vitórias",int(m.wins)>=10]]){
   const card=el("div","ng-achievement"+(done?" ng-unlocked":""));card.append(el("span","",icon),el("strong","",label),el("small","",done?"Conquistada":"Bloqueada"));achievements.append(card);
  }
  profileBody.append(heading("Conquistas",""),achievements);
  const items=medalItems(m),earned=items.filter(a=>a[2]),locked=items.filter(a=>!a[2]);
  profileBody.append(heading("Medalhas",earned.length+"/"+items.length));
  function medalGrid(list){
   const grid=el("div","ng-medals");
   for(const [icon,label,done,detail] of list){
    const medal=el("div","ng-medal"+(done?" ng-medal-earned":""));medal.append(el("span","ng-medal-icon",icon),el("strong","",label),el("small","",detail),el("span","ng-medal-state",done?"Conquistada":"A conquistar"));grid.append(medal);
   }return grid;
  }
  if(earned.length)profileBody.append(medalGrid(earned));else profileBody.append(el("p","ng-empty","Ainda não conquistou medalhas."));
  if(locked.length){const details=el("details","ng-profile-locked");details.append(el("summary","","Medalhas a conquistar ("+locked.length+")"),medalGrid(locked));profileBody.append(details);}
  profileBody.append(el("p","ng-muted","Sequência invicta atual: "+int(m.current_streak)+" · Recorde de vitórias seguidas: "+int(m.best_win_streak)));
 }
 function renderRank(){
  if(chatAllowed())rankBody.append(button("💬 Abrir Chat Geral","ng-chat-entry",()=>setView("chat")));
  const mode=el("div","ng-rank-mode");
  for(const [key,label] of [["weekly","Semanal"],["monthly","Mensal"],["overall","Geral"]]){
   const b=button(label,rankMode===key?"ng-tab ng-active":"ng-tab",()=>{rankMode=key;draw(true);});mode.append(b);
  }
  rankBody.append(mode,el("p","ng-muted","Vitória 3 pts · Empate 1 pt · Derrota 0 pt"));
  if(!ranking){rankBody.append(el("div","ng-empty",(waiting||inFlight||pending?.action==="ranking")?"Carregando ranking…":"Ranking indisponível."));rankBody.append(button("Atualizar","ng-secondary",()=>request("ranking")));return;}
  const all=ranking.overall.find(p=>p.id===data.me.id);
  const book={...(ranking.my_medals||all?.medals||{}),...(data.my_progress||{})};
  const rows=ranking[rankMode]||[];
  const mine=rows.find(p=>p.id===data.me.id);
  if(mine){const stats=el("div","ng-stats");for(const [n,t] of [[mine.wins,"Vitórias"],[mine.draws,"Empates"],[mine.losses,"Derrotas"]]){const s=el("div","");s.append(el("strong","",String(n)),el("span","",t));stats.append(s);}rankBody.append(stats);}
  rankBody.append(heading(rankMode==="weekly"?"Ranking desta semana":rankMode==="monthly"?"Ranking do mês "+ranking.month_label:"Ranking geral",""));
  if(!rows.length)rankBody.append(el("div","ng-empty","Nenhuma partida pontuada neste período. O ranking começa na 31ª partida de cada jogador."));
  for(const p of rows){
   const r=el("div","ng-rank-row"+(p.id===data.me.id?" ng-me":"")+(p.medals?.level==="nerocar"?" ng-royal":""));const pos=el("span","ng-position",["🥇","🥈","🥉"][p.position-1]||String(p.position)+"º");r.append(pos,portrait(p,"ng-small"));
   const copy=el("div","ng-player-copy");copy.append(profileName(p),el("span","ng-muted",p.wins+"V · "+p.draws+"E · "+p.losses+"D"));if(p.medals?.level){copy.append(levelBadge(p.medals.level),ovrSmall(p.medals));}const medals=medalIcons(p.medals);if(medals.childNodes.length)copy.append(medals);const score=el("b","ng-points",String(p.points)+" pts");r.append(copy,score);rankBody.append(r);
  }
  rankBody.append(heading("Ranking por jogo","Todas as partidas"),el("p","ng-muted","Estas tabelas por modalidade incluem todas as partidas; o ranking geral mantém a fase classificatória de 30 jogos."));for(const g of Object.keys(gameNames)){const det=el("details","ng-game-rank");det.append(el("summary","",gameIcons[g]+" "+gameName(g)));const rs=ranking.arcade_rank?.[g]||[];if(!rs.length)det.append(el("p","ng-muted","Sem partidas concluídas."));for(const p of rs){const row=el("div","ng-rank-row");row.append(el("span","ng-position",String(p.position)+"º"),portrait(p.player,"ng-small"),profileName(p.player),el("strong","ng-points",String(p.points)+" pts"));const badge=highestMedal(Number(p.wins)||0);const stat=el("small","ng-modality-rank-stat",(p.wins||0)+" V"+(badge?" · "+badge.icon+" "+badge.name:""));row.append(stat);det.append(row);}rankBody.append(det);}
  rankBody.append(medalCollection(medalStats),renderProgress(book));
  const current=Number(book.current_streak)||0,best=Number(book.best_streak)||0,titles=Number(book.monthly_titles)||0;
  rankBody.append(heading("Minhas medalhas",""));
  const streak=el("div","ng-streak");
  for(const [value,label] of [[current,"Invicto agora"],[best,"Recorde invicto"],[titles,"Títulos mensais"]]){
   const stat=el("div");stat.append(el("strong","",String(value)),el("span","",label));streak.append(stat);
  }rankBody.append(streak);
  const medals=el("div","ng-medals");
  for(const [icon,label,done,detail] of medalItems(book)){
   const medal=el("div","ng-medal"+(done?" ng-medal-earned":""));
   medal.append(el("span","ng-medal-icon",icon),el("strong","",label),el("small","",detail),el("span","ng-medal-state",done?"Conquistada":"A conquistar"));medals.append(medal);
  }
  rankBody.append(medals,el("p","ng-muted","Vitórias e empates mantêm sua sequência. Uma derrota reinicia a sequência atual, mas você mantém as medalhas conquistadas."),el("p","ng-muted","Campeão mensal: mais pontos, depois mais vitórias e menos derrotas. Empate nesses critérios divide o título. Medalha concedida ao fim do mês (horário de Brasília)."));
  rankBody.append(heading("Conquistas",""));
  const trophies=el("div","ng-achievements");
  for(const [icon,label,done] of [["🏅","1 vitória",int(book.wins)>=1],["🏆","5 vitórias",int(book.wins)>=5],["👑","10 vitórias",int(book.wins)>=10]]){
   const badge=el("div","ng-achievement"+(done?" ng-unlocked":""));badge.append(el("span","",icon),el("strong","",label),el("small","",done?"Conquistada":"Bloqueada"));trophies.append(badge);
  }rankBody.append(trophies);
  rankBody.append(el("p","ng-muted","OVR mensal e geral: pontos de desempenho (3/1/0), divididos pela pontuação máxima das partidas, de 0 a 100. O mínimo de 10 partidas é usado no cálculo. As 30 primeiras não contam para o ranking."));
  rankBody.append(heading("Últimas partidas",""));
  if(!ranking.history.length)rankBody.append(el("p","ng-muted","Sem partidas concluídas."));
  for(const h of ranking.history){
   const r=el("div","ng-history");r.append(portrait(h.other,"ng-small"));const a=el("div","ng-player-copy");a.append(profileName(h.other),el("span","ng-muted",gameName(h.game)+(h.reason==="group"?" · "+h.participant_count+" jogadores":"")+" • "+new Date(h.at).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})));r.append(a,el("b","ng-history-"+h.result,h.result==="win"?"Vitória":h.result==="draw"?"Empate":"Derrota"));rankBody.append(r);
  }
  rankBody.append(button("Atualizar ranking","ng-secondary",()=>request("ranking")));
 }
 function draw(force=false){
  if(!opened)return;
  syncFinale();maybeShowMedal();
  const chatOpen=joined&&view==="chat",dominoFull=joined&&view==="group"&&!!data?.group_match,matchFull=joined&&view==="match"&&!!data?.match&&["invited","playing","finished"].includes(data.match.status),fullKey=dominoFull?"g:"+data.group_match.id:matchFull?"m:"+data.match.id:"";
  const enteredFull=fullKey!==lastFullGame;lastFullGame=fullKey;pane.classList.toggle("ng-match-full",matchFull);overlay.classList.toggle("ng-match-screen",matchFull);
  pane.classList.toggle("ng-domino-full",dominoFull);overlay.classList.toggle("ng-domino-screen",dominoFull);
  pane.classList.toggle("ng-chat-open",chatOpen);audioTools.hidden=chatOpen;
  brandTitle.textContent=chatOpen?"Chat geral":dominoFull?"Dominó · Mesa "+String(data.group_match.table).padStart(2,"0"):view==="group"?"Dominó • Mesa":view==="match"&&data?.match?gameName(data.match.game):"Sala de jogos";
  close.textContent=chatOpen||dominoFull||matchFull?"‹":"×";
  close.title=dominoFull||matchFull?"Voltar às mesas":chatOpen?"Voltar à sala":"Fechar jogos";
  close.setAttribute("aria-label",dominoFull||matchFull?"Voltar às mesas sem sair da partida":chatOpen?"Fechar chat e voltar à sala":"Fechar jogos");
  const needsNickname=!!data?.me&&"nickname" in data.me&&!data.me.nickname;
  const key=JSON.stringify(needsNickname?[joined,waiting,data.me,view]:view==="avatar"&&data?.me&&!rankVisible?[joined,waiting,data.me,view]:[joined,waiting,data,ranking,view,rankMode,resignConfirm,rankVisible,pendingResignId,selectedGame]);
  if(!force&&key===lastDraw)return;lastDraw=key;
  if(view!=="chat"||rankVisible||!data||needsNickname)window.nrGamesChat?.stop();
  const scroll=enteredFull?0:body.scrollTop;body.replaceChildren();
  if(!joined){
   const intro=el("div","ng-gallery-intro");
   const safety=el("div","ng-safety");safety.append(el("strong","",clientMode?"Sua viagem tem prioridade":"Jogue somente estacionado"),el("span","",clientMode?"O jogo é pausado quando o motorista chega.":"Ao tocar em um jogo, você confirma que está estacionado. Corridas e repasses têm prioridade."));
   intro.append(safety,gameGallery(),rulebook());if(chatAllowed())intro.append(button("💬 Estou estacionado • Abrir Chat Geral","ng-chat-entry",()=>start("chat")));body.append(intro);return;
  }
  if(!data){body.append(el("div","ng-empty",waiting?"Carregando sala…":"Tentando reconectar…"));return;}
  if(needsNickname){renderNickname(true);if(waiting)for(const b of body.querySelectorAll("button"))b.disabled=true;return;}
  if(dominoFull||matchFull){if(dominoFull)renderGroupMatch();else renderMatch();if(waiting)for(const b of body.querySelectorAll("button"))b.disabled=true;body.scrollTop=scroll;refreshClockDisplay();return;}
  const self=el("div","ng-self");self.append(portrait(data.me,"ng-small"));
  const info=el("div","ng-player-copy");info.append(profileName(data.me),el("span","ng-online","● Sala conectada"));self.append(info);if(data.my_progress){self.append(levelBadge(data.my_progress.level));if(data.my_progress.level==="nerocar")self.className+=" ng-royal";}body.append(self);
  const tabs=el("div","ng-tabs ng-tabs-chat");
  for(const [key,label] of [["room","♟ Sala"],["match","🎮 Partida"],["avatar","👤 Avatar"],["rank","🏆 Ranking"],...(chatAllowed()?[["chat","💬 Chat"]]:[])]){
   const active=rankVisible?key==="rank":view===key||key==="match"&&view==="group";
   const b=button(label,"ng-tab"+(active?" ng-active":""),()=>setView(key));b.setAttribute("aria-pressed",String(active));
   if(key==="rank"){rankTab=b;b.setAttribute("aria-haspopup","dialog");b.setAttribute("aria-expanded",String(rankVisible));}
   tabs.append(b);
  }
  body.append(tabs);
  if(view==="room")renderLobby();else if(view==="group")renderGroupMatch();else if(view==="match")renderMatch();else if(view==="avatar")renderAvatar();else if(view==="chat"&&!rankVisible){if(window.nrGamesChat)window.nrGamesChat.mount(body);else body.append(el("p","ng-empty","Atualize o aplicativo para abrir o chat."));}
  if(waiting)for(const b of body.querySelectorAll("button:not(.ng-tab)"))if(!b.closest(".ngc-chat"))b.disabled=true;
  body.scrollTop=scroll;refreshClockDisplay();
  if(rankVisible){
   const rankScroll=rankBody.scrollTop;rankBody.replaceChildren();renderRank();
   if(waiting)for(const b of rankBody.querySelectorAll("button:not(.ng-tab)"))b.disabled=true;
   rankBody.scrollTop=rankScroll;
  }
 }
 // Compatível com sessão restaurada antes do carregamento deste arquivo.
 configure(window.nrGamesEligible===true);
})();


