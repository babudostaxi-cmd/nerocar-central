'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=__dirname;
const flush=()=>new Promise(setImmediate);
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}};
class Element {
 constructor(classes=[]){this.hidden=false;this.disabled=false;this.textContent='';this.classes=new Set(classes);this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x)};this.events={}}
 addEventListener(k,f){this.events[k]=f}
}
function harness(file){
 const html=fs.readFileSync(path.join(root,file),'utf8'),driver=file==='motorista.html';
 assert.match(html,/<body class="nr-startup-loading">\s*<section id="nrStartup"/);
 assert.ok(html.indexOf('id="nrStartupController"')<html.indexOf('cdn.jsdelivr.net/npm/@supabase/supabase-js@2'));
 assert.match(html,/body\.nr-startup-loading > :not\(#nrStartup\)[^{]*\{visibility:hidden!important/);
 assert.match(html,/if\(mode\)\{panel\.hidden=false;window\.nrStartup\.done\(\);/);
 assert.match(html,/@media\(prefers-reduced-motion:reduce\)/);
 const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
 let parsed=0;for(const m of scripts){if(!m[2].trim()||/type=["'](?:application\/json|application\/ld\+json)["']/i.test(m[1]))continue;new vm.Script(m[2],{filename:file+':inline:'+parsed++});}
 const src=html.match(/<script id="nrStartupController">([\s\S]*?)<\/script>/)[1];
 const boot=driver?html.slice(html.indexOf('async function nrRestaurarSessaoMotorista(){'),html.indexOf('if(!window.nrRecoveryMode)nrRestaurarSessaoMotorista();')):html.slice(html.indexOf('async function iniciarAplicacao(){'),html.indexOf('async function recuperarCorridaSalva(){'));
 const elements={nrStartup:new Element(),nrStartupStatus:new Element(),nrStartupProgress:new Element(),nrStartupRetry:new Element(),conta:new Element(['hidden']),acesso:new Element(),mensagemFila:new Element(),telaAuth:new Element(),areaPassageiro:new Element(['escondido'])};
 elements.nrStartupRetry.hidden=true;
 const body=new Element(['nr-startup-loading']),session=deferred(),profile=deferred(),ride=deferred(),events=[];
 const win={};let watchdog=null,reloads=0;
 const context=vm.createContext({window:win,document:{body,getElementById:id=>elements[id]},location:{reload(){reloads++}},setTimeout(fn){watchdog=fn;return 1},clearTimeout(){watchdog=null},console:{error(){}},db:{auth:{getSession:()=>session.promise}},carregarConta:async(u,restore)=>{assert.equal(restore,true);await profile.promise;elements.acesso.classList.add('hidden');elements.conta.classList.remove('hidden')},carregarPerfil:async()=>{await profile.promise;elements.telaAuth.classList.add('escondido');elements.areaPassageiro.classList.remove('escondido')},recuperarCorridaSalva:()=>ride.promise,telaAuth:elements.telaAuth,areaPassageiro:elements.areaPassageiro,usuarioAtual:null,mensagem:x=>events.push(x),mensagemErroAuth:e=>e.message,notificar:(...a)=>events.push(a)});
 vm.runInContext(src,context);
 vm.runInContext(boot,context);
 const running=vm.runInContext((driver?'nrRestaurarSessaoMotorista':'iniciarAplicacao')+'()',context);
 return {driver,elements,body,session,profile,ride,running,events,watchdog:()=>watchdog?.(),reloads:()=>reloads};
}
const saved={data:{session:{user:{id:'test'}}},error:null};
function loading(t){assert.equal(t.elements.nrStartup.hidden,false);assert.equal(t.body.classList.contains('nr-startup-loading'),true)}
function done(t){assert.equal(t.elements.nrStartup.hidden,true);assert.equal(t.body.classList.contains('nr-startup-loading'),false)}
function failure(t){loading(t);assert.equal(t.elements.nrStartupRetry.hidden,false);assert.equal(t.elements.nrStartupProgress.hidden,true)}
(async()=>{
 for(const f of ['motorista.html','cliente.html']){
  let t=harness(f);loading(t);t.session.resolve({data:{session:null},error:null});await t.running;done(t);
  t=harness(f);loading(t);t.session.resolve(saved);await flush();assert.equal(t.elements.nrStartupStatus.textContent,'Restaurando seu acesso…');loading(t);t.profile.resolve();await flush();if(!t.driver){loading(t);t.ride.resolve()}await t.running;done(t);assert.equal(t.driver?t.elements.acesso.classList.contains('hidden'):t.elements.telaAuth.classList.contains('escondido'),true);
  t=harness(f);t.session.resolve({data:null,error:{name:'AuthRetryableFetchError',message:'Failed to fetch'}});await t.running;failure(t);t.elements.nrStartupRetry.events.click();assert.equal(t.reloads(),1);
  t=harness(f);t.session.resolve(saved);await flush();t.profile.reject({message:'Failed to fetch'});await t.running;failure(t);
  t=harness(f);t.session.resolve({data:null,error:{code:'refresh_token_not_found',message:'Invalid refresh token'}});await t.running;done(t);assert.ok(t.events.length);
  t=harness(f);t.watchdog();failure(t);t.session.resolve(saved);await flush();loading(t);t.profile.resolve();if(!t.driver)t.ride.resolve();await t.running;done(t);
  console.log('PASS',f,'session gate, expiry, retry, recovery and inline script parsing');
 }
})().catch(e=>{console.error(e);process.exitCode=1});
