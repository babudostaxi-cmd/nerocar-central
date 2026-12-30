/* Nerocar — estatísticas verificadas, compartilhadas pelos apps. */
(function(root){
  'use strict';
  const integer=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0?Math.floor(Number(v)):null;
  const number=v=>v.toLocaleString('pt-BR');
  function summary(d){
    const total=integer(d?.total)||0,media=Number(d?.media);
    return total>0&&d?.media!=null&&Number.isFinite(media)?'★ '+media.toFixed(1).replace('.',',')+' • '+number(total)+(total===1?' avaliação':' avaliações'):'Ainda sem avaliações';
  }
  function model(data,loading=false){
    const total=integer(data?.total), count=integer(data?.corridas_concluidas);
    const score=data?.media!=null&&total>0&&Number.isFinite(Number(data.media))?Number(data.media).toFixed(1).replace('.',','):'—';
    return {
      rating:{label:'Avaliações',value:loading?'…':score,detail:loading?'Consultando…':total===null?'Indisponíveis':total===0?'Sem avaliações':number(total)+(total===1?' avaliação':' avaliações'),icon:'★'},
      rides:{label:'Corridas no app',value:loading?'…':count===null?'—':number(count),detail:loading?'Consultando…':count===null?'Indisponível':count===1?'Concluída':'Concluídas',icon:'✓'}
    };
  }
  function render(container,data,loading=false){
    if(!container)return;
    const doc=container.ownerDocument||document;
    const el=(klass,txt)=>{const n=doc.createElement('span');n.className=klass;if(txt!==undefined)n.textContent=txt;return n;};
    const m=model(data,loading);
    const tiles=Object.entries(m).map(([kind,item])=>{
      const tile=el('nr-reputation-tile nr-reputation-'+kind);
      const label=el('nr-reputation-label',item.label);
      const line=el('nr-reputation-value-line');
      const icon=el('nr-reputation-icon',item.icon);icon.setAttribute('aria-hidden','true');
      line.append(icon,el('nr-reputation-value',item.value));
      tile.append(label,line,el('nr-reputation-detail',item.detail));
      return tile;
    });
    container.replaceChildren(...tiles);
  }
  if(typeof module==='object'&&module.exports){module.exports={summary,model};return;}
  root.NerocarReputacao={summary,model,render};
})(typeof window!=='undefined'?window:globalThis);
