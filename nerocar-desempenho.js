(()=>{
"use strict";
const $=id=>document.getElementById(id);
const button=$("nrDesempenhoAtalho"), dialog=$("nrDesempenhoDialog"), body=$("nrDesempenhoConteudo");
if(!button||!dialog||!body)return;
let uid=null, data=null, status=null, last=0, running=false, ctx=0;
const vistos=new Set();
const names={TA:"Taxa de aceitação",TF:"Taxa de finalização"};
const phases={amostra:"Em avaliação",regular:"Regular",aviso:"Atenção",bloqueio:"Bloqueio temporário",exclusao:"Bloqueio definitivo"};
const level={amostra:0,regular:0,aviso:1,bloqueio:2,exclusao:3};
const fmt=n=>n==null?"—":Number(n).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%";
const date=v=>v?new Date(v).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}):"";
const make=(tag,cls,val)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(val!=null)e.textContent=val;return e;};
function render(){
 if(!data){button.hidden=true;return;}
 const active=["TA","TF"].filter(k=>data[k]?.ativo);
 if(!active.length){button.hidden=true;return;}
 button.hidden=false;
 button.dataset.level=String(Math.max(...active.map(k=>level[data[k].fase]||0)));
 const mini=$("nrDesempenhoMini");mini.replaceChildren();
 for(const k of active){
  const metric=data[k],row=make("span","nr-dp-mini-row");
  row.dataset.level=String(level[metric.fase]||0);row.dataset.fase=metric.fase;
  row.append(make("span","nr-dp-mini-key",k),make("strong","nr-dp-mini-value",fmt(metric.taxa)));
  mini.append(row);
 }
 button.setAttribute("aria-label","Consultar desempenho: "+active.map(k=>names[k]+" "+fmt(data[k].taxa)+", "+(phases[data[k].fase]||"Em avaliação")).join("; "));
 body.replaceChildren();
 for(const k of active){
  const m=data[k], phase=m.fase, total=Number(m.total)||0, positive=Number(m.positivas)||0;
  const card=make("section","nr-dp-card");card.dataset.level=String(level[phase]||0);
  const header=make("div","nr-dp-header");
  const name=make("span","nr-dp-name",names[k]+" ("+k+")");
  header.append(name,make("strong","nr-dp-rate",fmt(m.taxa)));card.append(header);
  const pill=make("span","nr-dp-pill",phases[phase]||"Em avaliação");card.append(pill);
  const track=make("div","nr-dp-track"), progress=make("div","nr-dp-progress");
  progress.style.width=Math.max(0,Math.min(100,Number(m.taxa)||0))+"%";track.append(progress);track.setAttribute("aria-hidden","true");card.append(track);
  card.append(make("p","nr-dp-caption",k==="TA"?positive+" de "+total+" ofertas válidas aceitas · últimas 20":positive+" de "+total+" corridas encerradas finalizadas · mês atual"));
  let msg="";
  if(phase==="amostra")msg="A avaliação começa após "+m.minimo+" "+(k==="TA"?"ofertas válidas.":"corridas aceitas e encerradas.");
  else if(phase==="aviso")msg=k==="TA"?"Sua aceitação está abaixo de 80%. Aceite mais das ofertas válidas para evitar bloqueio.":"Sua finalização está abaixo de 90%. Conclua as corridas aceitas para evitar bloqueio.";
  else if(phase==="bloqueio")msg="Novas corridas bloqueadas até "+date(m.bloqueado_ate)+". Após esse horário, você terá uma nova oportunidade de recuperação.";
  else if(phase==="exclusao")msg=k==="TA"?"Terceira ocorrência crítica. Seu acesso a novas corridas foi encerrado.":"Taxa de finalização abaixo de 70%. Seu acesso a novas corridas foi encerrado.";
  else msg=k==="TA"?"Sua aceitação está dentro do esperado.":"Sua taxa de finalização está dentro do esperado.";
  card.append(make("p","nr-dp-message",msg));
  if(k==="TA")card.append(make("p","nr-dp-caption","Ocorrências críticas: "+(Number(m.criticas)||0)+" de 3."));
  if(phase==="exclusao")card.append(make("p","nr-dp-caption","Entre em contato com a administração. Seu histórico permanece disponível."));
  if(k==="TA")card.append(make("p","nr-dp-rule","Abaixo de 80%: aviso. Abaixo de 70%: 24h no 1º bloqueio, 48h no 2º e exclusão no 3º."));
  else card.append(make("p","nr-dp-rule","Abaixo de 90%: aviso. Abaixo de 80%: 24h. Abaixo de 70%: bloqueio definitivo. Cancelamentos do passageiro ou remetente não contam."));
  body.append(card);
 }
}
function show(){if(dialog.open)return true;try{dialog.showModal();return true;}catch(e){return false;}}
function alertNew(){
 if(!data||status==="busy"||document.visibilityState==="hidden"||document.body.classList.contains("nr-startup-loading")||document.querySelector("dialog[open]")||$("conta")?.classList.contains("hidden"))return;
 const events=["TA","TF"].filter(k=>data[k]?.ativo&&level[data[k].fase]>0&&data[k].evento?.id!=null).map(k=>({key:"nr-desempenho:"+uid+":"+k+":"+data[k].evento.id,k}));
 const unseen=events.filter(({key})=>{try{return !vistos.has(key)&&localStorage.getItem(key)!=="1";}catch(_){return !vistos.has(key);}});
 if(!unseen.length||!show())return;
 for(const {key} of unseen){vistos.add(key);try{localStorage.setItem(key,"1");}catch(_){}}
}
button.addEventListener("click",()=>{render();show();});
$("nrDesempenhoFechar").addEventListener("click",()=>dialog.close());
dialog.addEventListener("click",e=>{if(e.target===dialog){const rect=dialog.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close();}});
function reset(){ctx++;uid=null;data=null;status=null;last=0;running=false;button.hidden=true;if(dialog.open)dialog.close();body.replaceChildren();}
window.nrDesempenhoLimpar=reset;
window.nrDesempenhoAtualizar=async(client,nextUid,nextStatus)=>{
 if(!nextUid||["pending","rejected"].includes(nextStatus)){reset();return;}
 if(nextUid!==uid){reset();uid=nextUid;}
 const prior=status;status=nextStatus;
 if(running||Date.now()-last<15000&&prior===nextStatus){alertNew();return;}
 const current=ctx;running=true;
 try{
  const result=await client.rpc("nerocar_meu_desempenho");
  if(ctx!==current)return;
  if(result.error){console.warn("Desempenho:",result.error.message);return;}
  data=result.data;last=Date.now();render();alertNew();
 }catch(e){console.warn("Desempenho:",e.message);}finally{if(ctx===current)running=false;}
};
})();