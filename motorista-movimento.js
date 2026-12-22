/* Nerocar: mural operacional horizontal para motoristas oficiais. */
(()=>{
'use strict';
const $=id=>document.getElementById(id),panel=$('nrMovimento'),track=$('nrMovTrack');
if(!panel||!track||typeof db==='undefined')return;
const prev=$('nrMovAnterior'),next=$('nrMovProximo'),status=$('nrMovStatus'),counter=$('nrMovContador');
const labels={em_corrida:'Em corrida',chamada:'Aguardando aceite',proximo:'Próximo da fila',fila:'Na fila',finalizada:'Corrida concluída'};
const hours=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
const dayFmt=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit'});
const dateFmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
let loading=false,generation=0,owner=null,cards=[],signature='',activeIndex=0,lastGood=0;
const official=!!$('conta');
const hiddenAccount=()=>official?$('conta').classList.contains('hidden'):$('perfil').hidden||$('painelReserva').hidden;
const collapsible=panel.tagName==='DETAILS';
const visible=()=>!panel.hidden&&(!collapsible||panel.open)&&!hiddenAccount()&&!document.hidden&&(official?(!document.body.classList.contains('modo-corrida')&&$('nrRepReceber').classList.contains('hidden')):$('corrida').hidden);
const txt=(e,v)=>{const s=String(v);if(e.textContent!==s)e.textContent=s;};
const e=(tag,cls,content)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(content!=null)node.textContent=String(content);return node;};
const mode=c=>c.modalidade==='moto'?'Moto':c.modalidade==='carro'?'Carro':'';
function when(raw,source){
 const d=new Date(raw);if(!raw||Number.isNaN(d.getTime()))return 'Horário indisponível';
 const label=dateFmt.format(d)===dateFmt.format(new Date())?'Hoje':dayFmt.format(d);
 return (source==='solicitacao'?'Solicitada · ':'')+label+' às '+hours.format(d);
}
function meta(c){
 const m=mode(c),channel=c.origem==='repasse'?'Repasse':'Aplicativo';
 if(c.tipo==='proximo')return ['1º na fila',m].filter(Boolean).join(' · ');
 if(c.tipo==='fila')return [(Number(c.posicao)||0)+'º na fila',m].filter(Boolean).join(' · ');
 return [channel,m].filter(Boolean).join(' · ');
}
function build(c){
 const card=e('article','nr-mov-card');card.dataset.kind=c.tipo;card.dataset.key=c.chave;
 const head=e('div','nr-mov-top');const chip=e('span','nr-mov-badge',labels[c.tipo]);const dot=e('span','nr-mov-dot');dot.setAttribute('aria-hidden','true');chip.prepend(dot);head.append(chip);
 if(c.eu)head.append(e('span','nr-mov-you','Você'));
 const body=e('div','nr-mov-body');const emblem=e('div','nr-mov-emblem',c.tipo==='proximo'||c.tipo==='fila'?String(c.posicao)+'º':c.tipo==='em_corrida'?'↗':c.tipo==='chamada'?'…':'✓');emblem.setAttribute('aria-hidden','true');
 const main=e('div','nr-mov-text');const name=e('h3','nr-mov-name',c.nome||'Motorista');main.append(name,e('p','nr-mov-detail',meta(c)));if(c.tipo==='finalizada')main.append(e('p','nr-mov-time',when(c.hora,c.fonte_hora)));
 body.append(emblem,main);card.append(head,body);return card;
}
function indexFromScroll(){
 if(!track.children.length||!cards.length)return 0;
 const left=track.scrollLeft,base=track.children[0].offsetLeft;
 let idx=0,best=Infinity;
 for(let i=0;i<track.children.length;i++){const delta=Math.abs(track.children[i].offsetLeft-base-left);if(delta<best){best=delta;idx=i;}}
 if(track.scrollWidth-track.clientWidth-left<=3&&track.scrollWidth>track.clientWidth+3)idx=cards.length-1;
 return idx;
}
function controls(){
 activeIndex=Math.min(Math.max(activeIndex,0),Math.max(0,cards.length-1));
 prev.disabled=cards.length<2||activeIndex<=0;next.disabled=cards.length<2||activeIndex>=cards.length-1;
 txt(counter,cards.length?(activeIndex+1)+' / '+cards.length:'—');
}
function scrollTo(idx,smooth){
 if(!cards.length||!track.children[idx])return;
 activeIndex=Math.min(Math.max(idx,0),cards.length-1);
 const target=track.children[activeIndex].offsetLeft-track.children[0].offsetLeft;
 if(typeof track.scrollTo==='function')track.scrollTo({left:target,behavior:smooth?'smooth':'auto'});else track.scrollLeft=target;
 controls();
}
function setStatus(t,kind){txt(status,t);status.dataset.state=kind;}
function clear(){
 generation++;owner=null;loading=false;cards=[];signature='';activeIndex=0;lastGood=0;track.replaceChildren();txt($('nrMovResumo'),'Consultando movimento…');setStatus('Atualizando','loading');controls();
}
function reset(){clear();if(visible())load();}
function render(result){
 const list=(Array.isArray(result.cards)?result.cards:[]).filter(c=>c&&Object.prototype.hasOwnProperty.call(labels,c.tipo)&&typeof c.chave==='string');
 const counts=[];
 counts.push(Number(result.em_corrida||0)+' em corrida');
 counts.push(Number(result.na_fila||0)+' na fila');
 if(Number(result.chamadas||0)>0)counts.push(Number(result.chamadas)+' aguardando aceite');
 txt($('nrMovResumo'),counts.join(' · '));
 const now=new Date(result.atualizado_em);setStatus(Number.isNaN(now.getTime())?'Atualizado':'Atualizado '+hours.format(now),'ok');lastGood=Date.now();
 const newSig=JSON.stringify(list);
 if(signature===newSig){controls();return;}
 const old=cards[activeIndex]?.chave;const oldIdx=activeIndex;signature=newSig;cards=list;track.replaceChildren();
 if(!cards.length){const empty=e('div','nr-mov-empty');empty.append(e('strong',null,'Nenhuma movimentação agora'),e('span',null,'As corridas e a fila aparecerão aqui automaticamente.'));track.append(empty);activeIndex=0;controls();return;}
 for(const c of cards)track.append(build(c));
 const match=old?cards.findIndex(c=>c.chave===old):-1;
 scrollTo(match>=0?match:Math.min(oldIdx,cards.length-1),false);
}
async function session(){const {data,error}=await db.auth.getSession();if(error)throw error;return data?.session?.user?.id||null;}
async function load(){
 if(loading||!visible())return;
 const v=generation;loading=true;
 try{
  const id=await session();if(!id||v!==generation||!visible())return;
  if(owner&&owner!==id){reset();return;}owner=id;
  const {data,error}=await db.rpc(official?'nerocar_movimento_motoristas':'nerocar_movimento_reservas');
  if(error)throw error;if(!data?.success)throw Error('Consulta indisponível');
  if(v!==generation||!visible()||await session()!==id)return;
  render(data);
 }catch(err){
  if(v!==generation||!visible())return;
  if(!lastGood){setStatus('Indisponível','error');txt($('nrMovResumo'),'Não foi possível consultar agora.');track.replaceChildren(e('div','nr-mov-empty','Tentaremos atualizar novamente.'));}
  else setStatus('Desatualizado','error');
 }finally{if(v===generation)loading=false;}
}
prev.onclick=()=>scrollTo(activeIndex-1,true);next.onclick=()=>scrollTo(activeIndex+1,true);
track.addEventListener('scroll',()=>{activeIndex=indexFromScroll();controls();},{passive:true});
track.addEventListener('keydown',event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();scrollTo(activeIndex+(event.key==='ArrowRight'?1:-1),true);}});
if(collapsible)panel.addEventListener('toggle',()=>{if(panel.open){if(visible())load();}else clear();});
const guard=new MutationObserver(()=>{if(panel.hidden||hiddenAccount()){if(collapsible&&panel.open)panel.open=false;if(owner||lastGood||cards.length)clear();return;}if(visible()&&(!lastGood||Date.now()-lastGood>15000))load();});
for(const node of (official?[panel,$('conta'),document.body,$('nrRepReceber')]:[panel,$('perfil'),$('painelReserva'),$('corrida')]))guard.observe(node,{attributes:true,attributeFilter:['class','hidden']});
db.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'||owner&&s?.user?.id!==owner)clear();});
document.addEventListener('visibilitychange',()=>{if(visible())load();});
setInterval(()=>{if(visible())load();},15000);controls();if(visible())load();
})();
