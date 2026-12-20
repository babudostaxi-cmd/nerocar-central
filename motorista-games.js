/* Nerocar Games — isolated from trip, queue and repasse logic. */
(function(){
 "use strict";
 const shortcut=document.getElementById("nrGamesAtalho");
 if(!shortcut)return;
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
 const brand=el("div","ng-brand");brand.append(el("span","ng-brand-small","NEROCAR GAMES"),el("h2","","Jogo da velha"));
 const close=button("×","ng-close",()=>stop());close.setAttribute("aria-label","Fechar jogos");
 header.append(brand,close);
 const notice=el("p","ng-notice");notice.setAttribute("role","status");notice.setAttribute("aria-live","polite");
 const body=el("div","ng-body");pane.append(header,notice,body);overlay.append(pane);document.body.append(overlay);
 let enabled=false,opened=false,joined=false,waiting=false,inFlight=false,pending=null,lastRankAt=0,epoch=0,timer=null,data=null,ranking=null,view="play",lastDraw="",currentMatch="",msg="",rankMode="weekly",resignConfirm=false,nicknameDraft=null;
 const allowed=()=>enabled&&["waiting","outside"].includes(typeof nrEstadoFila!=="undefined"?nrEstadoFila:null)&&!document.body.classList.contains("modo-corrida")&&!document.getElementById("conta")?.classList.contains("hidden")&&(document.getElementById("nrRepReceber")?.classList.contains("hidden")!==false);
 const showMessage=(text="",bad=false)=>{msg=text;notice.textContent=text;notice.classList.toggle("ng-error",bad);notice.hidden=!text;};
 function portrait(p,size=""){const a=avatars[(Number(p?.avatar)||1)-1]||avatars[0];const v=el("span","ng-avatar "+size,a.icon);v.style.setProperty("--ng-accent",a.color);v.setAttribute("aria-label",a.name);return v;}
 function status(){shortcut.disabled=!allowed();if(!allowed()&&opened)stop("Partida pausada para priorizar a corrida.");}
 function configure(v){enabled=!!v;shortcut.hidden=!enabled;status();}
 function stop(reason=""){
  if(!opened&&!joined)return;
  const wasJoined=joined;epoch++;opened=false;joined=false;waiting=false;inFlight=false;pending=null;lastRankAt=0;data=null;ranking=null;currentMatch="";resignConfirm=false;lastDraw="";view="play";nicknameDraft=null;
  clearInterval(timer);timer=null;overlay.hidden=true;body.replaceChildren();showMessage("");
  shortcut.setAttribute("aria-expanded","false");
  if(wasJoined)Promise.resolve(db.rpc("nerocar_games",{p_action:"leave"})).catch(()=>{});
 }
 window.nrGamesConfigure=configure;
 window.nrGamesStatus=status;
 window.nrGamesStop=stop;
 function open(){
  if(!allowed())return;
  opened=true;joined=false;data=null;ranking=null;resignConfirm=false;view="play";lastDraw="";
  overlay.hidden=false;shortcut.setAttribute("aria-expanded","true");showMessage("");draw(true);close.focus();
 }
 shortcut.addEventListener("click",open);
 overlay.addEventListener("click",e=>{if(e.target===overlay)stop();});
 document.addEventListener("keydown",e=>{if(opened&&e.key==="Escape"){e.preventDefault();stop();shortcut.focus();}});
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&opened)stop();});
 function start(){
  if(!allowed())return;
  joined=true;showMessage("Conectando à sala…");draw(true);void request("state");
  timer=setInterval(()=>{if(!allowed()){stop();return;}if(joined&&!inFlight&&!document.hidden)void request(view==="rank"&&Date.now()-lastRankAt>15000?"ranking":"state",{},true);},3000);
 }
 async function request(action,params={},silent=false){
  if(!joined||!allowed())return;
  if(inFlight){if(!silent)pending={action,params};return;}
  inFlight=true;waiting=!silent;const token=epoch;if(waiting)draw();
  try{
   const response=action==="nickname"?await db.rpc("nerocar_games_set_nickname",{p_nickname:params.p_nickname}):await db.rpc("nerocar_games",{p_action:action,...params});
   if(token!==epoch||!joined){if(!joined)void db.rpc("nerocar_games",{p_action:"leave"});return;}
   if(response.error)throw new Error(response.error.message||"Falha de conexão");
   const r=response.data;
   if(!r?.ok){
    if(r?.blocked){stop();return;}
    showMessage(r?.message||"Não foi possível concluir.",true);return;
   }
   const m=r.match;
   if(m&&m.id!==currentMatch&&["invited","playing"].includes(m.status)){view="play";resignConfirm=false;}
   if(m?.status==="finished"&&data?.match?.status==="playing"){view="play";resignConfirm=false;}
   if(m?.id!==currentMatch)resignConfirm=false;
   currentMatch=m?.id||"";
   data=r;
   if(action==="nickname"){nicknameDraft=null;showMessage("Apelido salvo.");}
   if(r.weekly){ranking={weekly:r.weekly,overall:r.overall,history:r.history||[]};lastRankAt=Date.now();}
   if(action!=="nickname"&&(!silent||msg==="Conectando à sala…"||msg==="Conexão instável. Reconectando…"))showMessage("");
  }catch(e){
   if(token===epoch&&joined){showMessage("Conexão instável. Reconectando…",true);}
  }finally{
   if(token===epoch&&joined){inFlight=false;waiting=false;draw();if(pending){const next=pending;pending=null;void request(next.action,next.params);}}
  }
 }
 function setView(v){view=v;resignConfirm=false;showMessage("");draw(true);if(v==="rank")void request("ranking");}
 function playerTile(p,mark,active){
  const n=el("div","ng-player "+(mark==="X"?"ng-side-x":"ng-side-o")+(active?" ng-player-active":""));n.append(portrait(p));
  const b=el("div","ng-player-copy");b.append(el("strong","",p?.name||"Motorista"),el("span","ng-mark "+(mark==="X"?"ng-x":"ng-o"),mark+" · "+(p?.id===data.me.id?"Você":"Adversário")));n.append(b);return n;
 }
 function heading(txt,extra){const h=el("div","ng-heading");h.append(el("h3","",txt));if(extra)h.append(el("span","ng-muted",extra));return h;}
 function renderTables(){
  const desks=data.tables, me=data.me.id;
  const mine=desks.find(d=>d.seats.some(s=>s.player?.id===me));
  body.append(heading("Sala de mesas",desks.length+" mesas"),el("p","ng-muted","Sente em um lugar livre. Quando os dois estiverem na mesma mesa, aparece o botão Desafiar."));
  const grid=el("div","ng-table-grid");
  for(const d of [...desks].sort((a,b)=>Number(b.id===mine?.id)-Number(a.id===mine?.id)||a.id-b.id)){
   const self=d.seats.find(s=>s.player?.id===me), other=d.seats.find(s=>s.player&&s.player.id!==me);
   const playing=d.seats.some(s=>s.status==="playing"), inviting=d.seats.some(s=>s.status==="invited"), occupied=d.seats.filter(s=>s.player).length;
   const locked=playing||inviting;
   const card=el("section","ng-table"+(self?" ng-table-mine":"")+(locked?" ng-table-busy":""));
   const cap=el("div","ng-table-cap");
   cap.append(el("h3","","Mesa "+String(d.id).padStart(2,"0")),el("span","ng-chip"+(locked?" ng-chip-busy":""),playing?"Jogando":inviting?"Convite em andamento":occupied+"/2 lugares"));
   card.append(cap);
   const seats=el("div","ng-table-seats");
   d.seats.forEach((s,i)=>{
    const side=i===0?"ng-side-x":"ng-side-o",spot=el("div","ng-table-seat "+side);
    if(s.player){
     spot.append(portrait(s.player,"ng-small"),el("strong","",s.player.name),el("span","",s.player.id===me?"Você":s.status==="playing"?"Indisponível":s.status==="invited"?"Em convite":"Na mesa"));
    }else if(locked){spot.append(el("span","ng-seat-empty","Lugar reservado"));}
    else{
     const sit=button(mine?"Trocar para cá":"Sentar","ng-seat-button",()=>request("sit",{p_cell:s.id}));
     sit.setAttribute("aria-label",(mine?"Trocar para":"Sentar na")+" mesa "+d.id+", lugar "+(i+1));spot.append(el("span","ng-seat-empty","Lugar livre"),sit);
    }
    seats.append(spot);
   });
   card.append(seats);
   if(playing)card.append(el("p","ng-table-status",occupied===2?"Os dois estão jogando e não podem aceitar outro desafio.":"Partida em andamento. Mesa indisponível."));
   else if(inviting)card.append(el("p","ng-table-status","O desafio está aguardando aceite."));
   else if(self){
    const actions=el("div","ng-actions");
    if(other)actions.append(button("Desafiar","ng-primary",()=>request("invite",{p_target:other.player.id})));
    actions.append(button("Sair da mesa","ng-secondary",()=>request("stand")));card.append(actions);
    if(!other)card.append(el("p","ng-muted","Aguardando outro motorista sentar."));
   }
   else if(occupied===2)card.append(el("p","ng-muted","Mesa cheia. Os dois já podem se desafiar."));
   grid.append(card);
  }
  body.append(grid);
 }
 function renderPlay(){
  const m=data.match, me=data.me;
  if(m&&["invited","playing","finished"].includes(m.status)){
   const match=el("section","ng-match");
   const x=playerTile(m.x,"X",m.status==="playing"&&m.turn==="X"),o=playerTile(m.o,"O",m.status==="playing"&&m.turn==="O");
   const players=el("div","ng-match-players");players.append(x,el("b","ng-vs","VS"),o);match.append(players);
   const myMark=m.x.id===me.id?"X":"O";
   if(m.status==="invited"){
    const incoming=m.o.id===me.id;
    match.append(el("h3","ng-turn",incoming?"Convite para jogar!":"Aguardando aceite…"),el("p","ng-muted",incoming?"Seu adversário está esperando você.":"O convite expira em 90 segundos."));
    const actions=el("div","ng-actions");
    if(incoming){actions.append(button("Aceitar","ng-primary",()=>request("accept",{p_target:m.id})),button("Recusar","ng-secondary",()=>request("decline",{p_target:m.id})));}else actions.append(button("Cancelar convite","ng-secondary",()=>request("cancel",{p_target:m.id})));
    match.append(actions);
   }else{
    const finished=m.status==="finished",myTurn=m.turn===myMark;
    let label;
    if(finished)label=m.winner===me.id?"🏆 Você venceu!":m.winner?"Boa partida! Seu adversário venceu.":"🤝 Empate!";
    else label=m.paused?"⏸ Partida pausada":myTurn?"Sua vez de jogar!":"Vez do adversário";
    match.append(el("h3","ng-turn"+(finished?" ng-result":""),label));
    if(m.paused&&!finished)match.append(el("p","ng-muted","Seu adversário está indisponível. A partida fica salva."));
    const board=el("div","ng-board");board.setAttribute("role","group");board.setAttribute("aria-label","Tabuleiro do jogo da velha");
    for(let i=0;i<9;i++){
     const cell=m.board[i],win=(m.winning_line||[]).includes(i+1);
     const tile=button(cell==="-"?"":cell,"ng-cell "+(cell==="X"?"ng-x":cell==="O"?"ng-o":"")+(win?" ng-win":""),()=>request("move",{p_target:m.id,p_cell:i+1}));
     tile.disabled=finished||waiting||m.paused||!myTurn||cell!=="-";
     tile.setAttribute("aria-label","Casa "+(i+1)+(cell==="-"?", vazia":", "+cell));
     board.append(tile);
    }
    match.append(board);
    if(finished){
     match.append(el("p","ng-score-note",m.winner===me.id?"+3 pontos no ranking":m.winner?"0 ponto":" +1 ponto no ranking"));
     if(m.reason==="resigned")match.append(el("p","ng-muted","Partida encerrada por desistência."));
     if(Array.isArray(data.tables)){
      const rival=m.x.id===me.id?m.o.id:m.x.id;
      const same=data.tables.some(d=>d.seats.every(s=>s.status==="free")&&d.seats.some(s=>s.player?.id===me.id)&&d.seats.some(s=>s.player?.id===rival));
      const actions=el("div","ng-actions");const again=button("↻ Repetir partida","ng-primary",()=>request("rematch",{p_target:m.id}));
      if(!same)again.setAttribute("aria-describedby","ng-rematch-hint");
      actions.append(again);match.append(actions);
      if(!same){const hint=el("p","ng-muted","Para repetir, os dois precisam estar livres e na mesma mesa.");hint.id="ng-rematch-hint";match.append(hint);}
     }
    }
    else {
     const actions=el("div","ng-actions");
     if(resignConfirm){actions.append(button("Confirmar desistência","ng-danger",()=>{resignConfirm=false;void request("resign",{p_target:m.id});}),button("Continuar","ng-secondary",()=>{resignConfirm=false;draw(true);}));}
     else actions.append(button("Desistir da partida","ng-secondary",()=>{resignConfirm=true;draw(true);}));
     match.append(actions);
    }
   }
   body.append(match);
   if(m.status!=="finished")return;
  }
  if(Array.isArray(data.tables)){renderTables();return;}
  body.append(heading("Motoristas disponíveis",String(data.lobby?.length||0)+" online"));
  if(!data.lobby?.length)body.append(el("div","ng-empty","Nenhum adversário na sala agora. Peça a outro motorista para abrir o Nerocar Games."));
  else for(const p of data.lobby){
   const row=el("div","ng-lobby-person");row.append(portrait(p,"ng-small"));
   const names=el("div","ng-player-copy");names.append(el("strong","",p.name),el("span","ng-online","● Disponível"));row.append(names,button("Desafiar","ng-invite",()=>request("invite",{p_target:p.id})));body.append(row);
  }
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
 function renderRank(){
  const mode=el("div","ng-rank-mode");
  for(const [key,label] of [["weekly","Semanal"],["overall","Geral"]]){
   const b=button(label,rankMode===key?"ng-tab ng-active":"ng-tab",()=>{rankMode=key;draw(true);});mode.append(b);
  }
  body.append(mode,el("p","ng-muted","Vitória 3 pts · Empate 1 pt · Derrota 0 pt"));
  if(!ranking){body.append(el("div","ng-empty",waiting?"Carregando ranking…":"Ranking indisponível."));body.append(button("Atualizar","ng-secondary",()=>request("ranking")));return;}
  const rows=ranking[rankMode];
  const mine=rows.find(p=>p.id===data.me.id);
  if(mine){const stats=el("div","ng-stats");for(const [n,t] of [[mine.wins,"Vitórias"],[mine.draws,"Empates"],[mine.losses,"Derrotas"]]){const s=el("div","");s.append(el("strong","",String(n)),el("span","",t));stats.append(s);}body.append(stats);}
  body.append(heading(rankMode==="weekly"?"Ranking desta semana":"Ranking geral",""));
  if(!rows.length)body.append(el("div","ng-empty","O ranking começa na primeira partida concluída."));
  for(const p of rows){
   const r=el("div","ng-rank-row"+(p.id===data.me.id?" ng-me":""));const pos=el("span","ng-position",["🥇","🥈","🥉"][p.position-1]||String(p.position)+"º");r.append(pos,portrait(p,"ng-small"));
   const copy=el("div","ng-player-copy");copy.append(el("strong","",p.name),el("span","ng-muted",p.wins+"V · "+p.draws+"E · "+p.losses+"D"));const score=el("b","ng-points",String(p.points)+" pts");r.append(copy,score);body.append(r);
  }
  const all=ranking.overall.find(p=>p.id===data.me.id);
  body.append(heading("Conquistas",""));
  const trophies=el("div","ng-achievements");
  for(const [icon,label,done] of [["🏅","1 vitória",(all?.wins||0)>=1],["🏆","5 vitórias",(all?.wins||0)>=5],["👑","10 vitórias",(all?.wins||0)>=10]]){
   const badge=el("div","ng-achievement"+(done?" ng-unlocked":""));badge.append(el("span","",icon),el("strong","",label),el("small","",done?"Conquistada":"Bloqueada"));trophies.append(badge);
  }body.append(trophies);
  body.append(heading("Últimas partidas",""));
  if(!ranking.history.length)body.append(el("p","ng-muted","Sem partidas concluídas."));
  for(const h of ranking.history){
   const r=el("div","ng-history");r.append(portrait(h.other,"ng-small"));const a=el("div","ng-player-copy");a.append(el("strong","",h.other?.name||"Motorista"),el("span","ng-muted",new Date(h.at).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})));r.append(a,el("b","ng-history-"+h.result,h.result==="win"?"Vitória":h.result==="draw"?"Empate":"Derrota"));body.append(r);
  }
  body.append(button("Atualizar ranking","ng-secondary",()=>request("ranking")));
 }
 function draw(force=false){
  if(!opened)return;
  const needsNickname=!!data?.me&&"nickname" in data.me&&!data.me.nickname;
  const key=JSON.stringify(needsNickname?[joined,waiting,data.me,view]:view==="avatar"&&data?.me?[joined,waiting,data.me,view]:[joined,waiting,data,ranking,view,rankMode,resignConfirm]);
  if(!force&&key===lastDraw)return;lastDraw=key;
  const scroll=body.scrollTop;body.replaceChildren();
  if(!joined){
   const intro=el("div","ng-intro");
   const art=el("div","ng-title-art");art.append(el("span","ng-x","X"),el("span","ng-o","O"),el("span","ng-x","X"));
   intro.append(art,el("h3","","Desafie os motoristas"),el("p","","Escolha um personagem e dispute partidas de jogo da velha com seus colegas."));
   const safety=el("div","ng-safety");safety.append(el("strong","","Jogue somente estacionado"),el("span","","Ao receber uma corrida ou repasse, o jogo será pausado. A fila continua funcionando normalmente."));
   intro.append(safety,button("Estou estacionado • Entrar no jogo","ng-primary",start));body.append(intro);return;
  }
  if(!data){body.append(el("div","ng-empty",waiting?"Carregando sala…":"Tentando reconectar…"));return;}
  if(needsNickname){renderNickname(true);if(waiting)for(const b of body.querySelectorAll("button"))b.disabled=true;return;}
  const self=el("div","ng-self");self.append(portrait(data.me,"ng-small"));
  const info=el("div","ng-player-copy");info.append(el("strong","",data.me.name),el("span","ng-online","● Sala conectada"));self.append(info);body.append(self);
  const tabs=el("div","ng-tabs");
  for(const [key,label] of [["play","🎮 Jogar"],["avatar","👤 Personagem"],["rank","🏆 Ranking"]]){
   const b=button(label,"ng-tab"+(view===key?" ng-active":""),()=>setView(key));b.setAttribute("aria-pressed",String(view===key));tabs.append(b);
  }
  body.append(tabs);
  if(view==="play")renderPlay();else if(view==="avatar")renderAvatar();else renderRank();
  if(waiting)for(const b of body.querySelectorAll("button:not(.ng-tab)"))b.disabled=true;
  body.scrollTop=scroll;
 }
 // Compatível com sessão restaurada antes do carregamento deste arquivo.
 configure(window.nrGamesEligible===true);
})();
