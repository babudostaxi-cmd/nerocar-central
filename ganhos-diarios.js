/* Nerocar — ganhos, despesas e metas diários e consulta mensal do próprio motorista (oficial ou reserva).
   O servidor determina a titularidade, a data local e os valores das corridas automáticas. */
(()=>{
 'use strict';
 const by=id=>document.getElementById(id), launch=by('nrAtalhoGanhos');
 if(!launch||typeof db==='undefined'||by('nrGanhosPainel'))return;
 const official=!!by('conta'), TZ='America/Sao_Paulo';
 const style=document.createElement('style');
 style.textContent=`
 #nrGanhosPainel[hidden],#nrGanhosPainel [hidden],#nrAtalhoGanhos[hidden]{display:none!important}
 body.nr-ganhos-aberto{overflow:hidden}
 #nrGanhosPainel{box-sizing:border-box;position:fixed;inset:0;z-index:9993;background:#101114;color:#f7f7fa;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;font:14px/1.4 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:left;padding:12px 14px calc(24px + env(safe-area-inset-bottom,0px))}
 #nrGanhosPainel *,#nrGanhosPainel *::before,#nrGanhosPainel *::after{box-sizing:border-box}
 #nrGanhosPainel .nr-g-inner{max-width:520px;margin:0 auto}
 #nrGanhosPainel .nr-g-head{display:flex;align-items:center;gap:10px;justify-content:space-between;margin:3px 0 16px;padding:0;border:0;text-align:left}
 #nrGanhosPainel h1{font-size:23px;line-height:1.15;letter-spacing:-.7px;margin:0;flex:1}
 #nrGanhosPainel h2{margin:0;font-size:16px;color:#f7f7fa}
 #nrGanhosPainel p{margin:0}
 #nrGanhosPainel button{font:750 13px system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;min-height:44px;width:auto;padding:9px 12px;margin:0;border:1px solid #3b414c;border-radius:12px;color:#f7f7fa;background:#23262c;box-shadow:none;text-align:center;cursor:pointer}
 #nrGanhosPainel button:disabled{opacity:.48;cursor:default}
 #nrGanhosPainel button:focus-visible,#nrGanhosPainel input:focus-visible,#nrGanhosPainel select:focus-visible{outline:2px solid #ffd000;outline-offset:2px}
 #nrGanhosPainel .nr-g-back{width:44px;flex:0 0 44px;font-size:24px;line-height:1;padding:0}
 #nrGanhosPainel .nr-g-datebar{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:7px;margin-bottom:8px}
 #nrGanhosPainel .nr-g-datebar button{font-size:21px;padding:0}
 #nrGanhosPainel input,#nrGanhosPainel select{display:block;min-width:0;width:100%;background:#20232a;color:#f7f7fa;color-scheme:dark;border:1px solid #3a3f48;border-radius:11px;min-height:46px;padding:10px 12px;margin:0;font:600 16px system-ui,sans-serif}
 #nrGanhosPainel .nr-g-quick{display:flex;gap:8px;margin-bottom:13px}
 #nrGanhosPainel .nr-g-quick button{flex:1;min-height:38px}
 #nrGanhosPainel .nr-g-quick button[aria-pressed="true"]{background:#3a3214;border-color:#ffd000;color:#ffd000}
 #nrGanhosPainel .nr-g-hero{padding:19px 17px;border:1px solid #63551d;border-radius:19px;background:linear-gradient(125deg,#2b2511,#191b20);margin-bottom:10px}
 #nrGanhosPainel .nr-g-hero small{color:#d6d0b6;font-size:12px;font-weight:700}
 #nrGanhosPainel .nr-g-total{display:block;font-weight:850;font-size:36px;line-height:1.22;letter-spacing:-1px;color:#ffd000;overflow-wrap:anywhere;font-variant-numeric:tabular-nums;margin:5px 0}
 #nrGanhosPainel #nrGQuantidade{color:#c6c7cc;font-size:12px;margin-top:7px}
 #nrGanhosPainel #nrGPeriodo{font-size:12px;color:#d6d0b6;margin-top:5px}
 #nrGanhosPainel #nrGModoMensal{margin:7px 0 12px;padding:10px 12px;border:1px solid #454238;border-radius:12px;background:#1c1e23;color:#bfc3cc;font-size:12px;line-height:1.4}
 #nrGanhosPainel .nr-g-total[data-negative="true"]{color:#ff9c9f}
 #nrGanhosPainel .nr-g-balance-detail{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px;padding-top:12px;border-top:1px solid #514927}
 #nrGanhosPainel .nr-g-balance-detail span{display:block;color:#d6d0b6;font-size:11px;margin-bottom:3px}
 #nrGanhosPainel .nr-g-balance-detail strong{display:block;font-variant-numeric:tabular-nums;font-size:17px;overflow-wrap:anywhere}
 #nrGanhosPainel #nrGDespesas,#nrGanhosPainel .nr-g-item[data-status="despesa"] .nr-g-item-value{color:#ff9c9f}
 #nrGanhosPainel .nr-g-expense-action{display:block;width:100%;min-height:48px;color:#ffd000;background:#24221b;border:1px solid #76622a;margin:8px 0 14px;font-size:14px}
 #nrGanhosPainel .nr-g-section-title{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:15px}
 #nrGanhosPainel .nr-g-section-title small{color:#aeb3be;font-size:12px}
 #nrGanhosPainel .nr-g-item-description{white-space:normal;overflow-wrap:anywhere}
 #nrGanhosPainel .nr-g-goal{border:1px solid #454238;background:#1c1e23;border-radius:16px;padding:15px;margin:0 0 12px}
 #nrGanhosPainel .nr-g-goal[data-reached="true"]{border-color:#437c57;background:linear-gradient(135deg,#193127,#1b2323)}
 #nrGanhosPainel .nr-g-goal-head{display:flex;align-items:center;gap:9px;justify-content:space-between;margin-bottom:10px}
 #nrGanhosPainel .nr-g-goal-head h2{font-size:15px}
 #nrGanhosPainel #nrGEditarMeta{color:#ffd000;min-height:38px;font-size:12px;border-color:#64582c}
 #nrGanhosPainel .nr-g-goal-summary{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:8px}
 #nrGanhosPainel .nr-g-goal-summary strong{color:#ffd000;font-size:20px;overflow-wrap:anywhere}
 #nrGanhosPainel .nr-g-goal-summary span{font-size:13px;color:#d6d8df;font-weight:750}
 #nrGanhosPainel #nrGMetaBarra{display:block;width:100%;height:10px;border:0;border-radius:99px;overflow:hidden;appearance:none;-webkit-appearance:none;background:#3b3d43;accent-color:#ffd000;margin:6px 0 9px}
 #nrGanhosPainel #nrGMetaBarra::-webkit-progress-bar{background:#3b3d43;border-radius:99px}
 #nrGanhosPainel #nrGMetaBarra::-webkit-progress-value{background:#ffd000;border-radius:99px}
 #nrGanhosPainel #nrGMetaBarra::-moz-progress-bar{background:#ffd000;border-radius:99px}
 #nrGanhosPainel .nr-g-goal[data-reached="true"] #nrGMetaBarra::-webkit-progress-value{background:#8ce9a6}
 #nrGanhosPainel .nr-g-goal[data-reached="true"] #nrGMetaBarra::-moz-progress-bar{background:#8ce9a6}
 #nrGanhosPainel .nr-g-goal[data-reached="true"] .nr-g-goal-summary strong{color:#8ce9a6}
 #nrGanhosPainel .nr-g-goal-caption{font-size:12px;color:#bfc3cc;line-height:1.4}
 #nrGanhosPainel .nr-g-goal-success{color:#b1f4c3!important;font-size:13px;line-height:1.5;font-weight:700;margin-top:10px!important;padding:10px;background:#20422f;border-radius:10px}
 #nrGanhosPainel .nr-g-goal .nr-g-form{margin:10px 0 0}
 #nrGanhosPainel #nrGDesativarMeta{color:#ffb5b7;border-color:#694043;width:100%;margin-top:8px}
 #nrGanhosPainel .nr-g-sources{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-bottom:10px}
 #nrGanhosPainel .nr-g-source{border:1px solid #363b44;background:#20232a;border-radius:13px;padding:11px 8px;min-width:0}
 #nrGanhosPainel .nr-g-source small{font-size:11px;font-weight:750;color:#c4c7cf;display:block;line-height:1.35;overflow-wrap:anywhere}
 #nrGanhosPainel .nr-g-source strong{display:block;font-size:16px;line-height:1.25;font-weight:850;overflow-wrap:anywhere;margin:7px 0 3px;color:#f7f7fa;font-variant-numeric:tabular-nums}
 #nrGanhosPainel .nr-g-source span{font-size:11px;color:#aeb3be}
 #nrGanhosPainel .nr-g-pendente{background:#272418;border:1px solid #655621;border-radius:12px;display:flex;gap:8px;align-items:center;justify-content:space-between;padding:11px;margin-bottom:8px;color:#ead99b;font-size:12px}
 #nrGanhosPainel .nr-g-pendente strong{font-size:15px;white-space:nowrap}
 #nrGanhosPainel .nr-g-main-action{display:block;width:100%;background:#ffd000;color:#171400;border:1px solid #ffd000;padding:13px;min-height:50px;border-radius:13px;font-size:14px;margin:10px 0}
 #nrGanhosPainel .nr-g-form{background:#20232a;border:1px solid #49412a;border-radius:14px;padding:14px;margin:10px 0 14px}
 #nrGanhosPainel .nr-g-form label{display:block;color:#e7e7ec;font-size:13px;font-weight:700;margin:12px 0 5px}
 #nrGanhosPainel .nr-g-form p{font-size:12px;color:#c1c5ce;margin-top:5px}
 #nrGanhosPainel .nr-g-form .nr-g-actions{display:flex;gap:7px;margin-top:10px}
 #nrGanhosPainel .nr-g-form .nr-g-actions button{flex:1}
 #nrGanhosPainel .nr-g-form .nr-g-save{color:#171400;background:#ffd000;border-color:#ffd000}
 #nrGanhosPainel .nr-g-status{font-size:12px;margin:9px 0;color:#c1c5ce;min-height:16px;white-space:normal}
 #nrGanhosPainel .nr-g-status[data-error="true"]{color:#ff9c9f}
 #nrGanhosPainel .nr-g-list{border:1px solid #363b44;border-radius:15px;background:#191b20;margin-top:8px;padding:0 12px}
 #nrGanhosPainel .nr-g-item{padding:12px 0;border-bottom:1px solid #333740;display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap}
 #nrGanhosPainel .nr-g-item:last-child{border-bottom:0}
 #nrGanhosPainel .nr-g-item-info{flex:1;min-width:120px}
 #nrGanhosPainel .nr-g-item-info strong{display:block;font-size:14px;line-height:1.3;overflow-wrap:anywhere}
 #nrGanhosPainel .nr-g-item-info small{display:block;color:#afb4bf;margin-top:3px;font-size:12px}
 #nrGanhosPainel .nr-g-item-value{text-align:right;font-size:15px;line-height:1.3;font-weight:800;white-space:normal;color:#f6f7f9;font-variant-numeric:tabular-nums}
 #nrGanhosPainel .nr-g-item[data-status="pendente"] .nr-g-item-value,#nrGanhosPainel .nr-g-item[data-status="divergencia"] .nr-g-item-value{color:#e7c76b}
 #nrGanhosPainel .nr-g-item-actions{flex:0 0 100%;display:flex;gap:7px;justify-content:flex-end}
 #nrGanhosPainel .nr-g-item-actions button{font-size:12px;min-height:38px;padding:6px 11px}
 #nrGanhosPainel .nr-g-item-actions .nr-g-remove{color:#ffb5b7;border-color:#694043}
 #nrGanhosPainel #nrGMais{width:100%;margin:9px 0}
 #nrGanhosPainel .nr-g-note{color:#aeb3be;font-size:11px;margin:10px 0 0;line-height:1.45}
 #nrGanhosPainel .nr-g-empty{padding:20px 0;color:#b4bac4;text-align:center}
 @media(max-width:350px){#nrGanhosPainel .nr-g-source{padding:9px 5px}#nrGanhosPainel .nr-g-source strong{font-size:14px}#nrGanhosPainel h1{font-size:20px}}
 `;
 document.head.appendChild(style);
 const panel=document.createElement('section');
 panel.id='nrGanhosPainel';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-labelledby','nrGTitulo');
 panel.innerHTML=`<div class="nr-g-inner">
  <div class="nr-g-head"><button type="button" class="nr-g-back" id="nrGVoltar" aria-label="Voltar ao painel">←</button><h1 id="nrGTitulo">Meus ganhos</h1><button type="button" id="nrGAtualizar" aria-label="Atualizar ganhos">Atualizar</button></div>
  <div class="nr-g-datebar"><button type="button" id="nrGAnterior" aria-label="Dia anterior">‹</button><input type="date" id="nrGDia" aria-label="Data dos ganhos"><input type="month" id="nrGMesInput" aria-label="Mês dos ganhos" hidden><button type="button" id="nrGProximo" aria-label="Próximo dia">›</button></div>
  <div class="nr-g-quick"><button type="button" id="nrGHoje" aria-pressed="true">Hoje</button><button type="button" id="nrGOntem" aria-pressed="false">Ontem</button><button type="button" id="nrGMes" aria-pressed="false">Mês</button></div>
  <div class="nr-g-hero"><small id="nrGSaldoTitulo">SALDO DO DIA</small><strong class="nr-g-total" id="nrGSaldo">—</strong>
    <div class="nr-g-balance-detail"><div><span>Ganhos brutos</span><strong id="nrGTotal">—</strong></div><div><span>Despesas registradas</span><strong id="nrGDespesas">—</strong></div></div>
    <p id="nrGQuantidade">Consultando corridas…</p><p id="nrGPeriodo" hidden></p></div>
  <section class="nr-g-goal" id="nrGMetaBox" aria-label="Meta diária de saldo">
    <div class="nr-g-goal-head"><h2>🎯 Meta diária</h2><button type="button" id="nrGEditarMeta" hidden>Definir meta</button></div>
    <div id="nrGMetaResumo" hidden><div class="nr-g-goal-summary"><strong id="nrGMetaValor">—</strong><span id="nrGMetaPercent"></span></div>
    <progress id="nrGMetaBarra" max="100" value="0" aria-label="Progresso da meta diária"></progress></div>
    <p class="nr-g-goal-caption" id="nrGMetaTexto">Consultando meta…</p>
    <p class="nr-g-goal-success" id="nrGMetaParabens" role="status" aria-live="polite" hidden></p>
    <form class="nr-g-form" id="nrGMetaForm" hidden>
      <label for="nrGMetaInput">Meta de saldo líquido (R$)</label><input id="nrGMetaInput" type="text" inputmode="decimal" autocomplete="off" maxlength="14" placeholder="Ex.: 200,00" required>
      <p>Esta meta vale a partir de hoje e se repete nos próximos dias até você alterar.</p>
      <div class="nr-g-actions"><button type="submit" id="nrGSalvarMeta" class="nr-g-save">Salvar meta</button><button type="button" id="nrGCancelarMeta">Cancelar</button></div>
      <button type="button" id="nrGDesativarMeta" hidden>Desativar meta</button>
      <p class="nr-g-status" id="nrGMetaStatus" role="status" aria-live="polite"></p>
    </form>
  </section>
  <div class="nr-g-sources">
   <div class="nr-g-source"><small>Aplicativo</small><strong id="nrGNormal">—</strong><span id="nrGQtdNormal"></span></div>
   <div class="nr-g-source"><small>Repasses</small><strong id="nrGRepasse">—</strong><span id="nrGQtdRepasse"></span></div>
   <div class="nr-g-source"><small>Particulares</small><strong id="nrGParticular">—</strong><span id="nrGQtdParticular"></span></div>
  </div>
  <div id="nrGPendenteBox" class="nr-g-pendente" hidden><span id="nrGPendenteTxt">Repasses a confirmar</span><strong id="nrGPendente"></strong></div>
  <div id="nrGDivergenciaBox" class="nr-g-pendente" hidden><span id="nrGDivergenciaTxt">Repasses em análise</span><strong id="nrGDivergencia"></strong></div>
  <p id="nrGModoMensal" hidden>O mês reúne todos os ganhos e despesas. Para anotar ou editar lançamentos, volte à consulta por dia.</p>
  <button type="button" class="nr-g-main-action" id="nrGAnotar">＋ Anotar corrida particular</button>
  <button type="button" class="nr-g-expense-action" id="nrGAnotarDespesa">− Adicionar despesa</button>
  <form class="nr-g-form" id="nrGForm" hidden>
    <h2 id="nrGFormTitulo">Corrida particular</h2><p id="nrGFormData"></p><p id="nrGFormInfo">Táxi ou cliente próprio, fora do aplicativo.</p>
    <div id="nrGCategoriaArea" hidden><label for="nrGCategoria">Categoria da despesa</label>
     <select id="nrGCategoria">
       <option value="">Selecione a categoria</option><option value="combustivel">Combustível</option><option value="troca_oleo">Troca de óleo</option><option value="pneus">Pneus</option><option value="manutencao">Manutenção</option><option value="seguro">Seguro</option><option value="ipva">IPVA</option><option value="outros">Outros</option>
     </select>
     <div id="nrGDescricaoArea" hidden><label for="nrGDescricao">Descreva a despesa</label><input id="nrGDescricao" type="text" maxlength="160" placeholder="Ex.: Lavagem do carro" autocomplete="off"></div>
    </div>
    <label id="nrGValorLabel" for="nrGValor">Valor recebido (R$)</label><input id="nrGValor" type="text" inputmode="decimal" autocomplete="off" maxlength="14" placeholder="Ex.: 20,00" required>
    <div class="nr-g-actions"><button type="submit" id="nrGSalvar" class="nr-g-save">Salvar corrida</button><button type="button" id="nrGCancelar">Cancelar</button></div>
  </form>
  <p class="nr-g-status" id="nrGStatus" role="status" aria-live="polite"></p>
  <div class="nr-g-section-title"><h2 id="nrGDespesasTitulo">Despesas do dia</h2><small id="nrGQtdDespesas"></small></div>
  <div class="nr-g-list" id="nrGListaDespesas"><p class="nr-g-empty">Consultando…</p></div>
  <div class="nr-g-section-title"><h2 id="nrGCorridasTitulo">Corridas do dia</h2></div>
  <div class="nr-g-list" id="nrGLista"><p class="nr-g-empty">Consultando…</p></div>
  <button type="button" id="nrGMais" hidden>Carregar mais lançamentos</button>
  <p class="nr-g-note">Saldo = ganhos brutos menos despesas registradas no período selecionado. Repasses a confirmar ou em análise não entram no total.</p>
  <p class="nr-g-note" id="nrGLegado" hidden>Em corridas antigas sem horário de conclusão, a data mostrada é a de solicitação.</p>
 </div>`;
 document.body.appendChild(panel);
 const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const hours=new Intl.DateTimeFormat('pt-BR',{timeZone:TZ,hour:'2-digit',minute:'2-digit'});
 const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'});
 function dataLocal(valor=new Date()){const p=Object.fromEntries(localDate.formatToParts(valor).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
 function hojeLocal(){return dataLocal();}
 const shift=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
 const shiftMonth=(month,n)=>{const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7);};
 const nrows=n=>Number(n||0)+' '+(Number(n)===1?'corrida':'corridas');
 const brl=v=>money.format(Number(v||0));
 const dateBR=s=>String(s||'').split('-').reverse().join('/');
 const text=(id,s)=>{by(id).textContent=String(s);};
 const categorias=Object.freeze({combustivel:'Combustível',troca_oleo:'Troca de óleo',pneus:'Pneus',manutencao:'Manutenção',seguro:'Seguro',ipva:'IPVA',outros:'Outros'});
 let uid=null,epoch=0,day=hojeLocal(),today=day,mode='day',month=day.slice(0,7),offset=0,expenseOffset=0,loading=false,saving=false,hasMore=false,editable=false,editing=null,formKind='particular',retryId=null,confirmRemove=null,seen=new Set(),expenseSeen=new Set(),goal=null,confirmDisableGoal=false;
 function blocked(){
  if(launch.hidden)return true;
  if(official){const c=by('conta'),incoming=by('nrRepReceber');return c.classList.contains('hidden')||document.body.classList.contains('modo-corrida')||(incoming&&!incoming.classList.contains('hidden'));}
  return by('perfil').hidden||by('painelReserva').hidden||!by('corrida').hidden;
 }
 function valid(v,id){return !panel.hidden&&v===epoch&&id===uid&&!blocked();}
 function status(t,error=false){text('nrGStatus',t);by('nrGStatus').dataset.error=String(error);}
 function controls(){
  const busy=loading||saving,monthly=mode==='month';
  for(const k of ['nrGAtualizar','nrGAnterior','nrGDia','nrGMesInput','nrGHoje','nrGOntem','nrGMes','nrGAnotar','nrGAnotarDespesa','nrGSalvar','nrGCancelar','nrGMais'])by(k).disabled=busy||((k==='nrGAnotar'||k==='nrGAnotarDespesa'||k==='nrGSalvar')&&(!editable||monthly));
  for(const k of ['nrGCategoria','nrGDescricao','nrGValor'])by(k).disabled=busy;
  for(const k of ['nrGEditarMeta','nrGMetaInput','nrGSalvarMeta','nrGCancelarMeta','nrGDesativarMeta'])by(k).disabled=busy||!editable||monthly||day!==today;
  by('nrGProximo').disabled=busy||(monthly?month>=today.slice(0,7):day>=today);
  by('nrGAnterior').disabled=busy||(monthly?month<='2000-01':day<='2000-01-01');
  by('nrGMais').hidden=!hasMore;
  by('nrGHoje').setAttribute('aria-pressed',String(!monthly&&day===today));
  by('nrGOntem').setAttribute('aria-pressed',String(!monthly&&day===shift(today,-1)));
  by('nrGMes').setAttribute('aria-pressed',String(monthly));
 }
 function resetTotals(){
  for(const k of ['nrGSaldo','nrGTotal','nrGDespesas','nrGNormal','nrGRepasse','nrGParticular'])text(k,'—');
  for(const k of ['nrGQtdNormal','nrGQtdRepasse','nrGQtdParticular'])text(k,'');
  by('nrGSaldo').dataset.negative='false';text('nrGQtdDespesas','');resetGoal();
  text('nrGQuantidade','Consultando corridas…');text('nrGPeriodo','');
  for(const k of ['nrGPendenteBox','nrGDivergenciaBox','nrGLegado'])by(k).hidden=true;
 }
 function resetGoal(){
  goal=null;by('nrGMetaBox').dataset.reached='false';by('nrGMetaResumo').hidden=true;by('nrGEditarMeta').hidden=true;by('nrGMetaParabens').hidden=true;by('nrGMetaBarra').value=0;
  text('nrGMetaParabens','');text('nrGMetaValor','—');text('nrGMetaPercent','');text('nrGMetaTexto','Consultando meta…');
 }
 function goalStatus(message,error=false){text('nrGMetaStatus',message);by('nrGMetaStatus').dataset.error=String(error);}
 function hideGoalForm(){goalStatus('');by('nrGMetaForm').hidden=true;by('nrGMetaInput').value='';confirmDisableGoal=false;text('nrGDesativarMeta','Desativar meta');}
 function renderGoal(meta,saldo){
  goal=meta?.valor==null?null:Number(meta.valor);
  const hasGoal=Number.isFinite(goal)&&goal>0,isToday=day===today,reached=hasGoal&&meta.atingida===true;
  by('nrGEditarMeta').hidden=!isToday;by('nrGMetaResumo').hidden=!hasGoal;by('nrGMetaBox').dataset.reached=String(reached);
  text('nrGEditarMeta',hasGoal?'Alterar meta':'Definir meta');
  if(!hasGoal){text('nrGMetaTexto',isToday?'Defina um valor de saldo líquido que deseja alcançar por dia.':'Nenhuma meta estava definida nesta data.');by('nrGMetaParabens').hidden=true;text('nrGMetaParabens','');return;}
  const progress=Math.max(0,Number(meta.progresso)||0);text('nrGMetaValor',brl(goal));
  text('nrGMetaPercent',progress>999?'999%+':new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(progress)+'%');
  by('nrGMetaBarra').value=Math.min(progress,100);
  text('nrGMetaTexto',reached?(Number(meta.excedente)>0?brl(meta.excedente)+' acima da meta.':'Meta alcançada!'):'Saldo: '+brl(saldo)+' · Faltam '+brl(meta.faltante));
  by('nrGMetaParabens').hidden=!reached;
  const praise=reached?(isToday?'🏆 Parabéns! Você atingiu sua meta diária. Seu esforço valeu a pena!':'🏆 Meta alcançada neste dia. Parabéns pelo resultado!'):'';
  if(by('nrGMetaParabens').textContent!==praise)text('nrGMetaParabens',praise);
 }
 function openGoalForm(){
  if(panel.hidden||blocked()||loading||saving||!editable||mode!=='day'||day!==today)return;
  hideForm();confirmRemove=null;hideGoalForm();by('nrGMetaForm').hidden=false;by('nrGDesativarMeta').hidden=goal===null;
  by('nrGMetaInput').value=goal===null?'':goal.toFixed(2).replace('.',',');
  by('nrGMetaForm').scrollIntoView({block:'nearest'});by('nrGMetaInput').focus();if(goal!==null)by('nrGMetaInput').select();
 }
 async function saveGoal(value){
  if(panel.hidden||blocked()||loading||saving||!uid||!editable||mode!=='day'||day!==today)return;
  const v=epoch,id=uid,date=day;saving=true;controls();goalStatus('Salvando meta…');let ok=false;
  try{
   if(await session()!==id||!valid(v,id))return;
   const result=await api('nerocar_definir_meta_diaria',{p_valor:value});
   if(await session()!==id||!valid(v,id))return;
   if(result.vigencia!==date){today=result.vigencia;day=today;}
   ok=true;hideGoalForm();
  }catch(e){if(valid(v,id))goalStatus('Não foi possível salvar a meta. Tente novamente.',true);}
  finally{if(valid(v,id)){saving=false;controls();}}
  if(ok&&valid(v,id))load(true,value===null?'Meta diária desativada.':'Meta diária salva!');
 }
 function emptyList(t,id='nrGLista'){const p=document.createElement('p');p.className='nr-g-empty';p.textContent=t;by(id).replaceChildren(p);}
 function syncCategory(){const other=formKind==='despesa'&&by('nrGCategoria').value==='outros';by('nrGDescricaoArea').hidden=!other;by('nrGDescricao').required=other;}
 function hideForm(){by('nrGForm').hidden=true;by('nrGValor').value='';by('nrGCategoria').value='';by('nrGDescricao').value='';by('nrGCategoria').required=false;formKind='particular';syncCategory();editing=null;retryId=null;}
 function close(restore=false){
  if(panel.hidden)return;
  panel.hidden=true;epoch++;uid=null;loading=false;saving=false;editable=false;hasMore=false;offset=0;expenseOffset=0;seen.clear();expenseSeen.clear();confirmRemove=null;
  hideForm();hideGoalForm();resetTotals();emptyList('');emptyList('','nrGListaDespesas');status('');document.body.classList.remove('nr-ganhos-aberto');
  launch.setAttribute('aria-expanded','false');if(restore&&!blocked())launch.focus();
 }
 async function session(){
  const {data,error}=await db.auth.getSession();if(error)throw error;
  return data?.session?.user?.id||null;
 }
 async function api(name,args){const {data,error}=await db.rpc(name,args);if(error)throw error;if(!data?.success)throw new Error('Consulta indisponível');return data;}
 function dateControls(){
  const monthly=mode==='month';by('nrGDia').value=day;by('nrGDia').max=today;by('nrGDia').min='2000-01-01';by('nrGDia').hidden=monthly;
  by('nrGMesInput').value=month;by('nrGMesInput').max=today.slice(0,7);by('nrGMesInput').min='2000-01';by('nrGMesInput').hidden=!monthly;
  by('nrGAnterior').setAttribute('aria-label',monthly?'Mês anterior':'Dia anterior');by('nrGProximo').setAttribute('aria-label',monthly?'Próximo mês':'Próximo dia');
  text('nrGSaldoTitulo',monthly?'SALDO DO MÊS':'SALDO DO DIA');text('nrGDespesasTitulo',monthly?'Despesas do mês':'Despesas do dia');text('nrGCorridasTitulo',monthly?'Corridas do mês':'Corridas do dia');
  for(const k of ['nrGMetaBox','nrGAnotar','nrGAnotarDespesa'])by(k).hidden=monthly;
  by('nrGPeriodo').hidden=!monthly;by('nrGModoMensal').hidden=!monthly;controls();
 }
 function renderTotals(t,despesas,saldo){
  text('nrGSaldo',brl(saldo));by('nrGSaldo').dataset.negative=String(Number(saldo)<0);
  text('nrGDespesas',brl(despesas.total));const qtd=Number(despesas.quantidade||0);text('nrGQtdDespesas',qtd+' '+(qtd===1?'despesa':'despesas'));
  text('nrGTotal',brl(t.confirmado));text('nrGQuantidade',nrows(t.quantidade_confirmada)+' registradas no total');
  for(const [k,src] of [['Normal','normal'],['Repasse','repasse'],['Particular','particular']]){
   text('nrG'+k,brl(t[src]));text('nrGQtd'+k,nrows(t['quantidade_'+src]));
  }
  for(const [k,src,label] of [['Pendente','pendente','Repasses a confirmar'],['Divergencia','divergencia','Repasses em análise']]){
   const count=Number(t['quantidade_'+src]||0);by('nrG'+k+'Box').hidden=!count;text('nrG'+k+'Txt',label+' · '+nrows(count));text('nrG'+k,brl(t[src]));
  }
  by('nrGLegado').hidden=!(Number(t.quantidade_data_estimada)>0);
 }
 function openForm(item=null,kind='particular'){
  if(panel.hidden||blocked()||loading||saving||!editable||mode!=='day')return;
  hideGoalForm();editing=item;formKind=kind;retryId=null;confirmRemove=null;
  const expense=kind==='despesa',automatic=kind==='normal';
  text('nrGFormTitulo',expense?(item?'Editar despesa':'Adicionar despesa'):automatic?'Editar lançamento do aplicativo':(item?'Editar corrida particular':'Anotar corrida particular'));
  text('nrGFormData','Data: '+dateBR(day));text('nrGFormInfo',expense?'Informe a categoria e o valor pago.':automatic?'A alteração vale apenas para seus ganhos pessoais. O valor oficial da corrida permanece o mesmo.':'Táxi ou cliente próprio, fora do aplicativo.');
  by('nrGCategoriaArea').hidden=!expense;by('nrGCategoria').required=expense;by('nrGCategoria').value=expense&&item?item.categoria:'';
  by('nrGDescricao').value=expense&&item?item.descricao||'':'';syncCategory();
  text('nrGValorLabel',expense?'Valor pago (R$)':'Valor recebido (R$)');by('nrGValor').value=item?Number(item.valor).toFixed(2).replace('.',','):'';
  text('nrGSalvar',item?'Salvar alteração':expense?'Salvar despesa':'Salvar corrida');by('nrGForm').hidden=false;
  by('nrGForm').scrollIntoView({block:'nearest'});if(expense&&!item)by('nrGCategoria').focus();else{by('nrGValor').focus();if(item)by('nrGValor').select();}
 }
 function itemRow(item){
  const expense=item.tipo==='despesa';const row=document.createElement('div');row.className='nr-g-item';row.dataset.status=expense?'despesa':item.situacao;
  const info=document.createElement('div');info.className='nr-g-item-info';
  const title=document.createElement('strong');title.textContent=expense?(item.categoria==='outros'?'Outros · '+(item.descricao||''):categorias[item.categoria]||'Despesa'):(({normal:'Corrida do aplicativo',repasse:'Repasse recebido',particular:'Corrida particular'})[item.tipo]||'Corrida');
  const small=document.createElement('small');let time='';
  try{time=hours.format(new Date(item.data_hora));}catch(_){}
  const timing=item.fonte_data==='solicitacao'?'Solicitada às '+time:item.fonte_data==='registro_sem_hora'?'Anotação em data anterior':item.fonte_data==='registro'?'Anotada às '+time:'Finalizada às '+time;
  let dateLabel='';if(mode==='month'){try{dateLabel=dateBR(dataLocal(new Date(item.data_hora)))+' · ';}catch(_){}}
  small.textContent=dateLabel+timing+(item.situacao==='pendente'?' · A confirmar':item.situacao==='divergencia'?' · Em análise':'');
  info.append(title,small);
  if(item.tipo==='normal'&&item.ajustado===true){const adjusted=document.createElement('small');adjusted.textContent='Valor ajustado nos ganhos';adjusted.style.color='#e7c76b';info.append(adjusted);}
  const val=document.createElement('strong');val.className='nr-g-item-value';val.textContent=brl(expense?-Number(item.valor):item.valor);
  row.append(info,val);
  if(mode==='day'&&(item.tipo==='particular'||expense||(item.tipo==='normal'&&item.situacao==='confirmado'))){
   const kind=expense?'despesa':item.tipo==='normal'?'normal':'particular';
   const actions=document.createElement('div');actions.className='nr-g-item-actions';
   const edit=document.createElement('button');edit.type='button';edit.textContent='Editar';edit.onclick=()=>openForm(item,kind);
   const del=document.createElement('button');del.type='button';del.className='nr-g-remove';del.textContent='Remover';
   del.onclick=()=>{
    if(loading||saving||!editable||blocked())return;
    if(confirmRemove!==item.tipo+':'+item.id){confirmRemove=item.tipo+':'+item.id;del.textContent='Confirmar remoção';status(kind==='normal'?'Toque novamente para remover apenas dos seus ganhos. A corrida oficial continua registrada.':'Toque novamente em Confirmar remoção para excluir a anotação.');return;}
    mutate(item,null,true,kind);
   };
   actions.append(edit,del);row.append(actions);
  }
  return row;
 }
 async function load(reset=true,message=''){
  if(panel.hidden||blocked()||loading||saving||!uid)return;
  const monthly=mode==='month',v=epoch,id=uid,date=monthly?month+'-01':day;loading=true;status(monthly?'Consultando ganhos do mês…':'Consultando ganhos…');
  if(reset){offset=0;expenseOffset=0;seen.clear();expenseSeen.clear();hasMore=false;editable=false;confirmRemove=null;resetTotals();emptyList('Consultando…');emptyList('Consultando…','nrGListaDespesas');}
  controls();
  try{
   if(await session()!==id||!valid(v,id))return;
   const result=await api(monthly?'nerocar_meus_ganhos_mensais':'nerocar_meus_ganhos_com_metas',{[monthly?'p_mes':'p_dia']:date,p_offset:offset,p_offset_despesas:expenseOffset});
   if(await session()!==id||!valid(v,id))return;
   if((monthly?result.mes:result.dia)!==date)throw new Error('Data inválida na resposta');
   if(!result.despesas||(!monthly&&!result.meta)||!Number.isFinite(Number(result.saldo)))throw new Error('Despesas indisponíveis');
   today=result.hoje||today;renderTotals(result.totais||{},result.despesas,result.saldo);
   if(monthly)text('nrGPeriodo',dateBR(result.mes)+' a '+dateBR(result.fim_periodo));else renderGoal(result.meta,result.saldo);
   const records=Array.isArray(result.itens)?result.itens:[];
   const expenses=Array.isArray(result.despesas.itens)?result.despesas.itens:[];
   if(reset){by('nrGLista').replaceChildren();by('nrGListaDespesas').replaceChildren();}
   if(records.length&&!seen.size)by('nrGLista').replaceChildren();
   if(expenses.length&&!expenseSeen.size)by('nrGListaDespesas').replaceChildren();
   for(const item of records){const key=item.tipo+':'+item.id;if(!seen.has(key)){seen.add(key);by('nrGLista').appendChild(itemRow(item));}}
   for(const item of expenses){if(!expenseSeen.has(item.id)){expenseSeen.add(item.id);by('nrGListaDespesas').appendChild(itemRow({...item,tipo:'despesa'}));}}
   offset+=records.length;expenseOffset+=expenses.length;hasMore=(offset<Number(result.totais?.quantidade_registros||0)&&records.length>0)||(expenseOffset<Number(result.despesas.quantidade||0)&&expenses.length>0);editable=true;
   if(!seen.size)emptyList(monthly?'Nenhuma corrida registrada neste mês.':'Nenhuma corrida registrada nesta data.');
   if(!expenseSeen.size)emptyList(monthly?'Nenhuma despesa registrada neste mês.':'Nenhuma despesa registrada nesta data.','nrGListaDespesas');
   status(message);
  }catch(e){
   if(valid(v,id)){if(reset){text('nrGQuantidade','Dados indisponíveis');text('nrGMetaTexto','Não foi possível consultar a meta.');emptyList('Não foi possível carregar os ganhos.');emptyList('Não foi possível carregar as despesas.','nrGListaDespesas');}status('Não foi possível consultar os ganhos. Toque em Atualizar.',true);}
  }finally{if(valid(v,id)){loading=false;dateControls();}}
 }
 function parseAmount(raw){
  const t=String(raw||'').trim().replace(',','.');
  if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(t))return null;
  const v=Number(t);return Number.isFinite(v)&&v>0&&v<=9999999999.99?v:null;
 }
 function uuid(){
  if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
  const a=crypto.getRandomValues(new Uint8Array(16));a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;
  const h=Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
 }
 async function mutate(item,valor,remove=false,kind='particular',category=null,description=null){
  if(panel.hidden||blocked()||loading||saving||!uid||!editable||mode!=='day')return;
  const v=epoch,id=uid,date=day;saving=true;controls();status('Salvando…');
  let ok=false;
  try{
   if(await session()!==id||!valid(v,id))return;
   const expense=kind==='despesa';
   if(item){
    if(expense){await api('nerocar_ajustar_despesa',{p_id:item.id,p_categoria:category,p_descricao:description,p_valor:remove?null:valor,p_cancelar:remove});}
    else if(kind==='normal'){await api('nerocar_ajustar_corrida_app',{p_id:item.id,p_valor:remove?null:valor,p_cancelar:remove});}
    else{await api('nerocar_ajustar_corrida_particular',{p_id:item.id,p_valor:remove?null:valor,p_cancelar:remove});}
   }else{
    const signature=JSON.stringify([kind,date,valor,category,description]);
    if(!retryId||retryId.signature!==signature)retryId={signature,id:uuid()};
    if(expense){await api('nerocar_registrar_despesa',{p_id:retryId.id,p_dia:date,p_categoria:category,p_descricao:description,p_valor:valor});}
    else{await api('nerocar_registrar_corrida_particular',{p_id:retryId.id,p_dia:date,p_valor:valor});}
   }
   if(await session()!==id||!valid(v,id))return;
   ok=true;hideForm();confirmRemove=null;
  }catch(e){if(valid(v,id))status('Não foi possível confirmar a anotação. Confira os registros e tente novamente.',true);}
  finally{if(valid(v,id)){saving=false;controls();}}
  if(ok&&valid(v,id))load(true,kind==='despesa'?(remove?'Despesa removida.':item?'Despesa atualizada.':'Despesa registrada!'):kind==='normal'?(remove?'Corrida removida dos seus ganhos.':'Valor dos seus ganhos atualizado.'):(remove?'Anotação removida.':item?'Valor atualizado.':'Corrida particular anotada!'));
 }
 function choose(d){
  if(panel.hidden||blocked()||loading||saving||!uid||!/^\d{4}-\d{2}-\d{2}$/.test(d)||d>today||d<'2000-01-01'){dateControls();return;}
  day=d;mode='day';month=d.slice(0,7);hideForm();hideGoalForm();dateControls();load();
 }
 function chooseMonth(m){
  if(panel.hidden||blocked()||loading||saving||!uid||!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(m)||m>today.slice(0,7)||m<'2000-01'){dateControls();return;}
  month=m;mode='month';hideForm();hideGoalForm();dateControls();load();
 }
 async function open(){
  if(!panel.hidden||blocked())return;
  panel.hidden=false;epoch++;const v=epoch;
  document.body.classList.add('nr-ganhos-aberto');launch.setAttribute('aria-expanded','true');
  today=hojeLocal();day=today;mode='day';month=today.slice(0,7);editable=false;hasMore=false;loading=false;saving=false;dateControls();resetTotals();emptyList('Consultando…');emptyList('Consultando…','nrGListaDespesas');status('Consultando…');by('nrGVoltar').focus();
  try{const id=await session();if(panel.hidden||v!==epoch||blocked())return;if(!id){close();return;}uid=id;load();}
  catch(e){if(!panel.hidden&&v===epoch)status('Não foi possível verificar a sessão. Volte ao painel e tente novamente.',true);}
 }
 launch.addEventListener('click',open);
 by('nrGVoltar').onclick=()=>close(true);by('nrGAtualizar').onclick=()=>load();by('nrGAnterior').onclick=()=>mode==='month'?chooseMonth(shiftMonth(month,-1)):choose(shift(day,-1));by('nrGProximo').onclick=()=>mode==='month'?chooseMonth(shiftMonth(month,1)):choose(shift(day,1));
 by('nrGHoje').onclick=()=>choose(today);by('nrGOntem').onclick=()=>choose(shift(today,-1));by('nrGDia').onchange=e=>choose(e.target.value);by('nrGMes').onclick=()=>chooseMonth(mode==='month'?month:day.slice(0,7));by('nrGMesInput').onchange=e=>chooseMonth(e.target.value);
 by('nrGEditarMeta').onclick=openGoalForm;
 by('nrGCancelarMeta').onclick=hideGoalForm;
 by('nrGMetaForm').addEventListener('submit',e=>{e.preventDefault();const value=parseAmount(by('nrGMetaInput').value);if(value===null){goalStatus('Informe uma meta maior que zero.',true);by('nrGMetaInput').focus();return;}saveGoal(value);});
 by('nrGDesativarMeta').onclick=()=>{if(loading||saving||goal===null||mode!=='day'||day!==today)return;if(!confirmDisableGoal){confirmDisableGoal=true;text('nrGDesativarMeta','Confirmar desativação');return;}saveGoal(null);};
 by('nrGAnotar').onclick=()=>openForm();by('nrGAnotarDespesa').onclick=()=>openForm(null,'despesa');by('nrGCategoria').onchange=syncCategory;by('nrGCancelar').onclick=hideForm;by('nrGMais').onclick=()=>load(false);
 by('nrGForm').addEventListener('submit',e=>{e.preventDefault();const value=parseAmount(by('nrGValor').value);if(value===null){status('Informe um valor maior que zero, por exemplo 20,00.',true);by('nrGValor').focus();return;}let category=null,description=null;if(formKind==='despesa'){category=by('nrGCategoria').value;if(!Object.prototype.hasOwnProperty.call(categorias,category)){status('Selecione a categoria da despesa.',true);by('nrGCategoria').focus();return;}if(category==='outros'){description=by('nrGDescricao').value.trim();if(!description||description.length>160){status('Descreva a despesa (até 160 caracteres).',true);by('nrGDescricao').focus();return;}}}mutate(editing,value,false,formKind,category,description);});
 const guard=new MutationObserver(()=>{if(!panel.hidden&&blocked())close();});
 const watched=official?[launch,by('conta'),document.body,by('nrRepReceber')]:[launch,by('perfil'),by('painelReserva'),by('corrida')];
 watched.filter(Boolean).forEach(el=>guard.observe(el,{attributes:true,attributeFilter:['class','hidden']}));
 db.auth.onAuthStateChange((event,s)=>{if(!panel.hidden&&(event==='SIGNED_OUT'||(uid&&s?.user?.id!==uid)))close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)close(true);});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!panel.hidden&&!loading&&!saving&&!blocked()&&by('nrGForm').hidden&&by('nrGMetaForm').hidden)load();});
})();
