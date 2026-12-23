(()=>{
'use strict';
const entry=document.getElementById('nrBloqueiosAbrir');if(!entry)return;
const role=entry.dataset.role,noun=role==='driver'?'passageiros':'motoristas';
const modal=document.createElement('dialog');modal.id='nrBloqueiosDialog';modal.setAttribute('aria-labelledby','nrBloqueiosTitulo');
modal.innerHTML='<header><div><small>NEROCAR · PRIVACIDADE</small><h2 id="nrBloqueiosTitulo">Preferências de viagens</h2></div><button type="button" id="nrBloqueiosFechar" aria-label="Fechar">✕</button></header><p>Bloqueie uma pessoa com quem já fez uma corrida. Vocês não serão mais combinados em novas viagens enquanto o bloqueio estiver ativo.</p><p id="nrBloqueiosStatus" role="status"></p><div id="nrBloqueiosLista"></div>';
document.body.append(modal);
const list=modal.querySelector('#nrBloqueiosLista'),status=modal.querySelector('#nrBloqueiosStatus');
let generation=0,busy=false;
function close(){modal.close()}
modal.querySelector('#nrBloqueiosFechar').onclick=close;
modal.addEventListener('close',()=>{generation++;list.replaceChildren();status.textContent='';busy=false});
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}});
async function rpc(action,ride=null){const {data,error}=await db.rpc('nerocar_bloqueios_pessoais',{p_role:role,p_action:action,p_ride:ride});if(error||!data?.ok)throw Error(data?.message||'Não foi possível concluir. Tente novamente.');return data;}
async function render(){
 const epoch=++generation;list.replaceChildren();status.textContent='Carregando…';
 try{const data=await rpc('list');if(epoch!==generation||!modal.open)return;
 const items=Array.isArray(data.items)?data.items:[];status.textContent=items.length?'':'Nenhum '+noun+' de corridas concluídas disponível.';
 if(!items.length)return;
 for(const [blocked,title] of [[true,'Bloqueados por você'],[false,'Corridas anteriores']]){
 const rows=items.filter(x=>x.blocked===blocked);if(!rows.length)continue;
 const h=document.createElement('h3');h.textContent=title;list.append(h);
 for(const item of rows){const row=document.createElement('div');row.className='nr-block-row';const name=document.createElement('strong');name.textContent=item.name;const button=document.createElement('button');button.type='button';button.className=blocked?'nr-unblock':'nr-block';button.textContent=blocked?'Desbloquear':'Bloquear';button.onclick=async()=>{
  if(busy)return;
  if(button.dataset.confirm!=='1'){button.dataset.confirm='1';button.textContent=blocked?'Confirmar desbloqueio':'Confirmar bloqueio';return;}
  busy=true;button.disabled=true;
  try{await rpc(blocked?'unblock':'block',item.ride);if(epoch===generation&&modal.open)await render();}
  catch(e){if(epoch===generation&&modal.open){status.textContent=e.message;button.disabled=false}}
  finally{if(modal.open)busy=false}
 };row.append(name,button);list.append(row)}
 }
 }catch(e){if(epoch===generation&&modal.open)status.textContent=e.message}
}
entry.onclick=()=>{const drawer=document.getElementById('nrHomeDrawer');if(drawer?.open)drawer.close();if(!modal.open)modal.showModal();render()};
})();
