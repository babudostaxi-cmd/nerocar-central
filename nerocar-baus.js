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
  if(typeof module==='object'&&module.exports){module.exports={levels,tier,level};return;}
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
  function help(){
    const d=el('details','nr-bau-help');d.append(el('summary','','Como funcionam os baús?'));
    const body=el('div','nr-bau-help-body');
    body.append(el('p','','Os baús reconhecem a colaboração dos motoristas. Cada repasse enviado e concluído por outro motorista, com confirmação, vale uma corrida. Cancelamentos não contam. O reconhecimento não altera a fila, tarifas, avaliações nem descontos semanais.'));
    const table=el('ul','nr-bau-levels');
    levels.slice().reverse().forEach((l,i,a)=>{
      const li=el('li','nr-bau-help-'+l.id);li.append(chest(l.id),el('span','',l.name),el('strong','',i===0?'250+':l.min+'–'+(a[i-1].min-1)));table.append(li);
    });
    body.append(table,el('p','','O baú visível no perfil é o do último mês encerrado. A cada novo mês, a contagem começa do zero e o baú pode subir, descer ou permanecer. Ao alcançar 250 repasses em um único mês, a coroa de Rei Nerocar é permanente, mesmo se o baú do próximo mês mudar. O ranking mensal mostra os 10 maiores números de repasses confirmados.'));
    d.append(body);return d;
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
    const history=el('details','nr-bau-history');history.append(el('summary','','Histórico de conquistas'));const past=el('div');history.append(past);
    body.append(personal,featured(),el('h3','','Top 10 do mês'),rank,message,history,help());panel.append(body);menu.append(panel);
    // Uma única janela nativa: troque a visão do menu, sem empilhar diálogos no WebView.
    let previousScroll=0,previousLabel=menu.getAttribute('aria-label')||'Menu do motorista';
    function closeRanking(restore=true){
      if(panel.hidden)return;
      panel.hidden=true;menu.classList.remove('nr-bau-show-ranking');
      menu.setAttribute('aria-label',previousLabel);
      launch.setAttribute('aria-expanded','false');
      if(restore&&menu.open&&!launch.hidden){menu.scrollTop=previousScroll;launch.focus?.({preventScroll:true});}
    }
    function openRanking(){
      if(launch.hidden||!panel.hidden||!menu.open)return;
      previousScroll=menu.scrollTop;previousLabel=menu.getAttribute('aria-label')||'Menu do motorista';
      menu.classList.add('nr-bau-show-ranking');panel.hidden=false;
      menu.setAttribute('aria-label','Ranking Nerocar');launch.setAttribute('aria-expanded','true');
      menu.scrollTop=0;close.focus?.({preventScroll:true});refresh(true);
    }
    launch.addEventListener('click',openRanking);
    close.addEventListener('click',()=>closeRanking());
    // Voltar/ESC e toque no fundo saem apenas do ranking, preservando o menu aberto.
    menu.addEventListener('cancel',e=>{if(!panel.hidden){e.preventDefault();e.stopImmediatePropagation?.();closeRanking();}},true);
    menu.addEventListener('click',e=>{if(!panel.hidden&&e.target===menu){const r=menu.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){e.preventDefault();e.stopImmediatePropagation?.();closeRanking();}}},true);
    new MutationObserver(()=>{if(!menu.open)closeRanking(false);}).observe(menu,{attributes:true,attributeFilter:['open']});
    const profileBadge=el('div','nr-bau-profile');profileBadge.hidden=true;profile.querySelector('#veiculoMotorista')?.after(profileBadge);
    let uid=null,epoch=0,pending=false,last=0;
    function clear(){
      uid=null;epoch++;last=0;pending=false;launch.hidden=true;closeRanking(false);profileBadge.hidden=true;
      profileBadge.replaceChildren();personal.replaceChildren();rank.replaceChildren();past.replaceChildren();status.textContent='';history.open=false;message.textContent='Carregando conquistas…';
    }
    function render(data){
      if(!data||!('current_count' in data)){message.textContent='Conquistas disponíveis para motoristas aprovados.';return;}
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
    setInterval(()=>refresh(),30000);refresh();
  }
  function initPassenger({db,menuId,getRide}){
    const menu=document.getElementById(menuId);
    if(menu){const helpItem=help();helpItem.classList.add('nr-bau-menu-help');menu.append(helpItem);}
    const container=document.getElementById('dadosMotorista');if(!container)return;
    let key='',pending=false,last=0,result=null,part=null;
    function reset(k){key=k;pending=false;last=0;result=null;part=null;}
    function draw(){
      const identity=container.querySelector('.nr-driver-identity');
      if(!identity||!result?.profile_level)return;
      if(!part){part=el('div','nr-bau-passenger');part.append(badge(result.profile_level,result.king),el('small','nr-bau-date','Baú de '+month(result.profile_month)),help());}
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
