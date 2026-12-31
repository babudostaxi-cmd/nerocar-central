(()=>{
'use strict';
const entry=document.getElementById('nrBloqueiosAbrir');if(!entry)return;
const role=entry.dataset.role,isDriver=role==='driver';
const single=isDriver?'passageiro':'motorista';
const uid=()=>isDriver?motoristaCompartilha?.user_id:usuarioAtual?.id;
const modal=document.createElement('dialog');modal.id='nrBloqueiosDialog';modal.setAttribute('aria-labelledby','nrBloqueiosTitulo');
modal.innerHTML='<header><div><small>NEROCAR · PRIVACIDADE</small><h2 id="nrBloqueiosTitulo">'+(isDriver?'Passageiros':'Motoristas')+' bloqueados</h2></div><button type="button" id="nrBloqueiosFechar" aria-label="Fechar">✕</button></header><p>Veja quem você bloqueou. Para voltar a receber corridas com essa pessoa, toque em Desbloquear.</p><p id="nrBloqueiosStatus" role="status"></p><div id="nrBloqueiosLista"></div>';
document.body.append(modal);
const list=modal.querySelector('#nrBloqueiosLista'),status=modal.querySelector('#nrBloqueiosStatus');
let generation=0,busy=null;
function close(){modal.close()}
modal.querySelector('#nrBloqueiosFechar').onclick=close;
modal.addEventListener('close',()=>{generation++;list.replaceChildren();status.textContent='';busy=null});
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}});
async function rpc(action,ride=null){const {data,error}=await db.rpc('nerocar_bloqueios_pessoais',{p_role:role,p_action:action,p_ride:ride});if(error||!data?.ok)throw Error(data?.message||'Não foi possível concluir. Tente novamente.');return data;}
async function render(){
 const epoch=++generation,account=uid();list.replaceChildren();status.textContent='Carregando…';
 const current=()=>epoch===generation&&modal.open&&uid()===account;
 try{const data=await rpc('list');if(!current())return;
 const items=Array.isArray(data.items)?data.items.filter(x=>x.blocked===true):[];status.textContent=items.length?'':'Você não bloqueou nenhum '+single+'.';
 for(const item of items){
 const row=document.createElement('div');row.className='nr-block-row';const name=document.createElement('strong');name.textContent=item.name;const button=document.createElement('button');button.type='button';button.className='nr-unblock';button.textContent='Desbloquear';button.onclick=async()=>{
  if(busy||!current())return;
  if(button.dataset.confirm!=='1'){button.dataset.confirm='1';button.textContent='Confirmar desbloqueio';return;}
  const op={};busy=op;button.disabled=true;
  try{await rpc('unblock',item.ride);if(modal.open&&uid()===account)await render();}
  catch(e){if(current()){status.textContent=e.message;button.disabled=false}}
  finally{if(busy===op)busy=null}
 };row.append(name,button);list.append(row)}
 }catch(e){if(current())status.textContent=e.message}
}
entry.onclick=()=>{const drawer=document.getElementById('nrHomeDrawer');if(drawer?.open)drawer.close();if(!modal.open)modal.showModal();render()};

// A ação de bloquear é oferecida exclusivamente pela avaliação de uma corrida concluída.
const skip=document.getElementById(isDriver?'btnPularAvaliacaoPassageiro':'nrPular');
if(!skip)return;
const section=document.createElement('section');section.id='nrBloqueioAvaliacao';section.hidden=true;
section.innerHTML='<button type="button" id="nrBloqueioAvaliarAbrir">Bloquear este '+single+'</button><p id="nrBloqueioAvaliarMensagem" role="status" hidden></p><button type="button" id="nrBloqueioAvaliarCancelar" hidden>Cancelar bloqueio</button>';
skip.before(section);
const block=section.querySelector('#nrBloqueioAvaliarAbrir'),cancel=section.querySelector('#nrBloqueioAvaliarCancelar'),message=section.querySelector('#nrBloqueioAvaliarMensagem');
let context=null,phase='idle';
function valid(c=context){return !!c&&window.nrBloqueioContextoAvaliacao===c&&context===c&&uid()===c.uid;}
function reset(){phase='idle';block.disabled=false;block.textContent='Bloquear este '+single;message.hidden=true;message.textContent='';cancel.hidden=true;}
window.nrBloqueioPrepararAvaliacao=()=>{
 const c=window.nrBloqueioContextoAvaliacao;
 if(c===context&&valid())return;
 context=c?.id&&c?.uid===uid()?c:null;
 reset();section.hidden=!context;
};
cancel.onclick=()=>{if(valid()&&phase==='confirm')reset()};
block.onclick=async()=>{
 if(!valid()||phase==='busy'||phase==='done')return;
 if(phase==='idle'){
  phase='confirm';block.textContent='Confirmar bloqueio';message.textContent='Vocês não serão mais combinados em novas corridas. Você poderá desbloquear essa pessoa no menu.';message.hidden=false;cancel.hidden=false;return;
 }
 const chosen=context;phase='busy';block.disabled=true;cancel.hidden=true;block.textContent='Bloqueando…';
 try{
  await rpc('block',chosen.id);
  if(!valid(chosen))return;
  phase='done';block.textContent=isDriver?'Passageiro bloqueado ✓':'Motorista bloqueado ✓';message.textContent='Bloqueio registrado. Vocês não serão mais combinados em novas corridas.';message.hidden=false;
 }catch(e){if(valid(chosen)){phase='confirm';block.disabled=false;block.textContent='Confirmar bloqueio';message.textContent=e.message;message.hidden=false;cancel.hidden=false;}}
};
window.nrBloqueioPrepararAvaliacao();
})();