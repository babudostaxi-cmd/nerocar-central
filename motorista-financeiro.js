/* Nerocar — taxa semanal e convite de motorista oficial. */
(()=>{
'use strict';
const $=id=>document.getElementById(id),panel=$('nrFinPainel'),fee=$('nrAtalhoTaxa'),invite=$('nrAtalhoIndicar');
if(!panel||!fee||!invite||typeof db==='undefined')return;
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const brl=n=>money.format(Number(n||0)),dt=s=>String(s||'').split('-').reverse().join('/');
const text=(id,v)=>{$(id).textContent=String(v);};
let owner=null,epoch=0,loading=false,tab='taxa';
const active=()=>!$('conta').classList.contains('hidden')&&!document.body.classList.contains('modo-corrida')&&$('nrRepReceber').classList.contains('hidden')&&!fee.hidden;
function switchTab(t){tab=t;$('nrFinTaxa').hidden=t!=='taxa';$('nrFinIndicar').hidden=t!=='indicar';$('nrFinNavTaxa').setAttribute('aria-pressed',String(t==='taxa'));$('nrFinNavIndicar').setAttribute('aria-pressed',String(t==='indicar'));}
function clear(){text('nrFinEstado','Consultando…');text('nrFinVencimento','—');text('nrFinValor','—');text('nrFinAtraso','');text('nrFinCodigo','—');$('nrFinLink').value='';text('nrFinIndicacoes','—');$('nrFinHistorico').replaceChildren();text('nrFinMsg','');$('nrFinCompartilhar').disabled=true;$('nrFinCopiar').disabled=true;}
function close(focus=false){if(panel.hidden)return;panel.hidden=true;epoch++;loading=false;owner=null;clear();document.body.classList.remove('nr-fin-aberto');fee.setAttribute('aria-expanded','false');invite.setAttribute('aria-expanded','false');if(focus&&active())(tab==='taxa'?fee:invite).focus();}
function render(data){
 if(!data.autorizado||!data.conta){text('nrFinEstado','Conta financeira indisponível.');text('nrFinMsg','Fale com a administração.');return;}
 const c=data.conta,isLate=c.bloqueado===true;
 text('nrFinEstado',isLate?'🔴 Taxa vencida':'🟢 Taxa em dia');$('nrFinEstado').dataset.late=String(isLate);
 text('nrFinVencimento',dt(c.proximo_vencimento));text('nrFinValor',brl(c.valor_semana));
 text('nrFinAtraso',isLate?c.parcelas_vencidas+' semana(s) vencida(s) · '+brl(c.valor_vencido)+'. Fale com a administração para regularizar.':'O pagamento é registrado pela administração após receber a taxa.');
 const code=String(c.codigo||'');text('nrFinCodigo',code);const link=new URL('motorista.html',location.href);link.search='';link.hash='';link.searchParams.set('indicacao',code);$('nrFinLink').value=link.href;$('nrFinCompartilhar').disabled=!code;$('nrFinCopiar').disabled=!code;
 const i=data.indicacoes||{};text('nrFinIndicacoes',(i.total||0)+' indicações · '+(i.aprovadas||0)+' aprovadas · '+(i.bonificadas||0)+' semanas grátis');
 const list=$('nrFinHistorico');list.replaceChildren();
 for(const r of data.historico||[]){const row=document.createElement('div');row.className='nr-fin-row';const label=document.createElement('span');label.textContent=(r.tipo==='bonificacao'?'Semana grátis':'Pagamento')+' · '+dt(r.vencimento)+(r.estornado_em?' · Estornado':'');const value=document.createElement('strong');value.textContent=r.tipo==='bonificacao'?'Isenção '+brl(r.valor_nominal):brl(r.valor_pago);row.append(label,value);list.append(row);}
 if(!list.children.length){const p=document.createElement('p');p.className='small';p.textContent='Nenhum pagamento ou bonificação registrado.';list.append(p);}
 text('nrFinMsg','');
}
async function session(){const {data,error}=await db.auth.getSession();if(error)throw error;return data?.session?.user?.id||null;}
async function load(){
 if(panel.hidden||!active()||loading)return;const e=epoch;loading=true;text('nrFinMsg','Consultando…');
 try{const id=await session();if(!id||e!==epoch||panel.hidden||!active())return;owner=id;
  const {data,error}=await db.rpc('nerocar_fin_meu');if(error)throw error;if(!data?.success)throw Error('Consulta indisponível');
  if(e!==epoch||panel.hidden||!active()||await session()!==id)return;render(data);
 }catch(err){if(e===epoch&&!panel.hidden)text('nrFinMsg','Não foi possível consultar. Toque em Atualizar.');}
 finally{if(e===epoch)loading=false;}
}
function open(t){if(!active()||!panel.hidden)return;panel.hidden=false;epoch++;clear();switchTab(t);document.body.classList.add('nr-fin-aberto');fee.setAttribute('aria-expanded',String(t==='taxa'));invite.setAttribute('aria-expanded',String(t==='indicar'));$('nrFinVoltar').focus();load();}
fee.onclick=()=>open('taxa');invite.onclick=()=>open('indicar');$('nrFinVoltar').onclick=()=>close(true);$('nrFinAtualizar').onclick=load;$('nrFinNavTaxa').onclick=()=>switchTab('taxa');$('nrFinNavIndicar').onclick=()=>switchTab('indicar');
async function copy(){const v=$('nrFinLink').value;if(!v)return;try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(v);text('nrFinMsg','Link copiado!');return;}}catch(e){}$('nrFinLink').focus();$('nrFinLink').select();let ok=false;try{ok=document.execCommand('copy');}catch(e){}text('nrFinMsg',ok?'Link copiado!':'Selecione e copie o link acima.');}
$('nrFinCopiar').onclick=copy;$('nrFinCompartilhar').onclick=async()=>{const link=$('nrFinLink').value;if(!link)return;if(navigator.share){try{await navigator.share({title:'Nerocar — Seja motorista',text:'Venha trabalhar com a Nerocar. Use meu código de indicação: '+$('nrFinCodigo').textContent,url:link});return;}catch(e){if(e?.name==='AbortError')return;}}copy();};
const guard=new MutationObserver(()=>{if(!panel.hidden&&!active())close();});for(const x of [$('conta'),document.body,$('nrRepReceber'),fee])guard.observe(x,{attributes:true,attributeFilter:['class','hidden']});
db.auth.onAuthStateChange((event,s)=>{if(!panel.hidden&&(event==='SIGNED_OUT'||owner&&s?.user?.id!==owner))close();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)close(true);});document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!panel.hidden)load();});
// Link de indicação: apenas preenche o código no cadastro oficial, sem conceder privilégios.
try{const code=(new URL(location.href).searchParams.get('indicacao')||'').trim().toUpperCase();if(/^[A-F0-9]{12}$/.test(code)){$('nrCodigoIndicacao').value=code;if(!$('acesso').classList.contains('hidden')){if(typeof abrirCadastroMotorista==='function')abrirCadastroMotorista();else $('cadastroMotorista').classList.remove('hidden');}}}catch(e){}
})();
