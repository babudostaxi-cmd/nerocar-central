/* Baús Nerocar — interface independente do fluxo de corridas. */
(function (root) {
  'use strict';
  const levels = [
    {id:'novato',name:'Nerocar Novato',min:0},
    {id:'junior',name:'Nerocar Júnior',min:10},
    {id:'platina',name:'Nerocar Platina',min:50},
    {id:'bronze',name:'Nerocar Bronze',min:80},
    {id:'prata',name:'Nerocar Prata',min:100},
    {id:'ouro',name:'Nerocar Ouro',min:150},
    {id:'rei',name:'Rei Nerocar',min:250}
  ];
  function tier(n){return levels.reduce((a,l)=>n>=l.min?l:a,levels[0]);}
  function level(id){return levels.find(l=>l.id===id)||levels[0];}
  // Cada categoria é comemorada uma vez por mês, sem repetir após uma redução de repasses.
  function nextCelebration(data,seen){
    const valid=v=>typeof v==='string'&&/^\d{4}-\d{2}-01$/.test(v);
    const current=tier(Math.max(0,Number(data.current_count)||0));
    const previous=level(data.profile_level);
    const options=[{month:data.current_month,tier:current,count:Math.max(0,Number(data.current_count)||0),closed:false},
      {month:data.profile_month,tier:previous,count:null,closed:true}];
    return options.find(a=>valid(a.month)&&a.tier.min>0&&a.tier.min>seen(a.month))||null;
  }
  if(typeof module==='object'&&module.exports){module.exports={levels,tier,level,nextCelebration};return;}
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const month=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v||''))return '';return new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(v+'T12:00:00Z'));};
  function chest(id){
    const n=el('span','nr-bau-chest nr-bau-'+level(id).id);
    n.setAttribute('aria-hidden','true');
    n.append(el('i','nr-bau-lid'),el('i','nr-bau-lock'));
    if(id==='rei')n.append(el('span','nr-bau-fire','🔥'));
    return n;
  }
  function badge(id,king){
    const n=el('span','nr-bau-badge nr-bau-badge-'+level(id).id);n.append(chest(id));
    const copy=el('span','nr-bau-copy');copy.append(el('strong','',level(id).name));
    if(king)copy.append(el('small','nr-bau-crown','👑 Rei Nerocar · título permanente'));
    n.append(copy);return n;
  }
  // Destaca as categorias de colaboração sem confundir com a posição no Top 10.
  function featured(){
    const section=el('section','nr-bau-featured');
    section.append(el('h3','','Categorias em destaque'));
    const grid=el('div','nr-bau-featured-grid');
    ['ouro','prata','bronze'].forEach(id=>{
      const l=level(id),item=el('div','nr-bau-feature-card nr-bau-feature-'+id);
      item.append(chest(id),el('strong','nr-bau-feature-name',l.name.replace('Nerocar ','')),el('span','nr-bau-feature-goal',l.min+'+'),el('small','nr-bau-feature-unit','repasses/mês'));
      grid.append(item);
    });
    section.append(grid);return section;
  }
  function helpContent(){
    const body=el('div','nr-bau-help-body');
    body.append(el('p','','Os baús reconhecem a colaboração dos motoristas. Cada repasse enviado e concluído por outro motorista, com confirmação, vale uma corrida. Cancelamentos não contam. O reconhecimento não altera a fila, tarifas, avaliações nem descontos semanais.'));
    const table=el('ul','nr-bau-levels');
    levels.slice().reverse().forEach((l,i,a)=>{
      const li=el('li','nr-bau-help-'+l.id);li.append(chest(l.id),el('span','',l.name),el('strong','',i===0?'250+':l.min+'–'+(a[i-1].min-1)));table.append(li);
    });
    body.append(table,el('p','','O baú visível no perfil é o do último mês encerrado. A cada novo mês, a contagem começa do zero e o baú pode subir, descer ou permanecer. Ao alcançar 250 repasses em um único mês, a coroa de Rei Nerocar é permanente, mesmo se o baú do próximo mês mudar. O ranking mensal mostra os 10 maiores números de repasses confirmados.'));
    return body;
  }
  function actionButton(text,kind){
    const b=el('button','nr-bau-action nr-bau-action-'+kind);b.type='button';b.append(el('span','',text),el('span','nr-bau-action-arrow','›'));return b;
  }
  function makeInfoPane(id){
    const pane=el('section','nr-bau-info-pane');pane.id=id;pane.hidden=true;
    const header=el('header','nr-bau-dialog-head'),heading=el('div','nr-bau-dialog-title'),h=el('h2','','Como funcionam os baús?');h.id=id+'Title';heading.append(h);
    const close=el('button','nr-bau-close','×');close.type='button';close.setAttribute('aria-label','Fechar explicação');
    header.append(chest('ouro'),heading,close);pane.append(header,helpContent());pane.setAttribute('aria-labelledby',h.id);return {pane,close};
  }
  function initDriver({db,getAccount}){
    const conta=document.getElementById('conta'),menu=document.getElementById('nrDriverDrawer'),profile=menu?.querySelector('.nr-profile-compact');
    if(!conta||!menu||!profile)return;
    const launch=el('button','nr-bau-launch');launch.id='nrBauRankingAbrir';launch.type='button';launch.hidden=true;
    launch.setAttribute('aria-controls','nrBauRanking');launch.setAttribute('aria-expanded','false');
    const label=el('span','nr-bau-summary-label');label.append(el('strong','','Ranking Nerocar'),el('small','','Elite Nerocar • Top 10'));
    const status=el('span','nr-bau-mini-status','');launch.append(chest('ouro'),label,status,el('span','nr-bau-chevron','›'));profile.after(launch);
    const panel=el('section','nr-bau-panel');panel.id='nrBauRanking';panel.hidden=true;panel.setAttribute('aria-labelledby','nrBauRankingTitle');
    const head=el('header','nr-bau-dialog-head');
    const heading=el('div','nr-bau-dialog-title');const title=el('h2','','Ranking Nerocar');title.id='nrBauRankingTitle';
    heading.append(title,el('small','','Elite Nerocar • Top 10 mensal'));
    const close=el('button','nr-bau-close','×');close.type='button';close.setAttribute('aria-label','Fechar ranking');close.setAttribute('autofocus','');
    head.append(chest('ouro'),heading,close);panel.append(head);
    const body=el('div','nr-bau-panel-body');
    const personal=el('div','nr-bau-personal'),rank=el('div','nr-bau-rank'),message=el('p','nr-bau-message','Carregando conquistas…');
    message.setAttribute('role','status');
    const historyButton=actionButton('Histórico de conquistas','history'),helpButton=actionButton('Como funcionam os baús?','help');
    historyButton.setAttribute('aria-controls','nrBauHistoryPane');helpButton.setAttribute('aria-controls','nrBauHelpPane');
    const actions=el('div','nr-bau-actions');actions.append(historyButton,helpButton);
    const history=el('section','nr-bau-subview');history.id='nrBauHistoryPane';history.hidden=true;
    const past=el('div','nr-bau-history-list');history.append(el('p','nr-bau-sub-caption','Baús conquistados nos meses encerrados.'),past);
    const helpPane=el('section','nr-bau-subview');helpPane.id='nrBauHelpPane';helpPane.hidden=true;helpPane.append(helpContent());
    body.append(personal,featured(),el('h3','','Top 10 do mês'),rank,message,actions);panel.append(body,history,helpPane);menu.append(panel);
    // Uma única janela nativa: navegação pelo menu, ranking, histórico e explicação.
    let previousScroll=0,previousLabel=menu.getAttribute('aria-label')||'Menu do motorista',rankingScroll=0,view='ranking';
    const subtitle=heading.children[1];
    function setView(next,restore=true){
      if(view==='ranking'&&next!=='ranking')rankingScroll=menu.scrollTop;
      const prior=view;view=next;
      body.hidden=next!=='ranking';history.hidden=next!=='history';helpPane.hidden=next!=='help';
      const name=next==='history'?'Histórico de conquistas':next==='help'?'Como funcionam os baús?':'Ranking Nerocar';
      title.textContent=name;subtitle.textContent=next==='ranking'?'Elite Nerocar • Top 10 mensal':'Elite Nerocar';
      menu.setAttribute('aria-label',name);
      close.setAttribute('aria-label',next==='ranking'?'Fechar ranking':'Voltar ao ranking');
      if(restore){menu.scrollTop=next==='ranking'?rankingScroll:0;(next==='ranking'?(prior==='history'?historyButton:helpButton):close).focus?.({preventScroll:true});}
    }
    function closeRanking(restore=true){
      if(panel.hidden)return;
      setView('ranking',false);panel.hidden=true;menu.classList.remove('nr-bau-show-ranking');
      menu.setAttribute('aria-label',previousLabel);
      launch.setAttribute('aria-expanded','false');
      if(restore&&menu.open&&!launch.hidden){menu.scrollTop=previousScroll;launch.focus?.({preventScroll:true});}
    }
    function back(){if(view==='ranking')closeRanking();else setView('ranking');}
    function openRanking(){
      if(launch.hidden||!panel.hidden||!menu.open)return;
      previousScroll=menu.scrollTop;previousLabel=menu.getAttribute('aria-label')||'Menu do motorista';rankingScroll=0;
      menu.classList.add('nr-bau-show-ranking');panel.hidden=false;setView('ranking',false);
      launch.setAttribute('aria-expanded','true');
      menu.scrollTop=0;close.focus?.({preventScroll:true});refresh(true);
    }
    launch.addEventListener('click',openRanking);
    close.addEventListener('click',back);
    historyButton.addEventListener('click',()=>setView('history'));
    helpButton.addEventListener('click',()=>setView('help'));
    // Voltar/ESC e toque no fundo voltam uma tela, nunca fechando o menu indevidamente.
    menu.addEventListener('cancel',e=>{if(!panel.hidden){e.preventDefault();e.stopImmediatePropagation?.();back();}},true);
    menu.addEventListener('click',e=>{if(!panel.hidden&&e.target===menu){const r=menu.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){e.preventDefault();e.stopImmediatePropagation?.();back();}}},true);
    new MutationObserver(()=>{if(!menu.open)closeRanking(false);}).observe(menu,{attributes:true,attributeFilter:['open']});
    const profileBadge=el('div','nr-bau-profile');profileBadge.hidden=true;profile.querySelector('#veiculoMotorista')?.after(profileBadge);
    let uid=null,epoch=0,pending=false,last=0;
    let celebrationData=null,celebrationNode=null,celebrationUntil=0,nextCelebrationAt=0;
    const seenAwards=new Map();
    function awardKey(m){return 'nr_bau_celebrado_v1:'+uid+':'+m;}
    function seenAward(m){
      const key=awardKey(m);
      let saved=0;try{saved=Number(root.localStorage?.getItem(key))||0;}catch(_){}
      return Math.max(seenAwards.get(key)||0,saved);
    }
    function markAward(m,n){
      const key=awardKey(m);seenAwards.set(key,Math.max(seenAward(m),n));
      try{root.localStorage?.setItem(key,String(seenAwards.get(key)));}catch(_){}
    }
    function dismissCelebration(){
      if(celebrationNode){celebrationNode.remove();celebrationNode=null;}
      celebrationUntil=0;
    }
    function safeToCelebrate(){
      if(!uid||document.hidden||conta.classList.contains('hidden'))return false;
      if(['modo-corrida','nr-rep-aberto','nr-rep-map-picking','nr-startup-loading'].some(c=>document.body.classList.contains(c)))return false;
      const incoming=document.getElementById('nrRepReceber');
      return (!incoming||incoming.classList.contains('hidden'))&&!document.getElementById('nrRepasseArea')?.open&&!document.querySelector('dialog[open]');
    }
    function maybeCelebrate(){
      const now=Date.now();
      if(celebrationNode){
        if(now>=celebrationUntil||!safeToCelebrate())dismissCelebration();
        return;
      }
      if(!celebrationData||now<nextCelebrationAt||!safeToCelebrate())return;
      const achievement=nextCelebration(celebrationData,seenAward);
      if(!achievement)return;
      const l=achievement.tier;
      const banner=el('section','nr-bau-award-toast nr-bau-award-'+l.id);
      banner.id='nrBauCelebration';banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');banner.setAttribute('aria-atomic','true');
      const visual=el('div','nr-bau-award-visual');visual.setAttribute('aria-hidden','true');
      visual.append(el('span','nr-bau-award-halo'),chest(l.id));
      const confetti=el('div','nr-bau-confetti');confetti.setAttribute('aria-hidden','true');
      for(let i=0;i<18;i++){
        const bit=el('i','nr-bau-confetti-bit');
        const angle=(i/18)*Math.PI*2;
        bit.style.setProperty('--dx',Math.round(Math.cos(angle)*(105+(i%3)*21))+'px');
        bit.style.setProperty('--dy',Math.round(Math.sin(angle)*(60+(i%4)*12))+'px');
        bit.style.setProperty('--rot',(i*53-270)+'deg');
        bit.style.setProperty('--wait',(i%4)*35+'ms');
        confetti.append(bit);
      }
      visual.append(confetti);
      const label=achievement.closed?'Baú conquistado • '+month(achievement.month):'Meta mensal alcançada';
      const copy=achievement.closed?'Seu baú do mês encerrado está no perfil.':
        l.id==='rei'&&celebrationData.king?'Você conquistou o título permanente de Rei Nerocar! Seu baú mensal será atualizado no fechamento.':
        'Você alcançou '+achievement.count.toLocaleString('pt-BR')+' repasses confirmados! O baú do perfil será atualizado no fechamento do mês.';
      banner.append(visual,el('span','nr-bau-award-kicker',label),el('h2','','Parabéns, motorista!'),el('strong','nr-bau-award-name',l.name),el('p','',copy));
      document.body.append(banner);celebrationNode=banner;celebrationUntil=now+6500;nextCelebrationAt=now+12000;
      markAward(achievement.month,l.min);
    }
    function clear(){
      dismissCelebration();celebrationData=null;nextCelebrationAt=0;
      uid=null;epoch++;last=0;pending=false;launch.hidden=true;closeRanking(false);profileBadge.hidden=true;
      profileBadge.replaceChildren();personal.replaceChildren();rank.replaceChildren();past.replaceChildren();status.textContent='';message.textContent='Carregando conquistas…';
    }
    function render(data){
      if(!data||!('current_count' in data)){celebrationData=null;message.textContent='Conquistas disponíveis para motoristas aprovados.';return;}
      const count=Math.max(0,Number(data.current_count)||0),cur=tier(count),next=levels[levels.indexOf(cur)+1];
      profileBadge.replaceChildren(badge(data.profile_level,data.king),el('small','nr-bau-date','Baú de '+month(data.profile_month)));profileBadge.hidden=false;
      status.textContent=count.toLocaleString('pt-BR')+' rep.';
      const headline=el('div','nr-bau-current');headline.append(badge(data.profile_level,data.king),el('small','nr-bau-date','Baú de '+month(data.profile_month)));
      const title=el('span','nr-bau-goal-label','Evolução em '+month(data.current_month));
      const amount=el('strong','nr-bau-count',count.toLocaleString('pt-BR')+' repasses');
      const bar=el('progress','nr-bau-progress');bar.max=next?next.min-cur.min:1;bar.value=next?Math.min(bar.max,count-cur.min):1;bar.setAttribute('aria-label','Progresso para o próximo baú');
      const goal=el('p','nr-bau-goal',next?'Faltam '+(next.min-count)+' para '+next.name+'.':'Você alcançou a categoria máxima deste mês!');
      personal.replaceChildren(headline,title,amount,el('small','nr-bau-date','Categoria em disputa: '+cur.name),bar,goal);
      rank.replaceChildren();
      const ranking=Array.isArray(data.ranking)?data.ranking:[];
      if(!ranking.length)rank.append(el('p','nr-bau-message','Ainda não há repasses confirmados neste mês.'));
      ranking.slice(0,10).forEach((r,i)=>{
        const line=el('div','nr-bau-rank-row nr-bau-rank-'+level(r.level).id+(r.me?' nr-bau-me':''));
        const identity=el('span','nr-bau-rank-person');identity.append(el('span','nr-bau-rank-name',(r.name||'Motorista')+(r.me?' (você)':'')),el('small','nr-bau-rank-tier',level(r.level).name));
        line.append(el('strong','nr-bau-position',(i+1)+'º'),chest(r.level),identity,el('strong','nr-bau-rank-count',String(r.count)));rank.append(line);
      });
      past.replaceChildren();const rows=Array.isArray(data.history)?data.history:[];
      if(!rows.length)past.append(el('p','nr-bau-message','Nenhum mês com repasses confirmados encerrado ainda.'));
      rows.forEach(r=>{const line=el('div','nr-bau-past-row');line.append(chest(r.level),el('span','',month(r.month)+' · '+level(r.level).name),el('strong','',String(r.count)));past.append(line);});
      message.textContent='';
      celebrationData=data;maybeCelebrate();
    }
    async function refresh(force=false){
      const account=getAccount();
      if(conta.classList.contains('hidden')||!account?.user_id||!account.approved){if(uid!==null)clear();return;}
      if(uid!==account.user_id){clear();uid=account.user_id;}
      launch.hidden=false;
      if(pending||(!force&&Date.now()-last<30000)||document.hidden)return;
      const token=epoch;pending=true;last=Date.now();
      try{
        const {data,error}=await db.rpc('nerocar_baus_motorista');
        if(token!==epoch)return;
        if(error)throw error;
        render(data);
      }catch(e){if(token===epoch){message.textContent='Não foi possível atualizar. Reabra o ranking para tentar novamente.';last=0;}}
      finally{if(token===epoch)pending=false;}
    }
    new MutationObserver(()=>refresh()).observe(conta,{attributes:true,attributeFilter:['class']});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(true);});
    setInterval(()=>refresh(),30000);setInterval(maybeCelebrate,1000);refresh();
  }
  function initPassenger({db,menuId,getRide}){
    const menu=document.getElementById(menuId);
    if(menu){
      const open=actionButton('Como funcionam os baús?','help');open.classList.add('nr-bau-menu-help');open.setAttribute('aria-controls','nrBauHelpMenuPane');
      const {pane,close}=makeInfoPane('nrBauHelpMenuPane');menu.append(open,pane);
      let previousScroll=0,previousLabel='';
      function resetHelp(restore=true){
        if(pane.hidden)return;pane.hidden=true;menu.classList.remove('nr-bau-show-help');menu.setAttribute('aria-label',previousLabel);
        if(restore&&menu.open){menu.scrollTop=previousScroll;open.focus?.({preventScroll:true});}
      }
      open.addEventListener('click',()=>{if(!menu.open||!pane.hidden)return;previousScroll=menu.scrollTop;previousLabel=menu.getAttribute('aria-label')||'Menu Nerocar';pane.hidden=false;menu.classList.add('nr-bau-show-help');menu.setAttribute('aria-label','Como funcionam os baús?');menu.scrollTop=0;close.focus?.({preventScroll:true});});
      close.addEventListener('click',()=>resetHelp());
      menu.addEventListener('cancel',ev=>{if(!pane.hidden){ev.preventDefault();ev.stopImmediatePropagation?.();resetHelp();}},true);
      menu.addEventListener('click',ev=>{if(!pane.hidden&&ev.target===menu){const r=menu.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom){ev.preventDefault();ev.stopImmediatePropagation?.();resetHelp();}}},true);
      new MutationObserver(()=>{if(!menu.open)resetHelp(false);}).observe(menu,{attributes:true,attributeFilter:['open']});
    }
    const container=document.getElementById('dadosMotorista');if(!container)return;
    // Na ficha da corrida, a explicação abre um diálogo próprio, pois não há menu aberto.
    const rideDialog=el('dialog','nr-bau-passenger-dialog');rideDialog.id='nrBauRideHelpDialog';
    const info=makeInfoPane('nrBauRideHelpPane');info.pane.hidden=false;rideDialog.append(info.pane);rideDialog.setAttribute('aria-labelledby','nrBauRideHelpPaneTitle');
    document.body.append(rideDialog);
    function closeRideHelp(){if(rideDialog.open){if(typeof rideDialog.close==='function')rideDialog.close();else rideDialog.removeAttribute('open');}}
    info.close.addEventListener('click',closeRideHelp);
    rideDialog.addEventListener('cancel',ev=>{ev.preventDefault();closeRideHelp();});
    rideDialog.addEventListener('click',ev=>{if(ev.target===rideDialog){const r=rideDialog.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)closeRideHelp();}});
    function rideHelpButton(){
      const btn=actionButton('Como funcionam os baús?','help');btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-controls',rideDialog.id);
      btn.addEventListener('click',()=>{if(rideDialog.open)return;try{if(typeof rideDialog.showModal==='function')rideDialog.showModal();else rideDialog.setAttribute('open','');info.close.focus?.({preventScroll:true});}catch(_){}});return btn;
    }
    let key='',pending=false,last=0,result=null,part=null;
    function reset(k){key=k;pending=false;last=0;result=null;part=null;}
    function draw(){
      const identity=container.querySelector('.nr-driver-identity');
      if(!identity||!result?.profile_level)return;
      if(!part){part=el('div','nr-bau-passenger');part.append(badge(result.profile_level,result.king),el('small','nr-bau-date','Baú de '+month(result.profile_month)),rideHelpButton());}
      if(!identity.contains(part))identity.append(part);
    }
    async function render(){
      const ctx=getRide();const k=ctx?.uid&&ctx.ride&&ctx.token&&ctx.driver?JSON.stringify([ctx.uid,ctx.ride,ctx.driver]):'';
      if(!k){reset('');return;}
      if(k!==key)reset(k);
      draw();
      if(pending||Date.now()-last<30000)return;
      pending=true;last=Date.now();const ticket=key;
      try{
        const {data,error}=await db.rpc('nerocar_baus_passageiro',{p_ride:ctx.ride,p_token:ctx.token});
        const now=getRide();
        if(ticket!==key||now?.uid!==ctx.uid||now?.ride!==ctx.ride||now?.token!==ctx.token||now?.driver!==ctx.driver)return;
        if(error)throw error;
        if(JSON.stringify(data)!==JSON.stringify(result)){result=data;part?.remove();part=null;}
        draw();
      }catch(e){/* O acompanhamento da viagem não depende do distintivo. */}
      finally{if(ticket===key)pending=false;}
    }
    root.nrBausPassageiroAtualizar=render;
  }
  root.NerocarBaus={initDriver,initPassenger};
})(typeof window!=='undefined'?window:globalThis);
