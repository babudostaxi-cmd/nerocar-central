'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {tier,nextCelebration}=require('./nerocar-baus.js');
const cases=[[0,'novato'],[9,'novato'],[10,'junior'],[49,'junior'],[50,'platina'],[79,'platina'],[80,'bronze'],[99,'bronze'],[100,'prata'],[149,'prata'],[150,'ouro'],[249,'ouro'],[250,'ouro'],[299,'ouro'],[300,'rei'],[500,'rei']];
for(const [n,id] of cases)assert.equal(tier(n).id,id);
const observations={current_count:151,current_month:'2026-12-01',profile_level:'bronze',profile_month:'2026-11-01'};
assert.equal(nextCelebration(observations,()=>0).tier.id,'ouro');
assert.equal(nextCelebration(observations,m=>m==='2026-12-01'?150:80),null);
assert.equal(nextCelebration({...observations,current_count:99},m=>m==='2026-12-01'?150:80),null);
assert.equal(nextCelebration({...observations,current_count:299},m=>m==='2026-12-01'?150:80),null);
assert.equal(nextCelebration({...observations,current_count:300},m=>m==='2026-12-01'?150:80).tier.id,'rei');
assert.equal(nextCelebration({...observations,current_count:9},m=>m==='2026-12-01'?0:0).closed,true);
assert.equal(nextCelebration({current_count:9,current_month:'2027-01-01',profile_level:'novato'},()=>0),null);
assert.equal(nextCelebration({current_count:10,current_month:'2027-01-01',profile_level:'novato'},()=>0).tier.id,'junior');
const observers=[];
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.parent=null;this.className='';this.attributes={};this.listeners={};this.style={setProperty(){}};this._text='';this.hidden=false;this.open=false;this.classList={contains:x=>this.className.split(' ').includes(x),add:x=>{this.className+=' '+x;for(const o of observers)if(o.target===this)o.fn();},remove:x=>{this.className=this.className.split(' ').filter(v=>v!==x).join(' ');}};}
  set textContent(t){this.replaceChildren();this._text=String(t);}
  get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
  append(...nodes){for(const n of nodes){n.remove();this.children.push(n);n.parent=this;}}
  after(node){node.remove();this.parent.children.splice(this.parent.children.indexOf(this)+1,0,node);node.parent=this.parent;}
  remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}}
  replaceChildren(...nodes){for(const n of this.children)n.parent=null;this.children=[];this._text='';this.append(...nodes);}
  setAttribute(k,v){this.attributes[k]=v;}
  getAttribute(k){return this.attributes[k]??null;}
  addEventListener(k,v){this.listeners[k]=v;}
  focus(){}
  showModal(){this.open=true;}
  close(){this.open=false;this.listeners.close?.();}
  contains(node){return this===node||this.children.some(c=>c.contains(node));}
  querySelector(sel){for(const c of this.children){if(sel[0]==='#'&&c.id===sel.slice(1)||sel[0]==='.'&&c.classList.contains(sel.slice(1)))return c;const nested=c.querySelector(sel);if(nested)return nested;}return null;}
}
const root=new Element('body');function add(parent,tag,id,cls){const e=new Element(tag);e.id=id||'';e.className=cls||'';parent.append(e);return e;}
const conta=add(root,'section','conta'),drawer=add(conta,'dialog','nrDriverDrawer'),profile=add(drawer,'details','','nr-profile-compact');add(profile,'p','veiculoMotorista');add(conta,'div','','nr-home-queue');add(root,'div','nrHomeDrawer');const dados=add(root,'div','dadosMotorista');add(dados,'div','','nr-driver-identity');
const document={body:root,hidden:false,createElement:t=>new Element(t),getElementById:id=>root.querySelector('#'+id),querySelector:sel=>sel==='dialog[open]'&&drawer.open?drawer:null,addEventListener:()=>{}};
const persisted=new Map(),timers=[];let clock=Date.now();
class TestDate extends Date{static now(){return clock;}}
const window={localStorage:{getItem:k=>persisted.get(k)??null,setItem:(k,v)=>persisted.set(k,v)}};
const context={window,document,MutationObserver:class{constructor(fn){this.fn=fn;observers.push(this);}observe(target){this.target=target;}},Intl,Date:TestDate,setInterval:(fn,ms)=>{timers.push({fn,ms});},console};
vm.runInNewContext(fs.readFileSync(require.resolve('./nerocar-baus.js'),'utf8'),context);
let account={user_id:'u',approved:true};const db={rpc:async name=>({data:name==='nerocar_baus_motorista'?{current_count:151,current_level:'ouro',profile_level:'bronze',king:true,current_month:'2026-12-01',profile_month:'2026-11-01',history:[{month:'2026-11-01',count:85,level:'bronze'}],ranking:[{name:'Adryan',count:151,level:'ouro',me:true}]}:{profile_level:'bronze',king:true,profile_month:'2026-11-01'}})};
(async()=>{window.NerocarBaus.initDriver({db,getAccount:()=>account});await new Promise(resolve=>setImmediate(resolve));const panel=document.getElementById('nrBauRanking');const launch=document.getElementById('nrBauRankingAbrir');assert.equal(launch.parent,drawer);assert.equal(panel.parent,drawer);assert.equal(panel.hidden,true);
const toast=()=>document.getElementById('nrBauCelebration'),tick=()=>timers.find(t=>t.ms===1000).fn();
assert.match(toast().textContent,/Parabéns, motorista!/);assert.match(toast().textContent,/Nerocar Ouro/);
assert.equal(persisted.get('nr_bau_celebrado_v1:u:2026-12-01'),'150');
tick();assert.ok(toast());clock+=7000;tick();assert.equal(toast(),null);
clock+=6000;root.classList.add('modo-corrida');tick();assert.equal(toast(),null);root.classList.remove('modo-corrida');
tick();assert.match(toast().textContent,/Nerocar Bronze/);assert.match(toast().textContent,/Baú conquistado/);
assert.equal(persisted.get('nr_bau_celebrado_v1:u:2026-11-01'),'80');
clock+=13000;tick();tick();assert.equal(toast(),null);

drawer.open=true;drawer.scrollTop=77;launch.listeners.click();assert.equal(panel.hidden,false);assert.equal(drawer.open,true);assert.equal(drawer.classList.contains('nr-bau-show-ranking'),true);assert.equal(launch.attributes['aria-expanded'],'true');
panel.querySelector('.nr-bau-close').listeners.click();assert.equal(panel.hidden,true);assert.equal(drawer.open,true);assert.equal(drawer.scrollTop,77);assert.equal(drawer.classList.contains('nr-bau-show-ranking'),false);assert.equal(launch.attributes['aria-expanded'],'false');
launch.listeners.click();let prevented=false;drawer.listeners.cancel({preventDefault(){prevented=true;},stopImmediatePropagation(){}});assert.equal(prevented,true);assert.equal(panel.hidden,true);assert.equal(drawer.open,true);
launch.listeners.click();assert.equal(panel.hidden,false);assert.equal(drawer.open,true);
const historyPane=document.getElementById('nrBauHistoryPane'),helpPane=document.getElementById('nrBauHelpPane');assert.equal(historyPane.hidden,true);assert.equal(helpPane.hidden,true);panel.querySelector('.nr-bau-action-history').listeners.click();assert.equal(historyPane.hidden,false);assert.equal(panel.querySelector('.nr-bau-panel-body').hidden,true);assert.equal(drawer.open,true);panel.querySelector('.nr-bau-close').listeners.click();assert.equal(historyPane.hidden,true);assert.equal(panel.hidden,false);panel.querySelector('.nr-bau-action-help').listeners.click();assert.equal(helpPane.hidden,false);drawer.listeners.cancel({preventDefault(){},stopImmediatePropagation(){}});assert.equal(helpPane.hidden,true);assert.equal(panel.hidden,false);assert.match(panel.textContent,/151 repasses/);assert.match(panel.querySelector('.nr-bau-current').textContent,/Baú de nov\/2026/);assert.match(panel.querySelector('.nr-bau-month-metric').textContent,/dez\/2026/);assert.match(panel.querySelector('.nr-bau-progress-category').textContent,/Categoria do mês: Ouro/);assert.equal(panel.querySelector('.nr-bau-featured-unit').textContent,'repasses/mês');assert.match(panel.querySelector('.nr-bau-feature-ouro').textContent,/150\+/);assert.match(panel.querySelector('.nr-bau-feature-prata').textContent,/100\+/);assert.match(panel.querySelector('.nr-bau-feature-bronze').textContent,/80\+/);assert.match(panel.querySelector('.nr-bau-rank-ouro').textContent,/Nerocar Ouro/);assert.ok(profile.querySelector('.nr-bau-badge-bronze'));assert.match(panel.textContent,/149 para Rei Nerocar/);assert.match(profile.textContent,/Nerocar Bronze/);assert.match(panel.textContent,/Como funcionam os baús\?/);assert.match(panel.textContent,/300\+/);
window.NerocarBaus.initPassenger({db,getRide:()=>({uid:'p',ride:'r',token:'t',driver:'d'})});await window.nrBausPassageiroAtualizar();assert.match(dados.textContent,/título permanente/);assert.ok(dados.querySelector('.nr-bau-badge-bronze'));const passMenu=document.getElementById('nrHomeDrawer');assert.doesNotMatch(passMenu.textContent,/Como funcionam/);assert.equal(dados.querySelector('.nr-bau-action-help'),null);assert.equal(document.getElementById('nrBauRideHelpDialog'),null);
dados.replaceChildren();add(dados,'div','','nr-driver-identity');await window.nrBausPassageiroAtualizar();assert.match(dados.textContent,/Nerocar Bronze/);
account=null;conta.classList.add('hidden');assert.equal(panel.hidden,true);assert.equal(launch.hidden,true);assert.equal(profile.querySelector('.nr-bau-profile').hidden,true);
console.log('16 limiares + celebrações sem repetição, adiadas durante corridas + integração de DOM simulado: OK');})().catch(e=>{console.error(e);process.exitCode=1;});
