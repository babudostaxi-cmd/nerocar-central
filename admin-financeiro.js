/* Nerocar — central financeira. A autorização e os valores são verificados no servidor. */
(()=>{
'use strict';
const $=id=>document.getElementById(id),section=$('categoriaFinanceiro');
if(!section||typeof db==='undefined')return;
const fmt=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const brl=n=>fmt.format(Number(n||0)),dt=s=>String(s||'').split('-').reverse().join('/');
const uuid=()=>crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),(n,i)=>((i===6?n&15|64:i===8?n&63|128:n).toString(16).padStart(2,'0'))).join('').replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
const positive=s=>{let t=String(s||'').trim().replace(',','.');return /^\d{1,10}(?:\.\d{1,2})?$/.test(t)&&Number(t)>0?Number(t):null;};
const can=(write=false)=>typeof admPode==='function'&&admPode('cobrancas',write);
let state=null,loading=false,saving=false,epoch=0,tab='taxas',retry=null,owner=null;
const visible=()=>can()&&!section.classList.contains('hidden')&&!$('painel').classList.contains('hidden');
const txt=(id,t)=>{$(id).textContent=String(t);};
const msg=(t,err=false)=>{txt('nfMsg',t);$('nfMsg').style.color=err?'#ff9c9f':'#aee9ba';};
const element=(tag,content,cls)=>{const e=document.createElement(tag);if(content!=null)e.textContent=String(content);if(cls)e.className=cls;return e;};
const button=(label,fn,cls='neutral')=>{const b=element('button',label,cls);b.type='button';b.onclick=fn;b.disabled=saving||loading;return b;};
const day=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
const shift=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const blank=()=>{for(const id of ['nfContas','nfIndicacoes','nfExtrato','nfRankingAtual','nfRankingAnterior'])$(id).replaceChildren();for(const id of ['nfArrecadacao','nfOutrasEntradas','nfSaidas','nfSaldo','nfBonificacoes','nfTotalVencido','nfMotoristasResumo','nfTaxaAtual','nfAtivacao'])txt(id,'—');$('nfTaxaForm').hidden=true;$('nfCaixaForm').hidden=true;$('nfTaxaValor').value='';};
const clear=()=>{epoch++;state=null;owner=null;loading=false;saving=false;retry=null;blank();$('nfCaixaDescricao').value='';$('nfCaixaValor').value='';msg('');};
async function rpc(name,args){const {data,error}=await db.rpc(name,args);if(error)throw error;if(!data?.success)throw Error('Operação não confirmada');return data;}
async function session(){const {data,error}=await db.auth.getSession();if(error)throw error;return data?.session?.user?.id||null;}
function summarize(){
 if(!state)return;
 const t=state.totais||{},income=Number(t.arrecadacao||0)+Number(t.outras_entradas||0),out=Number(t.saidas||0);
 txt('nfArrecadacao',brl(t.arrecadacao));txt('nfOutrasEntradas',brl(t.outras_entradas));txt('nfSaidas',brl(out));txt('nfSaldo',brl(income-out));txt('nfBonificacoes',brl(Number(t.bonificacoes||0)+Number(t.descontos_repasse||0)));txt('nfTotalVencido',brl(state.contas.reduce((sum,x)=>sum+Number(x.valor_vencido||0),0)));
 const active=state.contas.filter(x=>x.ativo);txt('nfMotoristasResumo',active.length+' oficiais ativos · '+active.filter(x=>x.bloqueado).length+' bloqueados por atraso');
 txt('nfTaxaAtual',brl(state.valor_semanal)+' por semana'+(state.vigencia>state.hoje?' · Válido para vencimentos a partir de '+dt(state.vigencia):''));
 txt('nfAtivacao',state.ativo?'Cobrança automática ativada.':'Cobrança ainda não ativada.');
 $('nfTaxaValor').value=Number(state.valor_semanal).toFixed(2).replace('.',',');$('nfTaxaForm').hidden=!can(true);$('nfCaixaForm').hidden=!can(true);
 $('nfCaixaDia').max=state.hoje;if(!$('nfCaixaDia').value)$('nfCaixaDia').value=state.hoje;
}
function renderContas(){
 const l=$('nfContas');l.replaceChildren();if(!state)return;
 const q=$('nfBusca').value.trim().toLocaleLowerCase('pt-BR'),filter=$('nfFiltro').value;
 const all=state.contas.filter(c=>(!q||String(c.nome).toLocaleLowerCase('pt-BR').includes(q))&&(filter==='todos'||(filter==='vencido'&&c.bloqueado)||(filter==='regular'&&!c.bloqueado)));
 if(!all.length){l.append(element('p','Nenhum motorista neste filtro.','small'));return;}
 for(const c of all){
  const card=element('article',null,'queue-card nf-account');card.append(element('h3',c.nome));
  const st=element('p',c.bloqueado?'🔴 Taxa vencida — bloqueio financeiro':c.ativo?'🟢 Em dia':'Cadastro inativo / não autorizado','nf-status');st.dataset.blocked=String(c.bloqueado);card.append(st);
  card.append(element('p','Próximo vencimento: '+dt(c.proximo_vencimento)+' · '+brl(c.valor_semana),'small'));
  if(Number(c.desconto_repasse)>0)card.append(element('p','Desconto por repasses: '+brl(c.desconto_repasse)+' · '+Number(c.repasse_vencimento?.quantidade||0)+' corridas válidas','small'));
  if(c.aguardando_fechamento)card.append(element('p','Valor provisório: aguardando fechamento do ranking semanal.','small'));
  if(c.parcelas_vencidas>0)card.append(element('p',c.parcelas_vencidas+' semana(s) vencida(s) · '+brl(c.valor_vencido),'nf-overdue'));
  if(can(true)){
   const pay=button('✓ Pago · '+brl(c.valor_semana),()=>{if(!confirm('Confirmar recebimento de '+brl(c.valor_semana)+' de '+c.nome+' referente à semana com vencimento '+dt(c.proximo_vencimento)+'?'))return;operate('pagar',{id:uuid(),motorista_id:c.motorista_id,vencimento:c.proximo_vencimento,valor:c.valor_semana});},'success');pay.disabled=pay.disabled||c.aguardando_fechamento||Number(c.valor_semana)===0;if(Number(c.valor_semana)===0){pay.textContent='Isenção automática';}card.append(pay);
   if(c.ultima_liquidacao&&c.ultima_liquidacao.tipo!=='isencao_repasse'){const last=c.ultima_liquidacao;card.append(button('Estornar última semana',()=>{const reason=prompt('Motivo do estorno da semana '+dt(last.vencimento)+':');if(reason?.trim())operate('estornar',{id:last.id,motivo:reason.trim()});},'neutral'));}
  }l.append(card);
 }
}
function renderIndicacoes(){
 const l=$('nfIndicacoes');l.replaceChildren();if(!state)return;if(!state.indicacoes.length){l.append(element('p','Nenhuma indicação registrada.','small'));return;}
 for(const r of state.indicacoes){
  const c=state.contas.find(x=>x.motorista_id===r.indicador_id),card=element('article',null,'queue-card nf-account');
  card.append(element('h3',r.indicador+' → '+r.indicado));
  const names={pendente:'Aguardando aprovação',aprovada:'Cadastro aprovado · disponível para bonificar',bonificada:'Uma semana grátis concedida',reprovada:'Cadastro reprovado ou removido'};
  card.append(element('p',names[r.status]||r.status,'small'));if(r.semana_bonificada)card.append(element('p','Semana: '+dt(r.semana_bonificada),'small'));
  if(can(true)&&r.status==='aprovada'&&c&&!c.aguardando_fechamento&&Number(c.valor_semana)>0){card.append(button('🎁 Bonificar uma semana',()=>{if(!confirm('Conceder uma semana grátis a '+r.indicador+' pela indicação de '+r.indicado+'? Parcela: '+dt(c.proximo_vencimento)+' ('+brl(c.valor_semana)+'). Não gera entrada de dinheiro.'))return;operate('bonificar',{id:uuid(),indicacao_id:r.id,vencimento:c.proximo_vencimento,valor:c.valor_semana});},'primary'));}
  l.append(card);
 }
}
function renderExtrato(){
 const l=$('nfExtrato');l.replaceChildren();if(!state)return;
 if(!state.lancamentos.length){l.append(element('p','Nenhum lançamento no período.','small'));return;}
 const types={arrecadacao:'Taxa semanal recebida',entrada:'Outra entrada',saida:'Despesa da Nerocar',bonificacao:'Semana grátis',isencao_repasse:'Isenção por repasses'};
 for(const r of state.lancamentos){
  const card=element('article',null,'queue-card nf-account');const h=element('div',null,'nf-ledger-row');
  h.append(element('strong',r.descricao),element('strong',['bonificacao','isencao_repasse'].includes(r.tipo)?'Isenção '+brl(r.valor_nominal):brl(r.tipo==='saida'?-Number(r.valor):r.valor),r.tipo==='saida'?'nf-overdue':''));
  card.append(h,element('p',dt(r.dia)+' · '+types[r.tipo]+(Number(r.desconto_repasse)>0&&r.tipo==='arrecadacao'?' · desconto '+brl(r.desconto_repasse):'')+(r.cancelado_em?' · ESTORNADO/CANCELADO':''),'small'));
  if(can(true)&&!r.cancelado_em&&['entrada','saida'].includes(r.tipo)){card.append(button('Cancelar lançamento',()=>{const reason=prompt('Motivo do cancelamento:');if(reason?.trim())operate('cancelar_caixa',{id:r.id,motivo:reason.trim()});}));}
  l.append(card);
 }
 if(state.totais.quantidade>state.lancamentos.length)l.append(element('p','Mostrando os 500 lançamentos mais recentes. Reduza o período para consultar os demais.','small'));
}
function renderRanking(id,w){
 const l=$(id);l.replaceChildren();if(!w||w.inicio<'2026-12-28')return;
 l.append(element('h3',dt(w.inicio)+' a '+dt(w.fim)+(w.fechada?' · Encerrada':' · Em andamento')));
 if(!w.motoristas?.length){l.append(element('p','Nenhum repasse válido neste período.','small'));return;}
 w.motoristas.forEach((r,i)=>{const line=element('div',null,'nf-ledger-row');line.append(element('span',(i+1)+'º · '+r.nome),element('strong',r.quantidade+' · '+r.percentual+'%'));l.append(line);});
}
function render(){summarize();renderContas();renderIndicacoes();renderExtrato();renderRanking('nfRankingAtual',state.ranking_atual);renderRanking('nfRankingAnterior',state.ranking_anterior);for(const id of ['nfAtualizar','nfFiltroPeriodo','nfTaxaSalvar','nfCaixaSalvar'])$(id).disabled=loading||saving;}
async function load(message=''){
 if(!visible()||loading||saving)return;const e=epoch;loading=true;for(const id of ['nfAtualizar','nfFiltroPeriodo','nfTaxaSalvar','nfCaixaSalvar'])$(id).disabled=true;msg('Consultando financeiro…');
 try{
  const id=await session();if(!id||!visible()||e!==epoch)return;owner=id;
  const data=await rpc('nerocar_fin_admin_painel',{p_inicio:$('nfInicio').value||null,p_fim:$('nfFim').value||null});
  if(!visible()||e!==epoch||await session()!==id)return;
  state=data;loading=false;render();msg(message);
 }catch(err){if(e===epoch&&visible()){state=null;blank();msg('Não foi possível consultar: '+(err.message||'Erro de conexão'),true);}}
 finally{if(e===epoch){loading=false;for(const id of ['nfAtualizar','nfFiltroPeriodo','nfTaxaSalvar','nfCaixaSalvar'])$(id).disabled=saving;}}
}
async function operate(action,body){
 if(!visible()||!can(true)||saving||loading||!state)return;
 const e=epoch,id=owner;saving=true;renderContas();renderIndicacoes();renderExtrato();msg('Salvando…');
 let ok=false;
 try{
  if(!id||await session()!==id||e!==epoch||!visible())return;
  await rpc('nerocar_fin_admin_operar',{p_acao:action,p_dados:body});
  if(e!==epoch||!visible()||await session()!==id)return;
  ok=true;if(action==='caixa'){$('nfCaixaDescricao').value='';$('nfCaixaValor').value='';retry=null;}
 }catch(err){if(e===epoch&&visible())msg(err.message||'Operação não confirmada. Atualize antes de tentar novamente.',true);}
 finally{if(e===epoch){saving=false;renderContas();renderIndicacoes();renderExtrato();}}
 if(ok&&e===epoch&&visible())load('Operação registrada com sucesso.');
}
function switchTab(v){tab=v;for(const name of ['taxas','indicacoes','caixa']){$('nfTab'+name).hidden=name!==tab;const b=$('nfNav'+name);b.setAttribute('aria-pressed',String(name===tab));}}
window.nerocarFinanceiroAbrir=()=>{clear();const t=day();$('nfInicio').value=shift(t,-6);$('nfFim').value=t;$('nfInicio').max=t;$('nfFim').max=t;$('nfCaixaDia').value=t;$('nfBusca').value='';$('nfFiltro').value='todos';switchTab('taxas');load();};
window.nerocarFinanceiroFechar=clear;
$('nfAtualizar').onclick=()=>load();
$('nfPeriodo').onsubmit=e=>{e.preventDefault();load();};
for(const name of ['taxas','indicacoes','caixa'])$('nfNav'+name).onclick=()=>switchTab(name);
$('nfBusca').oninput=renderContas;$('nfFiltro').onchange=renderContas;
$('nfTaxaForm').onsubmit=e=>{e.preventDefault();const value=positive($('nfTaxaValor').value);if(value===null){msg('Informe um valor semanal válido.',true);return;}if(!confirm('Alterar a taxa semanal para '+brl(value)+' nos vencimentos a partir de amanhã? Parcelas vencidas mantêm seus valores.'))return;operate('valor',{valor:value});};
$('nfCaixaForm').onsubmit=e=>{e.preventDefault();const value=positive($('nfCaixaValor').value),desc=$('nfCaixaDescricao').value.trim(),d=$('nfCaixaDia').value,type=$('nfCaixaTipo').value;if(value===null||!desc||!d){msg('Informe data, descrição e valor da movimentação.',true);return;}const key=JSON.stringify([d,type,desc,value]);if(!retry||retry.key!==key)retry={key,id:uuid()};operate('caixa',{id:retry.id,dia:d,tipo:type,descricao:desc,valor:value});};
db.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'||owner&&s?.user?.id!==owner){clear();}});
new MutationObserver(()=>{if(!visible()&&(state||loading||saving))clear();}).observe($('painel'),{attributes:true,attributeFilter:['class']});
})();
